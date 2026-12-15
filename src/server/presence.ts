/**
 * Opus Presence (Bogo 2026-12-13): what a creative is doing right now, told from the Session lifecycle alone.
 * No new tracking and no migration. A member is "Creating now" while they are the host of, or accepted into,
 * a Session that is:
 * - open (not canceled), started, and not yet over (its own end, or the four-hour default; a Discord room that
 *   empties ends the session through `sweepRooms`, and starting a new live session ends the last one);
 * Who sees it (Bogo 2026-12-15, the most restrictive rule wins): the member's own setting (Everyone on Opus,
 * Connections only, Nobody; src/server/status.ts), then the Session's. A private (invite-only) Session tells someone
 * outside it only that the member is "in a private Session": never its name, people, place or what it is working on.
 * Leaving a Session (or being taken out) removes it at once, because the join row is no longer accepted.
 * Visitors get nothing: presence is for signed-in members only.
 */
import { invitesReady, sessionsReady } from './open-sessions';
import { mediaUrl } from './profiles';
import { PLACE_BY_ID } from '@/data/places';
import { now } from './util';
import { maskMark, maySeeActivity, type Audience, type SessionMark } from '../lib/session-room.ts';

/** A session counts as over this long after it started when it has no end of its own (the same rule as open-sessions). */
const DEFAULT_MS = 4 * 3_600_000;

export interface Presence {
  sessionId: string; href: string; title: string; remote: boolean; city: string; studio: string;
  /** Host plus accepted people: everyone in the Session. */
  people: number; spots: number; startedAt: number;
  faces: { name: string; photo: string | null }[];
  /** The member hosts it (else they are in it). */
  hosting: boolean;
  /** Invite only. For someone outside it everything else here is blank: only "in a private Session" is told. */
  private: boolean;
  /** The viewer is outside a private Session: no name, people, place or link. */
  masked: boolean;
}
/** What the cards carry for one member, before it is cut down for a viewer: `u` their user id, `a` who may see it. */
export interface LiveMark extends SessionMark { u: string; a: Audience }

interface Row { id: string; title: string; remote: number | null; place_id: string; studio: string; spots: number; start_at: number; host_user_id: string; taken: number; visibility: string | null }

const liveWhere = `s.status = 'open' AND s.start_at <= ?1 AND COALESCE(s.end_at, s.start_at + ${DEFAULT_MS}) > ?1`;
const cityOf = (placeId: string) => { const p = PLACE_BY_ID.get(placeId); return p ? (PLACE_BY_ID.get(p.metroId) ?? p).name : ''; };

/**
 * Every member in a Session right now, by profile id. One query. Private Sessions are included here and cut down
 * per viewer by `marksFor`; `audienceOf` is each member's own setting. When a member is in two live Sessions, the
 * one that started last wins.
 */
export async function liveMarks(db: D1Database, audienceOf: (userId: string) => Audience, locked: Set<string>, t = now()): Promise<Record<string, LiveMark>> {
  if (!(await sessionsReady(db))) return {};
  const more = await invitesReady(db);
  const { results } = await db.prepare(`SELECT s.id, s.title, ${more ? 's.remote, s.visibility' : "0 AS remote, 'public' AS visibility"}, s.start_at, s.host_user_id, x.user_id, p.id AS pid,
      1 + (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted') AS n
    FROM open_sessions s
    JOIN (SELECT id AS session_id, host_user_id AS user_id FROM open_sessions WHERE status = 'open' AND start_at <= ?1
          UNION ALL SELECT session_id, user_id FROM open_session_joins WHERE status = 'accepted') x ON x.session_id = s.id
    JOIN profiles p ON p.owner_user_id = x.user_id AND p.kind = 'musician' AND p.status = 'published'
    WHERE ${liveWhere}
    ORDER BY s.start_at LIMIT 2000`).bind(t).all<{ id: string; title: string; remote: number; visibility: string | null; start_at: number; host_user_id: string; user_id: string; pid: string; n: number }>();
  const out: Record<string, LiveMark> = {};
  for (const r of results) out[r.pid] = { s: r.id, t: r.title, n: r.n, r: r.remote ? 1 : 0, h: r.user_id === r.host_user_id ? 1 : 0, k: locked.has(r.id) ? 1 : 0, p: r.visibility === 'invite' ? 1 : 0, u: r.user_id, a: audienceOf(r.user_id) };
  return out;
}

/** The viewer's accepted connections, as user ids. */
export async function connectionsOf(db: D1Database, userId: string): Promise<Set<string>> {
  const { results } = await db.prepare(`SELECT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END AS u FROM connections
    WHERE status = 'accepted' AND (requester_id = ?1 OR addressee_id = ?1) LIMIT 5000`).bind(userId).all<{ u: string }>().catch(() => ({ results: [] as { u: string }[] }));
  return new Set(results.map((r) => r.u));
}

/**
 * The marks one viewer may see (the most restrictive rule wins): a member's own setting first (Everyone, Connections
 * only, Nobody), then the Session's: a private Session tells someone outside it only that it is happening.
 */
export async function marksFor(db: D1Database, all: Record<string, LiveMark>, viewerId: string): Promise<Record<string, SessionMark>> {
  const list = Object.entries(all);
  if (!list.length) return {};
  const inside = new Set(list.filter(([, m]) => m.u === viewerId).map(([, m]) => m.s));
  const conn = list.some(([, m]) => m.a === 'connections' && m.u !== viewerId) ? await connectionsOf(db, viewerId) : new Set<string>();
  const out: Record<string, SessionMark> = {};
  for (const [pid, { u, a, ...m }] of list) {
    if (!maySeeActivity(a, u === viewerId, conn.has(u))) continue;
    out[pid] = m.p && !inside.has(m.s) ? maskMark(m) : m;
  }
  return out;
}

/**
 * One member's live Session for their profile and World card, as `viewerId` may see it. Null when there is none.
 * The caller has already applied the member's own audience setting (`mayViewActivity` in status.ts).
 */
export async function presenceOf(db: D1Database, userId: string, viewerId: string | null = null, t = now(), shown: (userId: string) => boolean = () => true): Promise<Presence | null> {
  if (!(await sessionsReady(db))) return null;
  const more = await invitesReady(db);
  const r = await db.prepare(`SELECT s.id, s.title, ${more ? 's.remote, s.visibility' : "0 AS remote, 'public' AS visibility"}, s.place_id, s.studio, s.spots, s.start_at, s.host_user_id,
      (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted') AS taken
    FROM open_sessions s
    WHERE ${liveWhere} AND (s.host_user_id = ?2 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?2 AND j.status = 'accepted'))
      AND EXISTS (SELECT 1 FROM profiles h WHERE h.owner_user_id = s.host_user_id AND h.kind = 'musician' AND h.status = 'published')
    ORDER BY s.start_at DESC LIMIT 1`).bind(t, userId).first<Row>();
  if (!r) return null;
  const hosting = r.host_user_id === userId, priv = r.visibility === 'invite';
  if (priv && viewerId !== userId) {
    const seat = viewerId ? await viewerSeat(db, r.id, viewerId) : null;
    if (seat !== 'host' && seat !== 'in' && seat !== 'invited')
      return { sessionId: '', href: '', title: '', remote: !!r.remote, city: '', studio: '', people: 0, spots: 0, startedAt: 0, faces: [], hosting: false, private: true, masked: true };
  }
  const { results: all } = await db.prepare(`SELECT x.user_id, p.display_name, p.photo_key FROM (
      SELECT ?1 AS user_id, 0 AS o UNION ALL SELECT user_id, 1 FROM open_session_joins WHERE session_id = ?2 AND status = 'accepted') x
    JOIN profiles p ON p.owner_user_id = x.user_id AND p.kind = 'musician' AND p.status = 'published' ORDER BY x.o LIMIT 12`).bind(r.host_user_id, r.id).all<{ user_id: string; display_name: string; photo_key: string | null }>();
  // Other people in the Session are pictured only when their own setting shows their activity to everyone (or the viewer is the subject).
  const faces = all.filter((f) => f.user_id === userId || viewerId === userId || shown(f.user_id)).slice(0, 4);
  return {
    sessionId: r.id, href: '/sessions/' + r.id, title: r.title, remote: !!r.remote, city: cityOf(r.place_id), studio: r.remote ? '' : r.studio,
    people: 1 + r.taken, spots: r.spots, startedAt: r.start_at,
    faces: faces.map((f) => ({ name: f.display_name, photo: mediaUrl(f.photo_key) })),
    hosting, private: priv, masked: false,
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
