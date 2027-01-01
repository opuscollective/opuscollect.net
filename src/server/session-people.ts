import type { SessionUser } from './session.ts';
import { hiddenOwners } from './directory';
import { onlineNow } from './online';
import { sessionsReady } from './open-sessions';
import { mediaUrl } from './profiles';

/**
 * Who to start a Session with, for the Sessions panel when nothing is on (Bogo 2027-01-01: "past sessions, recent
 * collaborators, available connections"). People the member was really in a Session with in the last 90 days first, then
 * their connections, whoever is here now leading. Real rows only; whether someone is here comes from `onlineNow`, so
 * Invisible and every audience setting hold, and someone who is not a connection is never said to be online.
 */
export interface SessionPerson { handle: string; name: string; photo: string | null; verified: boolean; line: string; here: boolean }

export async function sessionPeople(env: Env, user: SessionUser, t = Date.now(), max = 8): Promise<SessionPerson[]> {
  const db = env.DB, ready = await sessionsReady(db);
  const [hide, circle, met] = await Promise.all([
    hiddenOwners(env, user.id),
    onlineNow(env, user, t).catch(() => null),
    ready ? db.prepare(`SELECT p.handle, p.display_name, p.photo_key, p.verification, o.u, MAX(s.start_at) AS at FROM open_sessions s
        JOIN (SELECT id AS sid, host_user_id AS u FROM open_sessions UNION SELECT session_id, user_id FROM open_session_joins WHERE status = 'accepted') o ON o.sid = s.id AND o.u != ?1
        JOIN profiles p ON p.owner_user_id = o.u AND p.kind = 'musician' AND p.status = 'published'
      WHERE s.status = 'open' AND s.start_at BETWEEN ?2 AND ?3
        AND (s.host_user_id = ?1 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?1 AND j.status = 'accepted'))
      GROUP BY o.u ORDER BY at DESC LIMIT 12`).bind(user.id, t - 90 * 86400_000, t).all<{ handle: string; display_name: string; photo_key: string | null; verification: string | null; u: string; at: number }>().then((r) => r.results).catch(() => []) : [],
  ]);
  const here = new Map((circle?.people ?? []).map((p) => [p.handle, p]));
  const out: SessionPerson[] = met.filter((r) => !hide.has(r.u)).map((r) => ({ handle: r.handle, name: r.display_name, photo: mediaUrl(r.photo_key), verified: r.verification === 'verified', line: 'Created together', here: here.has(r.handle) }));
  const seen = new Set(out.map((p) => p.handle));
  for (const p of [...(circle?.people ?? []), ...(circle?.away ?? [])]) {
    if (out.length >= max) break;
    if (!seen.has(p.handle)) out.push({ handle: p.handle, name: p.name, photo: p.photo, verified: p.verified, line: here.has(p.handle) ? p.line || 'Online' : p.role || 'Connection', here: here.has(p.handle) });
  }
  return out.sort((a, b) => Number(b.here) - Number(a.here)).slice(0, max);
}
