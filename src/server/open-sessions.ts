/**
 * Public studio sessions (Bogo 2026-11-29): a member opens a session, it shows in Happening, and other members
 * ask to join. Rules enforced here, not in the pages:
 * - The host approves each person (Bogo's choice). Nobody joins by themselves.
 * - The public sees the city and the studio's name. The address goes only to the host and to accepted people.
 * - Hosting and asking need a published profile (a confirmed, real member), like everything else on Opus.
 * - Spots are the host's number (Bogo: the host sets the max, not the studio); accepting stops when they are taken. Shown as "4 / 10".
 * - `note` is the session's goal (what will go on); `looking_for` is who the host needs ("R&B vocalists"), shown on the card.
 * Real rows only. Safe before migration 0019 reaches a database (`sessionsReady`).
 */
import { ensurePlace } from './places';
import { HttpError, now, randomId, str, audit } from './util';
import { limit } from './ratelimit';
import { mediaUrl } from './profiles';
import type { SessionUser } from './session';
import { PLACE_BY_ID } from '@/data/places';
import { isDay, zonedToUtc } from '@/lib/booking-time';
import { formatEventWhen } from '@/lib/events';
import { tzForPlace } from '@/lib/place-tz';

export const MAX_SPOTS = 20;
const MAX_AHEAD_MS = 120 * 86_400_000;

let ready: Promise<boolean> | null = null;
export function sessionsReady(db: D1Database): Promise<boolean> {
  ready ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'open_session_joins'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}

export interface Person { userId: string; handle: string; name: string; photo: string | null }
export interface OpenSession {
  id: string; href: string; title: string; note: string; lookingFor: string; startAt: number; endAt: number | null; timezone: string; when: string;
  placeId: string; metroId: string; city: string; studio: string; spots: number; taken: number; left: number; status: 'open' | 'canceled'; past: boolean; host: Person;
}
type JoinStatus = 'requested' | 'accepted' | 'declined';
export interface SessionSeat {
  role: 'host' | JoinStatus | null;
  /** Only for the host and accepted people. */
  address: string | null;
  going: Person[];
  /** Only for the host. */
  requests: Person[];
}

interface Row {
  id: string; host_user_id: string; title: string; note: string; looking_for: string; start_at: number; end_at: number | null; timezone: string; place_id: string; studio: string; address: string;
  spots: number; status: 'open' | 'canceled'; taken: number; handle: string; display_name: string; photo_key: string | null;
}
const SELECT = `SELECT s.*, p.handle, p.display_name, p.photo_key,
    (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted') AS taken
  FROM open_sessions s JOIN profiles p ON p.owner_user_id = s.host_user_id AND p.kind = 'musician' AND p.status = 'published'`;
const endsAt = (r: { start_at: number; end_at: number | null }) => r.end_at ?? r.start_at + 4 * 3_600_000;
function view(r: Row, t = now()): OpenSession {
  const pl = PLACE_BY_ID.get(r.place_id);
  return {
    id: r.id, href: '/sessions/' + r.id, title: r.title, note: r.note, lookingFor: r.looking_for ?? '', startAt: r.start_at, endAt: r.end_at, timezone: r.timezone, when: formatEventWhen(r.start_at, r.end_at, r.timezone, t),
    placeId: r.place_id, metroId: pl?.metroId ?? r.place_id, city: pl ? (PLACE_BY_ID.get(pl.metroId) ?? pl).name : '', studio: r.studio,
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

export async function createSession(env: Env, user: SessionUser, body: Record<string, unknown>) {
  if (!(await sessionsReady(env.DB))) throw new HttpError(503, 'Sessions open here soon.');
  await member(env.DB, user);
  await limit(env.DB, `osession:${user.id}`, 6, 24 * 3_600_000);
  const title = str(body.title, 80);
  if (title.length < 3) throw new HttpError(400, 'Name the session.', 'title');
  const placeId = str(body.placeId, 80), place = PLACE_BY_ID.get(placeId);
  if (!place || !(await ensurePlace(env, placeId))) throw new HttpError(400, 'Choose the city.', 'placeId');
  const timezone = tzForPlace(place) ?? 'UTC';
  const date = str(body.date, 10);
  if (!isDay(date)) throw new HttpError(400, 'Choose a date.', 'date');
  const t = now();
  const startAt = zonedToUtc(date, minutesOf(str(body.time, 5), 'time'), timezone);
  if (startAt < t) throw new HttpError(400, 'Choose a time that hasn’t passed yet.', 'date');
  if (startAt > t + MAX_AHEAD_MS) throw new HttpError(400, 'Sessions can be opened up to four months ahead.', 'date');
  let endAt: number | null = null;
  const endTime = str(body.endTime, 5);
  if (endTime) { endAt = zonedToUtc(date, minutesOf(endTime, 'endTime'), timezone); if (endAt <= startAt) endAt += 86_400_000; }
  const spots = Math.round(Number(body.spots));
  if (!(spots >= 1 && spots <= MAX_SPOTS)) throw new HttpError(400, `Choose 1 to ${MAX_SPOTS} spots.`, 'spots');
  const id = randomId(9);
  await env.DB.prepare(`INSERT INTO open_sessions (id, host_user_id, title, note, looking_for, start_at, end_at, timezone, place_id, studio, address, spots, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`)
    .bind(id, user.id, title, str(body.note, 600), str(body.lookingFor, 60), startAt, endAt, timezone, placeId, str(body.studio, 80), str(body.address, 200), spots, t, t).run();
  await audit(env.DB, user.id, 'open_session.create', { id });
  return { id, href: '/sessions/' + id };
}

export async function getSession(db: D1Database, id: string, t = now()): Promise<OpenSession | null> {
  if (!(await sessionsReady(db))) return null;
  const r = await db.prepare(`${SELECT} WHERE s.id = ?`).bind(str(id, 40)).first<Row>();
  return r ? view(r, t) : null;
}

/** Open sessions that haven't ended, soonest first. With a metro id, that city (and its suburbs) only. */
export async function listOpenSessions(db: D1Database, metroId: string | null = null, t = now(), max = 20): Promise<OpenSession[]> {
  if (!(await sessionsReady(db))) return [];
  const { results } = await db.prepare(`${SELECT} WHERE s.status = 'open' AND COALESCE(s.end_at, s.start_at + 14400000) >= ? ORDER BY s.start_at LIMIT 80`).bind(t).all<Row>();
  return results.map((r) => view(r, t)).filter((s) => !metroId || s.metroId === metroId).slice(0, max);
}

/** The member's own: sessions they host (with how many are waiting) and sessions they were accepted into. */
export async function mySessions(db: D1Database, userId: string, t = now()): Promise<(OpenSession & { mine: 'host' | 'going'; waiting: number })[]> {
  if (!(await sessionsReady(db))) return [];
  const { results } = await db.prepare(`${SELECT.replace('AS taken', `AS taken, (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'requested') AS waiting,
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
  const role = isHost ? 'host' : mine;
  let address: string | null = null;
  if (role === 'host' || role === 'accepted') address = (await db.prepare('SELECT address FROM open_sessions WHERE id = ?').bind(s.id).first<{ address: string }>())?.address ?? '';
  return { role, address, going: results.filter((r) => r.status === 'accepted').map(person), requests: isHost ? results.filter((r) => r.status === 'requested').map(person) : [] };
}

/** join | leave (the asker), accept | decline (the host, with `userId`), cancel (the host). */
export async function actOnSession(env: Env, user: SessionUser, id: string, action: unknown, target: unknown) {
  const db = env.DB;
  const s = await getSession(db, id);
  if (!s) throw new HttpError(404, 'That session isn’t here.');
  await limit(db, `osession-act:${user.id}`, 60, 10 * 60_000);
  const t = now();
  const isHost = user.id === s.host.userId;
  if (action === 'cancel') {
    if (!isHost) throw new HttpError(403, 'Only the host can do that.');
    await db.prepare("UPDATE open_sessions SET status = 'canceled', updated_at = ? WHERE id = ?").bind(t, s.id).run();
    return { ok: true };
  }
  if (s.status !== 'open' || s.past) throw new HttpError(409, 'This session is closed.');
  if (action === 'join') {
    if (isHost) throw new HttpError(400, 'You’re hosting this one.');
    await member(db, user);
    const blocked = await db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ?1 AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = ?1)').bind(user.id, s.host.userId).first();
    if (blocked) throw new HttpError(403, 'This session isn’t available.');
    // Asking again after a decline isn't offered; the host has answered.
    await db.prepare(`INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) VALUES (?, ?, 'requested', ?, ?) ON CONFLICT (session_id, user_id) DO NOTHING`).bind(s.id, user.id, t, t).run();
    return { ok: true };
  }
  if (action === 'leave') {
    await db.prepare('DELETE FROM open_session_joins WHERE session_id = ? AND user_id = ? AND status IN (\'requested\', \'accepted\')').bind(s.id, user.id).run();
    return { ok: true };
  }
  if (action === 'accept' || action === 'decline') {
    if (!isHost) throw new HttpError(403, 'Only the host can do that.');
    const who = str(target, 60);
    if (action === 'accept' && s.left <= 0) throw new HttpError(409, 'Every spot is taken.');
    const r = await db.prepare(`UPDATE open_session_joins SET status = ?, updated_at = ? WHERE session_id = ? AND user_id = ? AND status = 'requested'`).bind(action === 'accept' ? 'accepted' : 'declined', t, s.id, who).run();
    if (!r.meta.changes) throw new HttpError(404, 'That request is gone.');
    return { ok: true };
  }
  throw new HttpError(400, 'Unknown action.');
}
