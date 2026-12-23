/**
 * The faces in a profile's Connections preview: accepted connections with a published profile, those the viewer is also
 * connected to first. Revoked members and anyone blocked either way with the viewer are left out (hiddenOwners).
 */
import { hiddenOwners } from './directory';
import { mediaUrl } from './profiles';

export interface ConnectionFace { pid: string; handle: string; name: string; photo: string | null }

export async function connectionFaces(env: Env, ownerId: string, viewerId: string, max = 8): Promise<ConnectionFace[]> {
  const [{ results }, hidden] = await Promise.all([
    env.DB.prepare(`WITH theirs AS (SELECT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END AS u, MAX(coalesce(responded_at, created_at)) AS at
          FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status = 'accepted' GROUP BY 1)
        SELECT t.u, p.id AS pid, p.handle, p.display_name, p.photo_key,
          (?1 <> ?2 AND EXISTS (SELECT 1 FROM connections m WHERE m.status = 'accepted' AND ((m.requester_id = ?2 AND m.addressee_id = t.u) OR (m.requester_id = t.u AND m.addressee_id = ?2)))) AS mutual
        FROM theirs t JOIN profiles p ON p.owner_user_id = t.u AND p.kind = 'musician' AND p.status = 'published'
        ORDER BY mutual DESC, t.at DESC, t.u LIMIT 60`).bind(ownerId, viewerId)
      .all<{ u: string; pid: string; handle: string; display_name: string; photo_key: string | null }>(),
    hiddenOwners(env, viewerId),
  ]);
  return results.filter((r) => !hidden.has(r.u)).slice(0, max).map((r) => ({ pid: r.pid, handle: r.handle, name: r.display_name, photo: mediaUrl(r.photo_key) ?? null }));
}
