/**
 * Live now (Bogo 2026-12-01: "Imagine there is 100000 live sessions"): everything on Opus that is running this
 * minute, from every source, as one thing the map can show.
 *   - Opus's own sessions (open-sessions.ts): public ones between their start and end.
 *   - Listening parties that are live.
 *   - Sessions fed in from outside (external_sessions; today the Discord server, see discord.ts).
 * Built to hold at any number: the map never gets one pin per session. `liveSummary` is a count per city (one
 * indexed GROUP BY per source, a few hundred rows out at most, remembered for a few seconds), and the sessions
 * themselves are read a page at a time, only for the city someone opens. Real rows only.
 */
import { DISCORD_SERVERS_ENABLED, EVENTS_ENABLED } from '@/lib/features';
import { lockedRooms, sweepRooms } from './discord-link';
import { PLACE_BY_ID } from '@/data/places';
import { citySlug } from '@/data/cities';
import { session, type HapRow } from './happening';
import { externalReady, syncDiscord } from './discord';
import { sharedReady, takenSql } from './rooms';
import { discordSessions } from './shared-sessions';
import { facesFor, invitesReady, listOpenSessions, myAsks, myInvites, myPastSessions, sessionsReady, mySessions } from './open-sessions';
import { getParty } from './parties';
import { mediaUrl } from './profiles';
import { now } from './util';
import { activityOpen } from './status';

export interface LiveCity { id: string; name: string; slug: string; lat: number; lng: number; n: number }
export interface LiveSummary { total: number; global: number; cities: LiveCity[] }
export const LIVE_PAGE = 30;
/** A fed-in session we haven't heard about for this long is not shown as live (the feed may have stopped). */
const STALE_MS = 15 * 60_000;
const FOUR_H = 14_400_000;

/** Discord upkeep (syncing events and voice rooms, sweeping rooms) never holds a list up for long: past `ms` the
 * list is drawn from what is already stored and the upkeep finishes (or is retried on a later look). */
const DISCORD_WAIT_MS = 1500;
const within = (p: Promise<unknown>, ms = DISCORD_WAIT_MS) => Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);

let partiesOk: Promise<boolean> | null = null;
const partiesReady = (db: D1Database) => (partiesOk ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'parties'").first().then((r) => !!r).catch(() => false));

/** The pieces of SQL that say "running now" for each source that exists in this database. ?1 = now. */
async function sources(db: D1Database) {
  const [own, invites, ext, parties] = await Promise.all([sessionsReady(db), invitesReady(db), externalReady(db), partiesReady(db)]);
  return {
    metro: metroOwn(invites),
    own: own ? `FROM open_sessions s JOIN places pl ON pl.id = s.place_id
      JOIN profiles p ON p.owner_user_id = s.host_user_id AND p.kind = 'musician' AND p.status = 'published'
      WHERE s.status = 'open' AND s.start_at <= ?1 AND s.start_at > ?1 - 86400000 AND COALESCE(s.end_at, s.start_at + ${FOUR_H}) >= ?1${invites ? " AND s.visibility = 'public'" : ''}` : null,
    ext: ext ? `FROM external_sessions x WHERE x.status = 'live' AND x.source != 'discord-voice' AND x.updated_at > ?1 - ${STALE_MS}` : null,
    shared: (await sharedReady(db)) ? 'FROM discord_sessions d WHERE d.ended_at IS NULL AND ?1 > 0' : null,
    parties: parties ? `FROM parties pa LEFT JOIN places pl ON pl.id = pa.place_id WHERE pa.status = 'live' AND ?1 > 0` : null,
  };
}

/** A remote Session whose host doesn't show their city counts worldwide, never under a city. */
const metroOwn = (remote: boolean) => (remote ? "CASE WHEN s.remote = 1 AND coalesce(p.location_visibility, 'city') NOT IN ('city', 'metro') THEN NULL ELSE coalesce(pl.metro_id, pl.id) END" : 'coalesce(pl.metro_id, pl.id)');
let memo: { at: number; v: LiveSummary } | null = null;
/** How many sessions are live in each city, and how many are worldwide. */
export async function liveSummary(env: Env, t = now()): Promise<LiveSummary> {
  await within(syncDiscord(env, t));
  if (memo && t - memo.at < 15_000 && t >= memo.at) return memo.v;
  const db = env.DB, src = await sources(db);
  const count = async (sql: string | null) => {
    if (!sql) return [];
    try { return (await db.prepare(sql).bind(t).all<{ metro: string | null; n: number }>()).results; } catch { return []; }
  };
  const groups = await Promise.all([
    count(src.own && `SELECT ${src.metro} AS metro, COUNT(*) AS n ${src.own} GROUP BY metro`),
    count(src.ext && `SELECT x.metro_id AS metro, COUNT(*) AS n ${src.ext} GROUP BY x.metro_id`),
    // Started in Discord by someone without an Opus account: nobody's city, so worldwide.
    count(src.shared && `SELECT NULL AS metro, COUNT(*) AS n ${src.shared}`),
    count(src.parties && `SELECT coalesce(pl.metro_id, pl.id) AS metro, COUNT(*) AS n ${src.parties} GROUP BY metro`),
  ]);
  const by = new Map<string, number>();
  let global = 0;
  for (const g of groups.flat()) {
    const place = g.metro ? PLACE_BY_ID.get(g.metro) : null;
    if (place) by.set(place.metroId, (by.get(place.metroId) ?? 0) + g.n); else global += g.n;
  }
  const cities = [...by].map(([id, n]): LiveCity => { const p = PLACE_BY_ID.get(id)!; return { id, name: p.name, slug: citySlug(p.name), lat: p.lat, lng: p.lng, n }; }).sort((a, b) => b.n - a.n);
  const v = { total: global + cities.reduce((s, c) => s + c.n, 0), global, cities };
  memo = { at: t, v };
  return v;
}

/** One page of what is live in a city (a metro id) or worldwide ('global'), newest first. */
export async function liveRows(env: Env, where: string, offset = 0, t = now()): Promise<{ rows: HapRow[]; more: boolean }> {
  const db = env.DB, src = await sources(db), shared = await sharedReady(db);
  const global = where === 'global';
  const metro = global ? null : PLACE_BY_ID.get(where)?.metroId;
  if (!global && !metro) return { rows: [], more: false };
  const parts: string[] = [];
  if (src.own) parts.push(`SELECT 'o' AS src, s.id AS id, s.start_at AS at ${src.own} AND ${global ? `${src.metro} IS NULL AND ?2 IS NULL` : `${src.metro} = ?2`}`);
  if (src.ext) parts.push(`SELECT 'x' AS src, x.id AS id, x.start_at AS at ${src.ext} AND ${global ? 'x.metro_id IS NULL AND ?2 IS NULL' : 'x.metro_id = ?2'}`);
  if (src.shared && global) parts.push(`SELECT 'd' AS src, d.id AS id, d.started_at AS at ${src.shared} AND ?2 IS NULL`);
  if (src.parties) parts.push(`SELECT 'p' AS src, pa.id AS id, coalesce(pa.started_at, pa.starts_at) AS at ${src.parties} AND ${global ? 'pa.place_id IS NULL AND ?2 IS NULL' : 'coalesce(pl.metro_id, pl.id) = ?2'}`);
  if (!parts.length) return { rows: [], more: false };
  const off = Math.max(0, Math.min(100_000, Math.floor(offset) || 0));
  let ids: { src: 'o' | 'x' | 'p' | 'd'; id: string; at: number }[] = [];
  try {
    ids = (await db.prepare(`${parts.join(' UNION ALL ')} ORDER BY at DESC, id LIMIT ${LIVE_PAGE + 1} OFFSET ${off}`).bind(t, metro ?? null).all<{ src: 'o' | 'x' | 'p' | 'd'; id: string; at: number }>()).results;
  } catch (e) { console.error('live rows', e); return { rows: [], more: false }; }
  const more = ids.length > LIVE_PAGE;
  ids = ids.slice(0, LIVE_PAGE);
  const of = (s: string) => ids.filter((i) => i.src === s).map((i) => i.id);
  const marks = (n: number) => Array.from({ length: n }, () => '?').join(',');
  const rows = new Map<string, HapRow>();
  const own = of('o'), ext = of('x'), parties = of('p');
  await Promise.all([
    own.length ? db.prepare(`SELECT s.id, s.title, s.looking_for, s.start_at, s.studio, s.spots, p.display_name, p.photo_key,
        ${takenSql(shared)} AS taken
      FROM open_sessions s JOIN profiles p ON p.owner_user_id = s.host_user_id AND p.kind = 'musician' WHERE s.id IN (${marks(own.length)})`).bind(...own)
      .all<{ id: string; title: string; looking_for: string; start_at: number; studio: string; spots: number; display_name: string; photo_key: string | null; taken: number }>()
      .then(({ results }) => { for (const s of results) rows.set('o' + s.id, { kind: 'session', key: 'osession:' + s.id, when: 'up', at: s.start_at, href: '/sessions/' + s.id, title: s.title, sub: s.studio || s.display_name, image: mediaUrl(s.photo_key), round: true, tag: 'Session', live: true, need: s.looking_for ?? '', count: `${s.taken} / ${s.spots}` }); }) : null,
    ext.length ? db.prepare(`SELECT id, source, title, image_url, host_name, join_url, start_at, people FROM external_sessions WHERE id IN (${marks(ext.length)})`).bind(...ext)
      .all<{ id: string; source: string; title: string; image_url: string | null; host_name: string; join_url: string; start_at: number; people: number }>()
      .then(({ results }) => { for (const x of results) rows.set('x' + x.id, externalRow(x, true)); }) : null,
    of('d').length ? sharedRows(env).then((rs) => { for (const r of rs) rows.set('d' + r.key.slice(9), r); }) : null,
    ...parties.map(async (id) => {
      const p = await getParty(db, id);
      if (p) rows.set('p' + id, { kind: 'party', key: 'party:' + p.href, when: 'up', at: p.startedAt ?? p.startsAt, href: p.href, title: p.release.title, sub: p.host.name, image: p.release.cover, tag: 'Listening party', live: true });
    }),
  ]);
  return { rows: ids.map((i) => rows.get(i.src + i.id)).filter((r) => !!r), more };
}

// Every Discord event is remote (Bogo 2026-12-02), and says so on its card.
const SOURCE_TAG: Record<string, string> = { discord: 'Remote', 'discord-voice': 'Remote' };
/** A fed-in session as a Happening card. It opens where the session is (for now, Discord). */
export function externalRow(x: { id: string; source: string; title: string; image_url: string | null; host_name: string; join_url: string; start_at: number; people?: number }, live: boolean): HapRow {
  const voice = x.source === 'discord-voice';
  return {
    kind: x.source === 'discord' ? 'event' : 'session', key: 'xsession:' + x.id, when: 'up', at: x.start_at, href: x.join_url, title: x.title, image: x.image_url, tag: x.source === 'discord' ? 'Event' : SOURCE_TAG[x.source] ?? 'Session', live,
    sub: [x.host_name, !voice && !live && x.people ? `${x.people} interested` : ''].filter(Boolean).join(' · '),
    ...(x.source.startsWith('discord') ? { src: 'discord' as const, remote: true } : {}), ...(voice ? { voice: x.people ?? 0 } : {}),
  };
}

/** Fed-in sessions that are live or coming up in the next month, for Happening. */
export async function upcomingExternal(env: Env, t = now(), max = 12): Promise<(HapRow & { metroId: string | null })[]> {
  if (!(await externalReady(env.DB))) return [];
  try {
    const { results } = await env.DB.prepare(`SELECT id, source, title, image_url, host_name, join_url, start_at, people, status, metro_id FROM external_sessions
      WHERE source != 'discord-voice' AND ${DISCORD_SERVERS_ENABLED ? '' : "source != 'discord' AND "}((status = 'live' AND updated_at > ?1 - ${STALE_MS}) OR (status = 'scheduled' AND start_at > ?1 - 3600000 AND start_at < ?1 + 2678400000))
      ORDER BY (status = 'live') DESC, start_at LIMIT ?2`).bind(t, max)
      .all<{ id: string; source: string; title: string; image_url: string | null; host_name: string; join_url: string; start_at: number; people: number; status: string; metro_id: string | null }>();
    return results.map((x) => ({ ...externalRow(x, x.status === 'live'), metroId: x.metro_id }));
  } catch { return []; }
}

/** A fed-in row that is a session: a voice room. A Discord server Event is an event, not a session (Bogo 2026-12-03). */
const isRoom = (r: HapRow) => r.src !== 'discord' || r.voice != null;

/** Discord server Events that are live or coming up, for the Events page. */
export async function discordEvents(env: Env, t = now()): Promise<HapRow[]> {
  if (!EVENTS_ENABLED || !DISCORD_SERVERS_ENABLED) return [];
  await within(syncDiscord(env, t));
  return (await upcomingExternal(env, t, 40)).filter((r) => !isRoom(r)).map(({ metroId: _m, ...r }) => r);
}

/** Live Sessions someone without an Opus account started in the Opus Discord, as rows. */
export async function sharedRows(env: Env): Promise<HapRow[]> {
  return (await discordSessions(env.DB)).map((d) => ({ kind: 'session' as const, key: 'dsession:' + d.id, when: 'up' as const, at: d.startedAt, href: '/sessions/' + d.id, title: d.title, sub: 'Opus Collective', image: null, tag: 'Session', live: true, remote: true, ...(d.locked ? { locked: true } : {}) }));
}

/** My sessions (Bogo 2026-12-03: get back to a session you started): the ones the member hosts or is in, live or scheduled, invite-only too. */
export async function mySessionRows(env: Env, userId: string, t = now()): Promise<HapRow[]> {
  // Everything that is the member's: hosting, in, invited (one tap to join) and asked (waiting on the host).
  const [mine, invited, asked] = await Promise.all([mySessions(env.DB, userId, t), myInvites(env.DB, userId, t).catch(() => []), myAsks(env.DB, userId, t).catch(() => [])]);
  const rows: HapRow[] = [
    ...invited.map((s) => ({ ...session(s, true), live: s.startAt <= t, mine: true, tag: 'Invited', role: 'invited' as const })),
    ...mine.map((s) => ({ ...session(s, true), live: s.startAt <= t, mine: true, tag: s.mine === 'host' ? 'Hosting' : 'Going', role: s.mine, asking: s.waiting })),
    ...asked.map((s) => ({ ...session(s, true), live: s.startAt <= t, mine: true, tag: 'Asked', role: 'asked' as const })),
  ];
  return withFaces(env, rows);
}
/** The member's Sessions that are over (last 30 days, newest first), for "Recent" under Sessions. */
export async function myRecentRows(env: Env, userId: string, t = now()): Promise<HapRow[]> {
  return (await myPastSessions(env.DB, userId, t).catch(() => [])).map((s) => ({ ...session(s, true), live: false, mine: true, ended: true }));
}
/** Adds the pictures of the people already in to Opus's own session rows. */
async function withFaces(env: Env, rows: HapRow[]): Promise<HapRow[]> {
  const ids = rows.filter((r) => r.key.startsWith('osession:')).map((r) => r.key.slice(9));
  const [faces, locked] = await Promise.all([activityOpen(env).then((ok) => facesFor(env.DB, ids, ok)).catch(() => new Map<string, (string | null)[]>()), ids.length ? lockedRooms(env).catch(() => new Set<string>()) : new Set<string>()]);
  return rows.map((r) => (r.key.startsWith('osession:') ? { ...r, ...(faces.has(r.key.slice(9)) ? { faces: faces.get(r.key.slice(9)) } : {}), ...(locked.has(r.key.slice(9)) ? { locked: true } : {}) } : r));
}
export async function sessionsFeed(env: Env, t = now()): Promise<HapRow[]> {
  await within(Promise.all([syncDiscord(env, t), sweepRooms(env, t).catch(() => undefined)]));
  const [own, fed, shared] = await Promise.all([listOpenSessions(env.DB, null, t, 40).catch(() => []), upcomingExternal(env, t, 40), sharedRows(env).catch(() => [])]);
  const rows: HapRow[] = [...own.map((s) => ({ ...session(s, true), live: s.startAt <= t })), ...shared, ...fed.filter(isRoom).map(({ metroId: _m, ...r }) => r)];
  return withFaces(env, rows.sort((a, b) => Number(!!b.live) - Number(!!a.live) || a.at - b.at).slice(0, 60));
}
