/**
 * Public studio sessions (Bogo 2026-11-29): a member opens a session, it shows in Happening, and other members
 * ask to join. Rules enforced here, not in the pages:
 * - The host approves each person (Bogo's choice). Nobody joins by themselves.
 * - The public sees the city and the studio's name. The address goes only to the host and to accepted people.
 * - Hosting and asking need a published profile (a confirmed, real member), like everything else on Opus.
 * - Spots are the host's number (Bogo: the host sets the max, not the studio); accepting stops when they are taken. Shown as "4 / 10".
 * - `note` is the session's goal (what will go on); `looking_for` is who the host needs ("R&B vocalists"), shown on the card.
 * - Opening one uses the directory (Bogo 2026-11-29, migration 0021, `invitesReady`): in person or remote, the studio
 *   picked from Opus's studios, members invited by their profile like tagging. An invited member says yes themselves
 *   (the host already chose them). Public = anyone can ask and the host approves; invite only = seen by the host and
 *   the invited, never listed in Happening.
 * Real rows only. Safe before migrations 0019 and 0021 reach a database (`sessionsReady`, `invitesReady`).
 */
import { notify, settleNotice } from './notify';
import { track } from './track';
import { ensurePlace } from './places';
import { HttpError, now, randomId, str, audit } from './util';
import { limit } from './ratelimit';
import { tellHome } from './gateway';
import { sharedReady, takenSql } from './rooms';
import { discordSession, enterDiscordSession } from './shared-sessions';
import { isAccess, type Access } from '@/lib/session-sync';
import { mediaUrl } from './profiles';
import type { SessionUser } from './session';
import { confirmedOwner, hiddenOwners } from './directory';
import { PLACES, PLACE_BY_ID } from '@/data/places';
import { DISCORD_INVITE } from '@/data/site';
import { admitToRoom, adoptRoom, barFromRoom, closeRoom, getRoom, linkOn, lobbyChannel, myDiscord, openRoom, pullIntoRoom, requireDiscord, revokeFromRoom, stepOut, voiceOf, type Later, type Revoked } from './discord-link';
import { addDays, isDay, zonedToUtc } from '@/lib/booking-time';
import { formatEventWhen } from '@/lib/events';
import { zoneAt } from '@/lib/tz-any';
import { typeLabel } from '@/lib/availability';
import { sessionRequestsReady } from './session-requests';

export const MAX_SPOTS = 20;
const MAX_AHEAD_MS = 120 * 86_400_000;

let ready: Promise<boolean> | null = null;
export function sessionsReady(db: D1Database): Promise<boolean> {
  ready ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'open_session_joins'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}

let extras: Promise<boolean> | null = null;
/** Migration 0021: remote, the picked studio, invite only, and invites. */
export function invitesReady(db: D1Database): Promise<boolean> {
  extras ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'open_session_invites'").first().then((r) => !!r).catch(() => false);
  return extras.then((ok) => { if (!ok) extras = null; return ok; });
}
export const MAX_INVITES = 20;

export interface Person { userId: string; handle: string; name: string; photo: string | null }
export interface OpenSession {
  id: string; href: string; title: string; note: string; lookingFor: string; startAt: number; endAt: number | null; timezone: string; when: string;
  placeId: string; metroId: string; city: string; studio: string; spots: number; taken: number; left: number; status: 'open' | 'canceled'; past: boolean; host: Person;
  remote: boolean; inviteOnly: boolean; studioId: string | null;
}
type JoinStatus = 'requested' | 'accepted' | 'declined';
export interface SessionSeat {
  role: 'host' | JoinStatus | 'invited' | null;
  /** Only for the host and accepted people. */
  address: string | null;
  going: Person[];
  /** Only for the host. */
  requests: Person[];
  /** Only for the host: people invited who haven't answered. */
  invited: Person[];
}

interface Row {
  id: string; host_user_id: string; title: string; note: string; looking_for: string; start_at: number; end_at: number | null; timezone: string; place_id: string; studio: string; address: string;
  spots: number; status: 'open' | 'canceled'; taken: number; handle: string; display_name: string; photo_key: string | null;
  location_visibility?: string | null; remote?: number; studio_profile_id?: string | null; visibility?: string;
}
const select = async (db: D1Database) => `SELECT s.*, p.handle, p.display_name, p.photo_key, p.location_visibility, ${takenSql(await sharedReady(db))} AS taken
  FROM open_sessions s JOIN profiles p ON p.owner_user_id = s.host_user_id AND p.kind = 'musician' AND p.status = 'published'`;
const endsAt = (r: { start_at: number; end_at: number | null }) => r.end_at ?? r.start_at + 4 * 3_600_000;
/** A remote Session stands under its host's city, so a host who doesn't show their city has one without a place or its clock. */
const placeless = (r: Row) => !!r.remote && !['city', 'metro'].includes(r.location_visibility ?? 'city');
function view(r0: Row, t = now()): OpenSession {
  const r = placeless(r0) ? { ...r0, place_id: '', timezone: 'UTC' } : r0;
  const pl = PLACE_BY_ID.get(r.place_id);
  return {
    id: r.id, href: '/sessions/' + r.id, title: r.title, note: r.note, lookingFor: r.looking_for ?? '', startAt: r.start_at, endAt: r.end_at, timezone: r.timezone, when: formatEventWhen(r.start_at, r.end_at, r.timezone, t),
    placeId: r.place_id, metroId: pl?.metroId ?? r.place_id, city: pl ? (PLACE_BY_ID.get(pl.metroId) ?? pl).name : '', studio: r.studio,
    remote: !!r.remote, inviteOnly: r.visibility === 'invite', studioId: r.studio_profile_id ?? null,
    spots: r.spots, taken: r.taken, left: Math.max(0, r.spots - r.taken), status: r.status, past: endsAt(r) < t,
    host: { userId: r.host_user_id, handle: r.handle, name: r.display_name, photo: mediaUrl(r.photo_key) },
  };
}
const person = (r: { user_id: string; handle: string; display_name: string; photo_key: string | null }): Person => ({ userId: r.user_id, handle: r.handle, name: r.display_name, photo: mediaUrl(r.photo_key) });

const minutesOf = (t: string, field: string) => {
  const m = /^(\d{2}):(\d{2})$/.exec(t);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new HttpError(400, 'Choose a time.', field);
  return Number(m[1]) * 60 + Number(m[2]);
};
async function member(db: D1Database, user: SessionUser) {
  const p = await db.prepare("SELECT id, place_id FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first<{ id: string; place_id: string | null }>();
  if (!p) throw new HttpError(403, 'Publish your profile first, so people can see who you are.');
  return p;
}

/** Sessions one member can open in a day. Generous: a live remote session replaces the last, so this only stops flooding. */
const DAILY_SESSIONS = 20;

export async function createSession(env: Env, user: SessionUser, body: Record<string, unknown>, opts: { /** A voice channel the host is already in (a call started inside the Discord server). */ channel?: string; /** Finishes work after the answer is sent (waitUntil). */ later?: Later } = {}) {
  // With nowhere to finish later (the timer), the leftover work is waited for at the end.
  const jobs: Promise<unknown>[] = [];
  const later: Later = opts.later ?? ((p) => { jobs.push(p.catch(() => undefined)); });
  const remote = body.where === 'remote';
  // Everything that can refuse is asked together, not one after another: this is time a person spends waiting.
  const day = now() - 24 * 3_600_000;
  const [ok, more] = await Promise.all([sessionsReady(env.DB), invitesReady(env.DB)]);
  if (!ok) throw new HttpError(503, 'Sessions aren’t available right now.');
  // Remote Sessions run only in the Opus Collective Discord (Bogo 2026-12-18: "you shouldn't be able to make a meeting
  // for anything outside of Opus's Discord"). No outside call link is accepted, whatever the form sends.
  if (remote && !linkOn(env)) throw new HttpError(503, 'Remote Sessions run in the Opus Collective Discord, which isn’t available right now.', 'where');
  const [me, opened, picked, gate] = await Promise.all([
    member(env.DB, user),
    // The cap counts sessions actually opened in the last day (index open_sessions_host), not attempts: a form sent back
    // for a missing title or a past time costs nothing.
    env.DB.prepare('SELECT COUNT(*) AS n FROM open_sessions WHERE host_user_id = ? AND created_at > ?').bind(user.id, day).first<{ n: number }>().then((r) => r?.n ?? 0),
    // A studio picked from the directory gives its own name and city; nothing typed can stand in for it.
    more && !remote && str(body.studioId, 60)
      ? env.DB.prepare(`SELECT p.id, p.display_name, p.place_id FROM profiles p WHERE p.id = ? AND p.kind = 'studio' AND p.status = 'published' AND ${CITY_SHOWN}`).bind(str(body.studioId, 60)).first<{ id: string | null; display_name: string; place_id: string | null }>()
        .then(async (r) => { if (r) return r; const s = (await sampleStudios(env)).find((x) => x.id === body.studioId); return s ? { id: null, display_name: s.name, place_id: s.placeId } : null; })
      : null,
    // Sessions held in the Opus Discord need the host's Discord connected and the host in the Opus server (checked with
    // Discord). Kept as a value: a missing title is still said first.
    remote ? requireDiscord(env, user.id).then(() => null, (e: unknown) => e) : null,
  ]);
  if (opened >= DAILY_SESSIONS) throw new HttpError(429, 'You’ve opened a lot of sessions today. Try again tomorrow.');
  const title = str(body.title, 80);
  if (title.length < 3) throw new HttpError(400, 'Name the session.', 'title');
  // A remote session is listed under the host's own city, and keeps its clock.
  const placeId = (remote ? me.place_id : picked?.place_id) || str(body.placeId, 80), place = PLACE_BY_ID.get(placeId);
  if (!place || !(await ensurePlace(env, placeId))) throw new HttpError(400, remote ? 'Add your city to your profile first.' : 'Choose the studio or the city.', 'placeId');
  const timezone = zoneAt(PLACE_BY_ID.get(place.metroId) ?? place) ?? 'UTC';
  const t = now();
  // A remote session can start right away (Bogo 2026-12-03): no date to pick, it is live from this moment.
  const rightNow = remote && body.now === true;
  let startAt = t, endAt: number | null = null;
  if (!rightNow) {
    const date = str(body.date, 10);
    if (!isDay(date)) throw new HttpError(400, 'Choose a date.', 'date');
    startAt = zonedToUtc(date, minutesOf(str(body.time, 5), 'time'), timezone);
    if (startAt < t) throw new HttpError(400, 'Choose a time that hasn’t passed yet.', 'date');
    if (startAt > t + MAX_AHEAD_MS) throw new HttpError(400, 'Sessions can be opened up to four months ahead.', 'date');
    const endTime = str(body.endTime, 5);
    // An end at or before the start is the next day's: read on that day's own clock, so a night the clocks change is right.
    if (endTime) { const m = minutesOf(endTime, 'endTime'); endAt = zonedToUtc(m <= minutesOf(str(body.time, 5), 'time') ? addDays(date, 1) : date, m, timezone); }
  }
  const spots = Math.round(Number(body.spots));
  if (!(spots >= 1 && spots <= MAX_SPOTS)) throw new HttpError(400, `Choose 1 to ${MAX_SPOTS} spots.`, 'spots');
  if (gate) throw gate;
  // Who may come in: anyone (open), whoever the host lets in (ask, the ordinary start) or only the invited (private).
  const access: Access = isAccess(body.access) ? body.access : body.visibility === 'invite' ? 'private' : 'ask', priv = more && access === 'private';
  // Pressing Start twice, or a request the phone sent again, is one Session: the page's own key gives the same id, and
  // the database refuses the second row before Discord is asked for a second room.
  const key = str(body.key, 60);
  const id = key ? await idFor(user.id, key) : randomId(9);
  const made = await env.DB.prepare(`INSERT INTO open_sessions (id, host_user_id, title, note, looking_for, start_at, end_at, timezone, place_id, studio, address, spots, status, created_at, updated_at${more ? ', remote, studio_profile_id, visibility' : ''})
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?${more ? ', ?, ?, ?' : ''}) ON CONFLICT (id) DO NOTHING`)
    .bind(id, user.id, title, str(body.note, 600), str(body.lookingFor, 60), startAt, endAt, timezone, placeId, remote ? '' : picked?.display_name ?? str(body.studio, 80), remote ? DISCORD_INVITE : str(body.address, 200), spots, t, t,
      ...(more ? [remote ? 1 : 0, picked?.id ?? null, priv ? 'invite' : 'public'] : [])).run();
  if (!made.meta.changes) return { id, href: '/sessions/' + id, moved: false, again: true };
  const handles = more && Array.isArray(body.invite) ? [...new Set(body.invite.map((h) => str(h, 60)).filter(Boolean))].slice(0, MAX_INVITES) : [];
  const setUp = async (): Promise<boolean> => {
    if (!remote) return false;
    const setAddress = (url: string, was: string) => env.DB.prepare('UPDATE open_sessions SET address = ? WHERE id = ? AND address = ?').bind(url, id, was).run();
    if (opts.channel) { const url = await adoptRoom(env, { id, startAt, endAt }, opts.channel); if (url) await setAddress(url, DISCORD_INVITE); return false; }
    // The Lobby (Bogo 2026-12-06): a host who is already in voice in the server (waiting in the Lobby, say) is moved
    // straight into the new channel by the bot, with nothing to tap in Discord. Where they are is asked while the
    // room is being made.
    const seat = rightNow ? myDiscord(env, user.id).then((d) => (d ? voiceOf(env, d.id) : null)).catch(() => null) : null;
    let room = '';
    const url = await openRoom(env, { id, title, startAt, endAt, spots, priv, ask: access === 'ask', hostId: user.id }, later, async (invite) => { await setAddress(invite, room); });
    if (!url) {
      // Planned for later: it stands, on the server's ordinary invite. Started now: there is no call to be in, so there
      // is no Session (Bogo 2026-12-25: "Never display a successful action that Discord hasn't confirmed").
      if (!rightNow) return false;
      await env.DB.prepare('DELETE FROM open_sessions WHERE id = ? AND host_user_id = ?').bind(id, user.id).run();
      throw new HttpError(502, 'Discord didn’t make the room, so nothing was started. Try again in a moment.');
    }
    room = url;
    await setAddress(url, DISCORD_INVITE);
    if (!seat) return false;
    later(lobbyChannel(env, true));
    const at = await seat;
    return at ? (await pullIntoRoom(env, id, user.id, false, at).catch(() => 'no')) === 'moved' : false;
  };
  // The room first: nobody is invited to a Session that didn't start.
  const moved = await setUp();
  await Promise.all(handles.map((h) => invite(env, id, user.id, h, t, title, later).catch(() => undefined)));
  // One live remote session per host (Bogo 2026-12-03): starting a new one ends the one still running, and its room goes.
  if (rightNow && more) {
    const { results: running } = await env.DB.prepare(`UPDATE open_sessions SET end_at = ?2, updated_at = ?2 WHERE host_user_id = ?1 AND status = 'open' AND remote = 1 AND (start_at < ?2 OR (start_at = ?2 AND id < ?3)) AND (end_at IS NULL OR end_at > ?2) AND id != ?3 RETURNING id`).bind(user.id, t, id).all<{ id: string }>();
    for (const r of running) later((async () => { await closeRoom(env, r.id).catch(() => undefined); await settleSession(env, r.id, user.id, t); })());
  }
  later(audit(env.DB, user.id, 'open_session.create', { id }));
  later(track(env, user.id, 'session_started'));
  later(tellHome(env));
  if (jobs.length) await Promise.all(jobs);
  return { id, href: '/sessions/' + id, moved, again: false };
}

/** The same key from the same member is the same Session. Nobody else's key can lead to it. */
async function idFor(userId: string, key: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('session:' + userId + ':' + key)));
  return btoa(String.fromCharCode(...h.slice(0, 9))).replace(/\+/g, '-').replace(/\//g, '_');
}

/** Invites one member by handle: a published member, not the host, not blocked either way, not already in or asked. */
async function invite(env: Env, sessionId: string, hostId: string, handle: string, t: number, title: string, later?: Later) {
  const db = env.DB;
  const p = await db.prepare(`SELECT p.owner_user_id AS id FROM profiles p WHERE p.handle = ?1 AND p.kind = 'musician' AND p.status = 'published' AND p.owner_user_id != ?2
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ?2 AND b.blocked_id = p.owner_user_id) OR (b.blocker_id = p.owner_user_id AND b.blocked_id = ?2))
      AND NOT EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = ?3 AND j.user_id = p.owner_user_id)`).bind(handle.replace(/^@/, '').toLowerCase(), hostId, sessionId).first<{ id: string }>();
  if (!p) throw new HttpError(404, 'That member can’t be invited.');
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM open_session_invites WHERE session_id = ?').bind(sessionId).first<{ n: number }>())?.n ?? 0;
  if (n >= MAX_INVITES) throw new HttpError(400, `Up to ${MAX_INVITES} invites at a time.`);
  await db.prepare('INSERT OR IGNORE INTO open_session_invites (session_id, user_id, created_at) VALUES (?, ?, ?)').bind(sessionId, p.id, t).run();
  const told = notify(env, p.id, 'session_invite', hostId, sessionId, { title }, { mail: true });
  if (later) later(told); else await told;
  return p.id;
}

/** A studio as the Session form shows it. Only what World already shows about it, and never its private address. */
export interface StudioPick { id: string; name: string; city: string; place: string; photo: string | null; verified: boolean; tz: string | null; href: string | null; /** Takes booking requests on Opus. */ books: boolean; sample?: boolean }
interface StudioRow { id: string; owner_user_id: string; handle: string; display_name: string; photo_key: string | null; cover_key: string | null; place_id: string; studio_verification: string | null; books: number }
/** A studio that hides its city can't be the place of a Session: the Session would say where it is. */
const CITY_SHOWN = "COALESCE(p.location_visibility, 'city') IN ('city', 'metro')";
const STUDIO = `SELECT p.id, p.owner_user_id, p.handle, p.display_name, p.photo_key, p.cover_key, p.place_id, d.studio_verification,
    EXISTS (SELECT 1 FROM services s WHERE s.profile_id = p.id AND s.active = 1) AS books
  FROM profiles p LEFT JOIN studio_details d ON d.profile_id = p.id LEFT JOIN places pl ON pl.id = p.place_id LEFT JOIN places m ON m.id = pl.metro_id
  WHERE p.kind = 'studio' AND p.status = 'published' AND p.place_id IS NOT NULL AND ${CITY_SHOWN}`;
const metroOf = (placeId: string | null | undefined) => { const p = PLACE_BY_ID.get(placeId ?? ''); return p ? PLACE_BY_ID.get(p.metroId) ?? p : null; };
function pickOf(r: StudioRow): StudioPick {
  const m = metroOf(r.place_id);
  return { id: r.id, name: r.display_name, city: m?.name ?? '', place: m ? [m.name, m.region || m.countryName].filter(Boolean).join(', ') : '', photo: mediaUrl(r.cover_key ?? r.photo_key), verified: r.studio_verification === 'studio', tz: zoneAt(m), href: '/studios/' + r.handle, books: !!r.books };
}

/** Preview builds only: World's labelled sample studios can be tried in the form too. Never on production (the same two switches as World). */
async function sampleStudios(env: Env): Promise<(StudioPick & { placeId: string })[]> {
  if (env.SHOW_SAMPLE_DATA !== '1' || env.SITE_ENV === 'production') return [];
  const { SAMPLE_LISTINGS } = await import('@/data/sample-world');
  return SAMPLE_LISTINGS.flatMap((l) => {
    const m = l.kind === 'studio' ? metroOf(PLACES.find((p) => p.kind === 'metro' && p.name === l.location.city)?.id) : null;
    return l.kind === 'studio' && m ? [{ id: l.id, name: l.name, city: m.name, place: [m.name, m.region || m.countryName].filter(Boolean).join(', '), photo: null, verified: l.verification === 'studio', tz: zoneAt(m), href: null, books: false, sample: true, placeId: m.id }] : [];
  });
}

/**
 * Studios to choose from when opening a session: the same studios World lists. With nothing typed, the ones in the chosen
 * city (else the member's own); typed words are looked for in the name, the city, its state and its country, wherever the
 * studio is, with the chosen city first. Blocked and revoked owners are left out, as in World.
 */
export async function findStudios(env: Env, userId: string, q: string, placeId = ''): Promise<StudioPick[]> {
  const db = env.DB, words = str(q, 60).toLowerCase().split(/[\s,]+/).filter(Boolean).slice(0, 5);
  const [mine, confirmed, hide, samples] = await Promise.all([
    metroOf(placeId) ? null : db.prepare("SELECT place_id FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(userId).first<{ place_id: string | null }>(),
    confirmedOwner(db, 'p.owner_user_id'), hiddenOwners(env, userId), sampleStudios(env),
  ]);
  const metro = metroOf(placeId) ?? metroOf(mine?.place_id), near = metro?.id ?? '';
  const HAY = "lower(p.display_name || ' ' || coalesce(pl.name, '') || ' ' || coalesce(m.name, '') || ' ' || coalesce(m.region, '') || ' ' || coalesce(m.country_name, ''))";
  const { results } = await db.prepare(`${STUDIO} AND EXISTS (SELECT 1 FROM services s WHERE s.profile_id = p.id AND s.active = 1) ${confirmed}
      AND ${words.length ? words.map((_, i) => `instr(${HAY}, ?${i + 2}) > 0`).join(' AND ') : 'coalesce(pl.metro_id, pl.id) = ?1'}
    ORDER BY (coalesce(pl.metro_id, pl.id) = ?1) DESC, (d.studio_verification = 'studio') DESC, p.display_name LIMIT 40`).bind(near, ...words).all<StudioRow>();
  const extra = samples.filter((s) => (words.length ? words.every((w) => `${s.name} ${s.place} ${PLACE_BY_ID.get(s.placeId)?.countryName ?? ''}`.toLowerCase().includes(w)) : s.placeId === near))
    .sort((a, b) => Number(b.placeId === near) - Number(a.placeId === near)).map(({ placeId: _, ...s }) => s);
  return [...results.filter((r) => !hide.has(r.owner_user_id)).map(pickOf), ...extra].slice(0, 8);
}

/** One studio by its id, in the finder's shape: opening a session straight from that studio in World. */
export async function studioPick(env: Env, id: string): Promise<StudioPick | null> {
  const key = str(id, 60), sample = /^s-\d+$/.test(key) ? (await sampleStudios(env)).find((s) => s.id === key) : null;
  if (sample) { const { placeId: _, ...s } = sample; return s; }
  const r = await env.DB.prepare(`${STUDIO} AND p.id = ?`).bind(key).first<StudioRow>();
  return r ? pickOf(r) : null;
}

/** The studio a session picked from the directory, for its card on the session page. */
export async function studioOf(db: D1Database, s: OpenSession): Promise<{ handle: string; name: string; photo: string | null } | null> {
  if (!s.studioId) return null;
  const r = await db.prepare("SELECT handle, display_name, photo_key, cover_key FROM profiles WHERE id = ? AND kind = 'studio' AND status = 'published'").bind(s.studioId).first<{ handle: string; display_name: string; photo_key: string | null; cover_key: string | null }>();
  return r ? { handle: r.handle, name: r.display_name, photo: mediaUrl(r.cover_key ?? r.photo_key) } : null;
}

/** Sessions this member is invited to and hasn't answered, soonest first. */
export async function myInvites(db: D1Database, userId: string, t = now()): Promise<OpenSession[]> {
  if (!(await sessionsReady(db)) || !(await invitesReady(db))) return [];
  const { results } = await db.prepare(`${await select(db)} WHERE s.status = 'open' AND COALESCE(s.end_at, s.start_at + 14400000) >= ?2
    AND EXISTS (SELECT 1 FROM open_session_invites i WHERE i.session_id = s.id AND i.user_id = ?1) ORDER BY s.start_at LIMIT 20`).bind(userId, t).all<Row>();
  return results.map((r) => view(r, t));
}

/** Sessions this member asked to join and is still waiting on, soonest first. */
export async function myAsks(db: D1Database, userId: string, t = now()): Promise<OpenSession[]> {
  if (!(await sessionsReady(db))) return [];
  const { results } = await db.prepare(`${await select(db)} WHERE s.status = 'open' AND COALESCE(s.end_at, s.start_at + 14400000) >= ?2
    AND EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?1 AND j.status = 'requested') ORDER BY s.start_at LIMIT 20`).bind(userId, t).all<Row>();
  return results.map((r) => view(r, t));
}

/** Up to three pictures of the people accepted into each session (null = no photo yet), for the faces on a session row. One query for the whole list. */
export async function facesFor(db: D1Database, ids: string[], shown: (userId: string) => boolean = () => true): Promise<Map<string, (string | null)[]>> {
  const out = new Map<string, (string | null)[]>();
  const list = [...new Set(ids)].slice(0, 80);
  if (!list.length || !(await sessionsReady(db))) return out;
  const { results } = await db.prepare(`SELECT j.session_id, j.user_id, p.photo_key FROM open_session_joins j
    JOIN profiles p ON p.owner_user_id = j.user_id AND p.kind = 'musician' AND p.status = 'published'
    WHERE j.status = 'accepted' AND j.session_id IN (${list.map(() => '?').join(',')}) ORDER BY j.updated_at LIMIT 400`).bind(...list).all<{ session_id: string; user_id: string; photo_key: string | null }>();
  for (const r of results) { if (!shown(r.user_id)) continue; const a = out.get(r.session_id) ?? out.set(r.session_id, []).get(r.session_id)!; if (a.length < 3) a.push(mediaUrl(r.photo_key)); }
  return out;
}

export async function getSession(db: D1Database, id: string, t = now()): Promise<OpenSession | null> {
  if (!(await sessionsReady(db))) return null;
  const r = await db.prepare(`${await select(db)} WHERE s.id = ?`).bind(str(id, 40)).first<Row>();
  return r ? view(r, t) : null;
}

/** Open sessions that haven't ended, soonest first. With a metro id, that city (and its suburbs) only. */
export async function listOpenSessions(db: D1Database, metroId: string | null = null, t = now(), max = 20): Promise<OpenSession[]> {
  if (!(await sessionsReady(db))) return [];
  const { results } = await db.prepare(`${await select(db)} WHERE s.status = 'open' AND COALESCE(s.end_at, s.start_at + 14400000) >= ? AND s.visibility = 'public' ORDER BY s.start_at LIMIT 300`.replace("AND s.visibility = 'public'", (await invitesReady(db)) ? "AND s.visibility = 'public'" : '')).bind(t).all<Row>();
  return results.map((r) => view(r, t)).filter((s) => !s.inviteOnly && (!metroId || s.metroId === metroId)).slice(0, max);
}

/** The member's own: sessions they host (with how many are waiting) and sessions they were accepted into. */
export async function mySessions(db: D1Database, userId: string, t = now()): Promise<(OpenSession & { mine: 'host' | 'going'; waiting: number })[]> {
  if (!(await sessionsReady(db))) return [];
  const { results } = await db.prepare(`${(await select(db)).replace('AS taken', `AS taken, (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'requested') AS waiting,
      (s.host_user_id = ?1) AS is_host`)}
    WHERE s.status = 'open' AND COALESCE(s.end_at, s.start_at + 14400000) >= ?2
      AND (s.host_user_id = ?1 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?1 AND j.status = 'accepted'))
    ORDER BY s.start_at LIMIT 20`).bind(userId, t).all<Row & { waiting: number; is_host: number }>();
  return results.map((r) => ({ ...view(r, t), mine: r.is_host ? 'host' as const : 'going' as const, waiting: r.is_host ? r.waiting : 0 }));
}

/** What this viewer may see and do: their role, the people going, the requests (host) and the address (host and accepted). */
export async function seatFor(db: D1Database, s: OpenSession, viewerId: string | null): Promise<SessionSeat> {
  const { results } = await db.prepare(`SELECT j.user_id, j.status, p.handle, p.display_name, p.photo_key FROM open_session_joins j
    JOIN profiles p ON p.owner_user_id = j.user_id AND p.kind = 'musician' AND p.status = 'published' WHERE j.session_id = ? ORDER BY j.updated_at`).bind(s.id)
    .all<{ user_id: string; status: JoinStatus; handle: string; display_name: string; photo_key: string | null }>();
  const isHost = viewerId === s.host.userId;
  const mine = viewerId ? results.find((r) => r.user_id === viewerId)?.status ?? null : null;
  const asked = (await invitesReady(db)) && (isHost || (viewerId && !mine))
    ? (await db.prepare(`SELECT i.user_id, p.handle, p.display_name, p.photo_key FROM open_session_invites i JOIN profiles p ON p.owner_user_id = i.user_id AND p.kind = 'musician' AND p.status = 'published'
        WHERE i.session_id = ? ORDER BY i.created_at`).bind(s.id).all<{ user_id: string; handle: string; display_name: string; photo_key: string | null }>()).results : [];
  const role = isHost ? 'host' : mine ?? (asked.some((r) => r.user_id === viewerId) ? 'invited' as const : null);
  let address: string | null = null;
  if (role === 'host' || role === 'accepted') address = (await db.prepare('SELECT address FROM open_sessions WHERE id = ?').bind(s.id).first<{ address: string }>())?.address ?? '';
  return { role, address, going: results.filter((r) => r.status === 'accepted').map(person), requests: isHost ? results.filter((r) => r.status === 'requested').map(person) : [], invited: isHost ? asked.map(person) : [] };
}

/**
 * A session that was ended or canceled no longer waits on anyone: requests to join and invitations to it leave
 * "For you". Canceled before it started (`beforeStart`), the confirmed session request it came from is canceled too,
 * freeing both people's held time.
 */
async function settleSession(env: Env, sessionId: string, hostId: string, t: number, beforeStart = false) {
  const db = env.DB;
  await db.prepare("UPDATE notifications SET read_at = COALESCE(read_at, ?1) WHERE ref_id = ?2 AND kind IN ('session_request', 'session_invite') AND read_at IS NULL").bind(t, sessionId).run().catch(() => undefined);
  if (!beforeStart || !(await sessionRequestsReady(db))) return;
  const req = await db.prepare("SELECT id, from_user_id, to_user_id, type FROM session_requests WHERE session_id = ? AND status = 'accepted'").bind(sessionId).first<{ id: string; from_user_id: string; to_user_id: string; type: string }>().catch(() => null);
  if (!req) return;
  await db.batch([
    db.prepare("UPDATE session_requests SET status = 'canceled', canceled_by = ?1, updated_at = ?2 WHERE id = ?3 AND status = 'accepted'").bind(hostId, t, req.id),
    db.prepare('DELETE FROM session_holds WHERE request_id = ?').bind(req.id),
  ]);
  const other = req.from_user_id === hostId ? req.to_user_id : req.from_user_id;
  await notify(env, other, 'sreq_canceled', hostId, req.id, { title: typeLabel(req.type).toLowerCase() + ' session', href: '/sessions/requests' });
}

/** Is this Session held in the Opus Discord (a room there, entered with a connected Discord)? */
async function heldInDiscord(env: Env, sessionId: string, remote: boolean): Promise<boolean> {
  if (!remote || !linkOn(env)) return false;
  const a = (await env.DB.prepare('SELECT address FROM open_sessions WHERE id = ?').bind(sessionId).first<{ address: string }>())?.address ?? '';
  return /^https:\/\/(discord\.gg|(www\.)?discord\.com)\//.test(a);
}

/** Sessions of this member that are over, newest first, those that started before `before`: their Past. Canceled ones never happened, so they are left out. */
export async function myPastSessions(db: D1Database, userId: string, t = now(), max = 5, before = t + 1): Promise<OpenSession[]> {
  if (!(await sessionsReady(db))) return [];
  const { results } = await db.prepare(`${await select(db)} WHERE s.status = 'open' AND s.start_at < ?4 AND COALESCE(s.end_at, s.start_at + 14400000) < ?2
      AND (s.host_user_id = ?1 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?1 AND j.status = 'accepted')
        ${(await sharedReady(db)) ? 'OR EXISTS (SELECT 1 FROM session_people w WHERE w.session_id = s.id AND w.user_id = ?1 AND w.walked > 0)' : ''})
    ORDER BY s.start_at DESC LIMIT ?3`).bind(userId, t, max, before).all<Row>();
  return results.map((r) => view(r, t));
}

export interface Seated extends Person { verified: boolean }
/**
 * Everyone accepted into these Sessions (not their hosts), as they are listed on Opus.
 * This is the whole truth: the caller cuts it down to what one viewer may see before anything leaves the server.
 */
export async function peopleIn(db: D1Database, ids: string[]): Promise<Map<string, Seated[]>> {
  const out = new Map<string, Seated[]>(), list = [...new Set(ids)];
  if (!list.length || !(await sessionsReady(db))) return out;
  const { results } = await db.prepare(`SELECT j.session_id, j.user_id, p.handle, p.display_name, p.photo_key, p.verification FROM open_session_joins j
    JOIN profiles p ON p.owner_user_id = j.user_id AND p.kind = 'musician' AND p.status = 'published'
    WHERE j.status = 'accepted' AND j.session_id IN (SELECT value FROM json_each(?1)) ORDER BY j.updated_at`).bind(JSON.stringify(list))
    .all<{ session_id: string; user_id: string; handle: string; display_name: string; photo_key: string | null; verification: string | null }>();
  for (const r of results) (out.get(r.session_id) ?? out.set(r.session_id, []).get(r.session_id)!).push({ ...person(r), verified: r.verification === 'verified' });
  return out;
}

const dropInvite = async (db: D1Database, sessionId: string, userId: string) => { if (await invitesReady(db)) await db.prepare('DELETE FROM open_session_invites WHERE session_id = ? AND user_id = ?').bind(sessionId, userId).run(); };

/** join | leave (the asker), accept | decline | remove (the host, with `userId`), cancel (the host). */
/** "There is a place left", as SQL, for the Session whose id is bound at `at`. */
const roomLeft = async (db: D1Database, at: string) => `(SELECT s.spots - ${takenSql(await sharedReady(db))} FROM open_sessions s WHERE s.id = ${at}) > 0`;
/** Give this member a place if one is left at this very moment. False = the Session is full. */
async function seat(db: D1Database, sessionId: string, userId: string, t: number): Promise<boolean> {
  const w = await db.prepare(`INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) SELECT ?1, ?2, 'accepted', ?3, ?3 WHERE ${await roomLeft(db, '?1')}
    ON CONFLICT (session_id, user_id) DO UPDATE SET status = 'accepted', updated_at = excluded.updated_at`).bind(sessionId, userId, t).run();
  return w.meta.changes > 0;
}

export async function actOnSession(env: Env, user: SessionUser, id: string, action: unknown, target: unknown) {
  const db = env.DB;
  const s = await getSession(db, id);
  if (!s) {
    // A Session someone without an Opus account started in Discord: a member can go in, and nothing else.
    const d = action === 'join' || action === 'leave' ? await discordSession(db, str(id, 40)) : null;
    if (!d) throw new HttpError(404, 'That session isn’t here.');
    await limit(db, `osession-act:${user.id}`, 60, 10 * 60_000);
    await member(db, user);
    if (action === 'leave') { if (!(await stepOut(env, user.id, d.id))) throw new HttpError(502, 'Discord didn’t take you out of the call. Leave it in Discord.'); return { ok: true }; }
    return { ok: true, go: await enterDiscordSession(env, user.id, d) };
  }
  await limit(db, `osession-act:${user.id}`, 60, 10 * 60_000);
  const t = now();
  const isHost = user.id === s.host.userId;
  // Invite only: someone who is not the host, invited or already in gets the same answer as a session that doesn't exist.
  if (s.inviteOnly && !isHost) {
    const known = await db.prepare(`SELECT 1 FROM open_session_joins WHERE session_id = ?1 AND user_id = ?2
      UNION ALL SELECT 1 FROM open_session_invites WHERE session_id = ?1 AND user_id = ?2 LIMIT 1`).bind(s.id, user.id).first().catch(() => null);
    if (!known) throw new HttpError(404, 'That session isn’t here.');
  }
  if (action === 'cancel') {
    if (!isHost) throw new HttpError(403, 'Only the host can do that.');
    // A session that has started is ended (it then reads "ended", like one whose call emptied); one still ahead is canceled.
    const ahead = s.status === 'open' && s.startAt > t;
    if (s.status === 'open' && !ahead && !s.past) await db.prepare('UPDATE open_sessions SET end_at = ?1, updated_at = ?1 WHERE id = ?2').bind(t, s.id).run();
    else if (ahead) await db.prepare("UPDATE open_sessions SET status = 'canceled', updated_at = ? WHERE id = ?").bind(t, s.id).run();
    const closed = await closeRoom(env, s.id, true).catch(() => false);
    await settleSession(env, s.id, user.id, t, ahead);
    await tellHome(env);
    // `closed` false: over on Opus, but Discord hasn't confirmed the call's end. The sweep tries again.
    return { ok: true, closed };
  }
  if (s.status !== 'open' || s.past) throw new HttpError(409, 'This session is closed.');
  if (action === 'invite') {
    if (!isHost) throw new HttpError(403, 'Only the host can do that.');
    if (!(await invitesReady(db))) throw new HttpError(503, 'Invites aren’t available right now.');
    await invite(env, s.id, user.id, str(target, 60), t, s.title);
    return { ok: true };
  }
  if (action === 'uninvite') {
    if (!isHost) throw new HttpError(403, 'Only the host can do that.');
    await db.prepare('DELETE FROM open_session_invites WHERE session_id = ? AND user_id = ?').bind(s.id, str(target, 60)).run();
    await settleNotice(db, str(target, 60), 'session_invite', s.id);
    return { ok: true };
  }
  if (action === 'accept-invite' || action === 'decline-invite') {
    const r = await db.prepare('DELETE FROM open_session_invites WHERE session_id = ? AND user_id = ?').bind(s.id, user.id).run();
    if (!r.meta.changes) throw new HttpError(404, 'That invite is gone.');
    if (action === 'accept-invite') {
      // A Session held in the Opus Discord: Discord connected and in the Opus server first. The invite is kept.
      if (await heldInDiscord(env, s.id, s.remote)) await requireDiscord(env, user.id).catch(async (e) => { await db.prepare('INSERT OR IGNORE INTO open_session_invites (session_id, user_id, created_at) VALUES (?, ?, ?)').bind(s.id, user.id, t).run(); throw e; });
      if (!(await seat(db, s.id, user.id, t))) { await db.prepare('INSERT OR IGNORE INTO open_session_invites (session_id, user_id, created_at) VALUES (?, ?, ?)').bind(s.id, user.id, t).run(); throw new HttpError(409, 'Every spot is taken.'); }
      await notify(env, s.host.userId, 'session_joined', user.id, s.id, { title: s.title });
      await track(env, user.id, 'session_joined');
      // A locked room lets them in at once (the host chose them).
      await admitToRoom(env, s.id, user.id, true).catch(() => undefined);
    }
    // Answered. (A join that was refused above keeps the invitation, so it keeps waiting too.)
    await settleNotice(db, user.id, 'session_invite', s.id);
    return { ok: true };
  }
  if (action === 'join') {
    if (isHost) throw new HttpError(400, 'You’re hosting this one.');
    if (s.inviteOnly) throw new HttpError(403, 'This session is invite only.');
    await member(db, user);
    if (s.left <= 0) throw new HttpError(409, 'Every spot is taken.');
    const held = await heldInDiscord(env, s.id, s.remote);
    // A locked room can still be knocked on (Bogo 2026-12-25): asking opens nothing, only the host's yes does.
    if (held) await requireDiscord(env, user.id);
    const blocked = await db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ?1 AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = ?1)').bind(user.id, s.host.userId).first();
    if (blocked) throw new HttpError(403, 'This session isn’t available.');
    const status = (await db.prepare('SELECT status FROM open_session_joins WHERE session_id = ? AND user_id = ?').bind(s.id, user.id).first<{ status: JoinStatus }>())?.status;
    if (status === 'accepted') return { ok: true, state: 'in' as const };
    // Asking again after a decline isn't offered; the host has answered.
    if (status === 'declined') return { ok: true };
    const room = held ? await getRoom(env, s.id) : null, face = room ? await myDiscord(env, user.id) : null;
    // The host took them out of this room. Discord keeps them out too.
    const out = !!face && !!room?.out?.includes(face.id);
    // The room stands open in Discord, so it does here: they are in at once, if there is a place left at that moment.
    if (room && !room.locked && !room.priv && !out) {
      if (!(await seat(db, s.id, user.id, t))) throw new HttpError(409, 'Every spot is taken.');
      await settleNotice(db, s.host.userId, 'session_request', s.id, user.id);
      await notify(env, s.host.userId, 'session_joined', user.id, s.id, { title: s.title });
      await track(env, user.id, 'session_joined');
      return { ok: true, state: 'in' as const };
    }
    const asked = await db.prepare(`INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) VALUES (?, ?, 'requested', ?, ?) ON CONFLICT (session_id, user_id) DO NOTHING`).bind(s.id, user.id, t, t).run();
    if (asked.meta.changes) { await notify(env, s.host.userId, 'session_request', user.id, s.id, { title: s.title }, { mail: true }); await track(env, user.id, 'session_asked'); }
    return { ok: true };
  }
  if (action === 'leave') {
    if (isHost) throw new HttpError(400, 'You’re hosting this one. End the session instead.');
    // Only someone who was in has a way into the room to give back.
    if (await db.prepare("SELECT 1 FROM open_session_joins WHERE session_id = ? AND user_id = ? AND status = 'accepted'").bind(s.id, user.id).first()) await revokeFromRoom(env, s.id, user.id).catch(() => undefined);
    await db.prepare('DELETE FROM open_session_joins WHERE session_id = ? AND user_id = ? AND status IN (\'requested\', \'accepted\')').bind(s.id, user.id).run();
    await settleNotice(db, s.host.userId, 'session_request', s.id, user.id);
    // Leaving the Session is leaving its call. Someone still in it would be counted straight back in.
    const away = s.remote ? await stepOut(env, user.id, s.id).catch(() => false) : true;
    await tellHome(env);
    return { ok: true, away };
  }
  if (action === 'remove') {
    // The host takes someone out of the Session: their spot goes back, and their way into the room with it.
    if (!isHost) throw new HttpError(403, 'Only the host can do that.');
    const who = str(target, 60);
    if (!who || who === user.id) throw new HttpError(400, 'Choose someone in the session.');
    if (!(await db.prepare("SELECT 1 FROM open_session_joins WHERE session_id = ? AND user_id = ? AND status = 'accepted'").bind(s.id, who).first())) throw new HttpError(404, 'They aren’t in this session.');
    if (s.remote) await barFromRoom(env, s.id, who).catch((e) => console.error('session bar', e));
    await db.prepare("DELETE FROM open_session_joins WHERE session_id = ? AND user_id = ? AND status = 'accepted'").bind(s.id, who).run();
    // An invitation from before would be a way straight back in.
    await dropInvite(db, s.id, who);
    // Out of the call, and no way straight back in. What Discord confirmed is what the page says.
    const out: Revoked = s.remote ? await revokeFromRoom(env, s.id, who, true).catch(() => ({ shut: false, away: false })) : { shut: true, away: true };
    await audit(db, user.id, 'open_session.remove', { id: s.id });
    return { ok: true, ...out };
  }
  if (action === 'accept' || action === 'decline') {
    if (!isHost) throw new HttpError(403, 'Only the host can do that.');
    const who = str(target, 60);
    // The place is checked by the same statement that gives it, so two yeses at once can't both take the last one.
    const r = await db.prepare(`UPDATE open_session_joins SET status = ?1, updated_at = ?2 WHERE session_id = ?3 AND user_id = ?4 AND status = 'requested'${action === 'accept' ? ` AND ${await roomLeft(db, '?3')}` : ''}`).bind(action === 'accept' ? 'accepted' : 'declined', t, s.id, who).run();
    if (!r.meta.changes && action === 'accept' && (await db.prepare("SELECT 1 FROM open_session_joins WHERE session_id = ? AND user_id = ? AND status = 'requested'").bind(s.id, who).first())) throw new HttpError(409, 'Every spot is taken.');
    if (!r.meta.changes) throw new HttpError(404, 'That request is gone.');
    if (action === 'accept') await dropInvite(db, s.id, who);
    await settleNotice(db, user.id, 'session_request', s.id, who);
    await notify(env, who, action === 'accept' ? 'session_accepted' : 'session_declined', user.id, s.id, { title: s.title }, { mail: action === 'accept' });
    if (action === 'accept') { await track(env, who, 'session_joined'); await admitToRoom(env, s.id, who, true).catch(() => undefined); }
    return { ok: true };
  }
  throw new HttpError(400, 'Unknown action.');
}
