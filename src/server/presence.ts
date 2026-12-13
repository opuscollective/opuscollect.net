/**
 * Opus Presence (Bogo 2026-12-13): what a creative is doing right now, told from the Session lifecycle alone.
 * No new tracking and no migration. A member is "Creating now" while they are the host of, or accepted into,
 * a Session that is:
 * - open (not canceled), started, and not yet over (its own end, or the four-hour default; a Discord room that
 *   empties ends the session through `sweepRooms`, and starting a new live session ends the last one);
 * - public. An invite-only Session is never shown, not even as "in a private session".
 * And the member has not hidden their activity (Settings, `quiet` in the status document, src/server/status.ts).
 * Leaving a Session (or being taken out) removes it at once, because the join row is no longer accepted.
 * Visitors get nothing: presence is for signed-in members only.
 */
import { invitesReady, sessionsReady } from './open-sessions';
import { mediaUrl } from './profiles';
import { PLACE_BY_ID } from '@/data/places';
import { now } from './util';

/** A session counts as over this long after it started when it has no end of its own (the same rule as open-sessions). */
const DEFAULT_MS = 4 * 3_600_000;

export interface Presence {
  sessionId: string; href: string; title: string; remote: boolean; city: string; studio: string;
  /** Host plus accepted people: everyone in the Session. */
  people: number; spots: number; startedAt: number;
  faces: { name: string; photo: string | null }[];
}
/** The compact form drawn on cards (GET /api/status): s = session id, t = title, n = people, r = remote. */
export interface PresenceMark { s: string; t: string; n: number; r: 0 | 1 }

interface Row { id: string; title: string; remote: number | null; place_id: string; studio: string; spots: number; start_at: number; host_user_id: string; taken: number }

const liveWhere = (pub: boolean) => `s.status = 'open' AND s.start_at <= ?1 AND COALESCE(s.end_at, s.start_at + ${DEFAULT_MS}) > ?1${pub ? " AND COALESCE(s.visibility, 'public') = 'public'" : ''}`;
const cityOf = (placeId: string) => { const p = PLACE_BY_ID.get(placeId); return p ? (PLACE_BY_ID.get(p.metroId) ?? p).name : ''; };

/**
 * Every member creating right now, by profile id, for the cards. One query; quiet members are left out by the caller.
 * When a member is in two live public sessions, the one that started last wins.
 */
export async function liveMarks(db: D1Database, quiet: Set<string>, t = now()): Promise<Record<string, PresenceMark>> {
  if (!(await sessionsReady(db))) return {};
  const pub = await invitesReady(db);
  const { results } = await db.prepare(`SELECT s.id, s.title, ${pub ? 's.remote' : '0 AS remote'}, s.start_at, x.user_id, p.id AS pid,
      1 + (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted') AS n
    FROM open_sessions s
    JOIN (SELECT id AS session_id, host_user_id AS user_id FROM open_sessions WHERE status = 'open' AND start_at <= ?1
          UNION ALL SELECT session_id, user_id FROM open_session_joins WHERE status = 'accepted') x ON x.session_id = s.id
    JOIN profiles p ON p.owner_user_id = x.user_id AND p.kind = 'musician' AND p.status = 'published'
    WHERE ${liveWhere(pub)}
    ORDER BY s.start_at LIMIT 2000`).bind(t).all<{ id: string; title: string; remote: number; start_at: number; user_id: string; pid: string; n: number }>();
  const out: Record<string, PresenceMark> = {};
  for (const r of results) if (!quiet.has(r.user_id)) out[r.pid] = { s: r.id, t: r.title, n: r.n, r: r.remote ? 1 : 0 };
  return out;
}

/** One member's live public Session, with who is in it, for their profile. Null when there is none (or it is private). */
export async function presenceOf(db: D1Database, userId: string, t = now()): Promise<Presence | null> {
  if (!(await sessionsReady(db))) return null;
  const pub = await invitesReady(db);
  const r = await db.prepare(`SELECT s.id, s.title, ${pub ? 's.remote' : '0 AS remote'}, s.place_id, s.studio, s.spots, s.start_at, s.host_user_id,
      (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted') AS taken
    FROM open_sessions s
    WHERE ${liveWhere(pub)} AND (s.host_user_id = ?2 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?2 AND j.status = 'accepted'))
      AND EXISTS (SELECT 1 FROM profiles h WHERE h.owner_user_id = s.host_user_id AND h.kind = 'musician' AND h.status = 'published')
    ORDER BY s.start_at DESC LIMIT 1`).bind(t, userId).first<Row>();
  if (!r) return null;
  const { results: faces } = await db.prepare(`SELECT p.display_name, p.photo_key FROM (
      SELECT ?1 AS user_id, 0 AS o UNION ALL SELECT user_id, 1 FROM open_session_joins WHERE session_id = ?2 AND status = 'accepted') x
    JOIN profiles p ON p.owner_user_id = x.user_id AND p.kind = 'musician' AND p.status = 'published' ORDER BY x.o LIMIT 4`).bind(r.host_user_id, r.id).all<{ display_name: string; photo_key: string | null }>();
  return {
    sessionId: r.id, href: '/sessions/' + r.id, title: r.title, remote: !!r.remote, city: cityOf(r.place_id), studio: r.remote ? '' : r.studio,
    people: 1 + r.taken, spots: r.spots, startedAt: r.start_at,
    faces: faces.map((f) => ({ name: f.display_name, photo: mediaUrl(f.photo_key) })),
  };
}

export type SeatRole = 'host' | 'in' | 'asked' | 'invited' | null;
/** Where the viewer stands in a Session, so the profile offers the one action that fits. */
export async function viewerSeat(db: D1Database, sessionId: string, viewerId: string): Promise<SeatRole> {
  const pub = await invitesReady(db);
  const r = await db.prepare(`SELECT (SELECT host_user_id = ?2 FROM open_sessions WHERE id = ?1) AS host,
      (SELECT status FROM open_session_joins WHERE session_id = ?1 AND user_id = ?2) AS j
      ${pub ? ', EXISTS (SELECT 1 FROM open_session_invites WHERE session_id = ?1 AND user_id = ?2) AS inv' : ', 0 AS inv'}`).bind(sessionId, viewerId)
    .first<{ host: number | null; j: string | null; inv: number }>();
  if (!r) return null;
  if (r.host) return 'host';
  if (r.j === 'accepted') return 'in';
  if (r.j === 'requested') return 'asked';
  if (r.inv) return 'invited';
  return null;
}

export { presenceLine } from '../lib/presence.ts';
