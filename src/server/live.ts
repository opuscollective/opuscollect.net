/**
 * Live now (Bogo 2026-12-01: "Imagine there is 100000 live sessions"): everything on Opus that is running this
 * minute, from every source, as one thing the map can show.
 *   - Opus's own sessions (open-sessions.ts): public ones between their start and end.
 *   - Listening parties that are live.
 *   - Voice rooms on Opus with someone in them (voice.ts): public ones only.
 *   - Sessions fed in from outside (external_sessions; today the Discord server, see discord.ts).
 * Built to hold at any number: the map never gets one pin per session. `liveSummary` is a count per city (one
 * indexed GROUP BY per source, a few hundred rows out at most, remembered for a few seconds), and the sessions
 * themselves are read a page at a time, only for the city someone opens. Real rows only.
 */
import { PLACE_BY_ID } from '@/data/places';
import { citySlug } from '@/data/cities';
import type { HapRow } from './happening';
import { externalReady, syncDiscord, syncVoice } from './discord';
import { invitesReady, sessionsReady } from './open-sessions';
import { getParty } from './parties';
import { mediaUrl } from './profiles';
import { now } from './util';
import { VOICE_STALE_MS, voiceReady } from './voice';
import { VOICE_CAP } from '@/lib/voice';

export interface LiveCity { id: string; name: string; slug: string; lat: number; lng: number; n: number }
export interface LiveSummary { total: number; global: number; cities: LiveCity[] }
export const LIVE_PAGE = 30;
/** A fed-in session we haven't heard about for this long is not shown as live (the feed may have stopped). */
const STALE_MS = 15 * 60_000;
const FOUR_H = 14_400_000;

let partiesOk: Promise<boolean> | null = null;
const partiesReady = (db: D1Database) => (partiesOk ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'parties'").first().then((r) => !!r).catch(() => false));

/** The pieces of SQL that say "running now" for each source that exists in this database. ?1 = now. */
async function sources(db: D1Database) {
  const [own, invites, ext, parties, voice] = await Promise.all([sessionsReady(db), invitesReady(db), externalReady(db), partiesReady(db), voiceReady(db)]);
  return {
    own: own ? `FROM open_sessions s JOIN places pl ON pl.id = s.place_id
      JOIN profiles p ON p.owner_user_id = s.host_user_id AND p.kind = 'musician' AND p.status = 'published'
      WHERE s.status = 'open' AND s.start_at <= ?1 AND s.start_at > ?1 - 86400000 AND COALESCE(s.end_at, s.start_at + ${FOUR_H}) >= ?1${invites ? " AND s.visibility = 'public'" : ''}` : null,
    ext: ext ? `FROM external_sessions x WHERE x.status = 'live' AND x.updated_at > ?1 - ${STALE_MS}` : null,
    voice: voice ? `FROM voice_rooms v WHERE v.status = 'live' AND v.visibility = 'public' AND v.people > 0 AND v.updated_at > ?1 - ${VOICE_STALE_MS}` : null,
    parties: parties ? `FROM parties pa LEFT JOIN places pl ON pl.id = pa.place_id WHERE pa.status = 'live' AND ?1 > 0` : null,
  };
}

let memo: { at: number; v: LiveSummary } | null = null;
/** How many sessions are live in each city, and how many are worldwide. */
export async function liveSummary(env: Env, t = now()): Promise<LiveSummary> {
  await Promise.all([syncDiscord(env, t), syncVoice(env, t)]);
  if (memo && t - memo.at < 15_000 && t >= memo.at) return memo.v;
  const db = env.DB, src = await sources(db);
  const count = async (sql: string | null) => {
    if (!sql) return [];
    try { return (await db.prepare(sql).bind(t).all<{ metro: string | null; n: number }>()).results; } catch { return []; }
  };
  const groups = await Promise.all([
    count(src.own && `SELECT coalesce(pl.metro_id, pl.id) AS metro, COUNT(*) AS n ${src.own} GROUP BY metro`),
    count(src.ext && `SELECT x.metro_id AS metro, COUNT(*) AS n ${src.ext} GROUP BY x.metro_id`),
    count(src.parties && `SELECT coalesce(pl.metro_id, pl.id) AS metro, COUNT(*) AS n ${src.parties} GROUP BY metro`),
    count(src.voice && `SELECT v.metro_id AS metro, COUNT(*) AS n ${src.voice} GROUP BY v.metro_id`),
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
  const db = env.DB, src = await sources(db);
  const global = where === 'global';
  const metro = global ? null : PLACE_BY_ID.get(where)?.metroId;
  if (!global && !metro) return { rows: [], more: false };
  const parts: string[] = [];
  if (src.own && !global) parts.push(`SELECT 'o' AS src, s.id AS id, s.start_at AS at ${src.own} AND coalesce(pl.metro_id, pl.id) = ?2`);
  if (src.ext) parts.push(`SELECT 'x' AS src, x.id AS id, x.start_at AS at ${src.ext} AND ${global ? 'x.metro_id IS NULL AND ?2 IS NULL' : 'x.metro_id = ?2'}`);
  if (src.voice) parts.push(`SELECT 'v' AS src, v.id AS id, v.created_at AS at ${src.voice} AND ${global ? 'v.metro_id IS NULL AND ?2 IS NULL' : 'v.metro_id = ?2'}`);
  if (src.parties) parts.push(`SELECT 'p' AS src, pa.id AS id, coalesce(pa.started_at, pa.starts_at) AS at ${src.parties} AND ${global ? 'pa.place_id IS NULL AND ?2 IS NULL' : 'coalesce(pl.metro_id, pl.id) = ?2'}`);
  if (!parts.length) return { rows: [], more: false };
  const off = Math.max(0, Math.min(100_000, Math.floor(offset) || 0));
  let ids: { src: 'o' | 'x' | 'p' | 'v'; id: string; at: number }[] = [];
  try {
    ids = (await db.prepare(`${parts.join(' UNION ALL ')} ORDER BY at DESC, id LIMIT ${LIVE_PAGE + 1} OFFSET ${off}`).bind(t, metro ?? null).all<{ src: 'o' | 'x' | 'p' | 'v'; id: string; at: number }>()).results;
  } catch (e) { console.error('live rows', e); return { rows: [], more: false }; }
  const more = ids.length > LIVE_PAGE;
  ids = ids.slice(0, LIVE_PAGE);
  const of = (s: string) => ids.filter((i) => i.src === s).map((i) => i.id);
  const marks = (n: number) => Array.from({ length: n }, () => '?').join(',');
  const rows = new Map<string, HapRow>();
  const own = of('o'), ext = of('x'), parties = of('p'), voice = of('v');
  await Promise.all([
    own.length ? db.prepare(`SELECT s.id, s.title, s.looking_for, s.start_at, s.studio, s.spots, p.display_name, p.photo_key,
        (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted') AS taken
      FROM open_sessions s JOIN profiles p ON p.owner_user_id = s.host_user_id AND p.kind = 'musician' WHERE s.id IN (${marks(own.length)})`).bind(...own)
      .all<{ id: string; title: string; looking_for: string; start_at: number; studio: string; spots: number; display_name: string; photo_key: string | null; taken: number }>()
      .then(({ results }) => { for (const s of results) rows.set('o' + s.id, { kind: 'session', key: 'osession:' + s.id, when: 'up', at: s.start_at, href: '/sessions/' + s.id, title: s.title, sub: s.studio || s.display_name, image: mediaUrl(s.photo_key), round: true, tag: 'Session', live: true, need: s.looking_for ?? '', count: `${s.taken} / ${s.spots}` }); }) : null,
    ext.length ? db.prepare(`SELECT id, source, title, image_url, host_name, join_url, start_at, people FROM external_sessions WHERE id IN (${marks(ext.length)})`).bind(...ext)
      .all<{ id: string; source: string; title: string; image_url: string | null; host_name: string; join_url: string; start_at: number; people: number }>()
      .then(({ results }) => { for (const x of results) rows.set('x' + x.id, externalRow(x, true)); }) : null,
    voice.length ? db.prepare(`SELECT v.id, v.title, v.people, v.created_at, p.display_name, p.photo_key FROM voice_rooms v
        JOIN profiles p ON p.owner_user_id = v.host_user_id AND p.kind = 'musician' WHERE v.id IN (${marks(voice.length)})`).bind(...voice)
      .all<{ id: string; title: string; people: number; created_at: number; display_name: string; photo_key: string | null }>()
      .then(({ results }) => { for (const v of results) rows.set('v' + v.id, { kind: 'session', key: 'voice:' + v.id, when: 'up', at: v.created_at, href: '/voice/' + v.id, title: v.title, sub: v.display_name, image: mediaUrl(v.photo_key), round: true, tag: 'Voice', live: true, count: `${v.people} / ${VOICE_CAP}` }); }) : null,
    ...parties.map(async (id) => {
      const p = await getParty(db, id);
      if (p) rows.set('p' + id, { kind: 'party', key: 'party:' + p.href, when: 'up', at: p.startedAt ?? p.startsAt, href: p.href, title: p.release.title, sub: p.host.name, image: p.release.cover, tag: 'Listening party', live: true });
    }),
  ]);
  return { rows: ids.map((i) => rows.get(i.src + i.id)).filter((r) => !!r), more };
}

// Every Discord event is remote (Bogo 2026-12-02), and says so on its card.
const SOURCE_TAG: Record<string, string> = { discord: 'Remote · Discord', 'discord-voice': 'Remote · Discord' };
/** A fed-in session as a Happening card. It opens where the session is (for now, Discord). */
export function externalRow(x: { id: string; source: string; title: string; image_url: string | null; host_name: string; join_url: string; start_at: number; people?: number }, live: boolean): HapRow {
  return { kind: 'session', key: 'xsession:' + x.id, when: 'up', at: x.start_at, href: x.join_url, title: x.title, sub: [x.host_name, x.source === 'discord-voice' ? `${x.people} in voice` : !live && x.people ? `${x.people} interested` : ''].filter(Boolean).join(' · '), image: x.image_url, tag: SOURCE_TAG[x.source] ?? 'Session', live };
}

/** Fed-in sessions that are live or coming up in the next month, for Happening. */
export async function upcomingExternal(env: Env, t = now(), max = 12): Promise<(HapRow & { metroId: string | null })[]> {
  if (!(await externalReady(env.DB))) return [];
  try {
    const { results } = await env.DB.prepare(`SELECT id, source, title, image_url, host_name, join_url, start_at, people, status, metro_id FROM external_sessions
      WHERE (status = 'live' AND updated_at > ?1 - ${STALE_MS}) OR (status = 'scheduled' AND start_at > ?1 - 3600000 AND start_at < ?1 + 2678400000)
      ORDER BY (status = 'live') DESC, start_at LIMIT ?2`).bind(t, max)
      .all<{ id: string; source: string; title: string; image_url: string | null; host_name: string; join_url: string; start_at: number; people: number; status: string; metro_id: string | null }>();
    return results.map((x) => ({ ...externalRow(x, x.status === 'live'), metroId: x.metro_id }));
  } catch { return []; }
}
