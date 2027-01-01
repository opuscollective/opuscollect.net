/**
 * Live Sessions for the Home feed. Everything public and live, plus what this member was invited to, minus:
 * the Sessions they are already in (the In Session bar has those), anyone blocked either way, revoked or not confirmed,
 * (unless they invited this member by name) a host who is invisible or who doesn't show this member that they are in a Session, and every private Session they were
 * not invited to. Pictures inside a card are only of people whose activity is open to everyone; the count is the whole room.
 */
import { confirmedOwner, hiddenOwners } from './directory.ts';
import { facesFor, listOpenSessions, myAsks, myInvites, type OpenSession } from './open-sessions.ts';
import { activityOpen, activityTold } from './status.ts';
import { lockedRooms } from './discord-link.ts';
import { orderLive, type LiveCard } from '../lib/live-row.ts';

export async function liveSessions(env: Env, viewerId: string, onlyNear = false, t = Date.now()): Promise<LiveCard[]> {
  const db = env.DB;
  const running = (s: OpenSession) => s.startAt <= t && !s.past && s.status === 'open' && s.host.userId !== viewerId;
  const [pub, inv, asks] = await Promise.all([listOpenSessions(db, null, t, 80), myInvites(db, viewerId, t), myAsks(db, viewerId, t)]);
  const invited = new Set(inv.map((s) => s.id)), asked = new Set(asks.map((s) => s.id));
  const all = [...new Map([...inv, ...pub].filter(running).map((s) => [s.id, s])).values()].slice(0, 60);
  if (!all.length) return [];
  const hosts = [...new Set(all.map((s) => s.host.userId))], ids = all.map((s) => s.id);
  const slots = (n: number, from: number) => Array.from({ length: n }, (_, i) => '?' + (i + from)).join(',');
  const [hide, open, locked, ok, conn, fol, inside] = await Promise.all([
    hiddenOwners(env, viewerId), activityOpen(env), lockedRooms(env).catch(() => new Set<string>()),
    db.prepare(`SELECT p.owner_user_id AS u FROM profiles p WHERE p.kind = 'musician' AND p.status = 'published' AND p.owner_user_id IN (${slots(hosts.length, 2)}) ${await confirmedOwner(db, 'p.owner_user_id')}
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ?1 AND b.blocked_id = p.owner_user_id) OR (b.blocked_id = ?1 AND b.blocker_id = p.owner_user_id))`).bind(viewerId, ...hosts).all<{ u: string }>(),
    db.prepare(`SELECT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END AS u FROM connections WHERE status = 'accepted' AND (requester_id = ?1 OR addressee_id = ?1)`).bind(viewerId).all<{ u: string }>(),
    db.prepare(`SELECT followee_id AS u FROM follows WHERE follower_id = ?1 AND followee_id IN (${slots(hosts.length, 2)})`).bind(viewerId, ...hosts).all<{ u: string }>().catch(() => ({ results: [] as { u: string }[] })),
    db.prepare(`SELECT session_id AS s FROM open_session_joins WHERE user_id = ?1 AND status = 'accepted' AND session_id IN (${slots(ids.length, 2)})`).bind(viewerId, ...ids).all<{ s: string }>(),
  ]);
  const real = new Set(ok.results.map((r) => r.u)), friends = new Set(conn.results.map((r) => r.u)), follows = new Set(fol.results.map((r) => r.u)), mine = new Set(inside.results.map((r) => r.s));
  const keep: OpenSession[] = [];
  for (const s of all) {
    const u = s.host.userId;
    if (mine.has(s.id) || !real.has(u) || hide.has(u)) continue;
    // Invited by name: the host told this member themselves. Otherwise the host's own setting decides, and unsure is no.
    if (invited.has(s.id) || open(u) || (friends.has(u) && (await activityTold(env, u)))) keep.push(s);
  }
  const faces = await facesFor(db, keep.map((s) => s.id), (u) => open(u) && !hide.has(u));
  const cards = keep.map((s): LiveCard => {
    const u = s.host.userId;
    return {
      id: s.id, title: s.title, host: { name: s.host.name, handle: s.host.handle, photo: s.host.photo }, faces: (faces.get(s.id) ?? []).slice(0, 2), people: s.taken + 1, capacity: s.spots + 1,
      lookingFor: s.lookingFor, place: s.remote ? 'Remote' : [s.studio, s.city].filter(Boolean).join(', '), locked: locked.has(s.id),
      seat: invited.has(s.id) ? 'invited' : asked.has(s.id) ? 'asked' : null,
      near: invited.has(s.id) ? 'invited' : friends.has(u) ? 'connection' : follows.has(u) ? 'following' : null,
    };
  });
  return orderLive(onlyNear ? cards.filter((c) => c.near) : cards);
}
