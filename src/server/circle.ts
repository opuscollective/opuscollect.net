/**
 * "Online" on Home (was "Active now"; Bogo 2026-12-17): the viewer's own connections who are in a Session right now, or simply online.
 * It adds no new fact about anyone: it is the same live status every card already draws (status.ts `liveStatus`),
 * cut down for this viewer by the same rules (presence.ts `marksFor`: each member's own audience setting, private
 * Sessions masked; the Online opt-out is applied inside `liveStatus`), then narrowed to accepted connections, with
 * blocked and revoked members left out. Nothing is stored.
 */
import { hiddenOwners } from './directory.ts';
import { marksFor } from './presence.ts';
import { liveStatus } from './status.ts';
import { mediaUrl } from './profiles.ts';
import { presenceLabel } from '../lib/session-room.ts';

export interface CircleNow { pid: string; name: string; href: string; photo: string | null; verified: boolean; line: string; live: boolean }

export const CIRCLE_MAX = 24;

export async function circleNow(env: Env, viewerId: string, t = Date.now()): Promise<CircleNow[]> {
  const all = await liveStatus(env, t);
  const online = new Set(all.online);
  if (!online.size && !Object.keys(all.creating).length) return [];
  const [marks, hide, rows] = await Promise.all([
    marksFor(env.DB, all.creating, viewerId),
    hiddenOwners(env, viewerId),
    env.DB.prepare(`SELECT p.id, p.handle, p.display_name, p.photo_key, p.verification, p.owner_user_id AS u FROM connections c
        JOIN profiles p ON p.owner_user_id = (CASE WHEN c.requester_id = ?1 THEN c.addressee_id ELSE c.requester_id END)
          AND p.kind = 'musician' AND p.status = 'published'
        WHERE (c.requester_id = ?1 OR c.addressee_id = ?1) AND c.status = 'accepted' LIMIT 2000`)
      .bind(viewerId).all<{ id: string; handle: string; display_name: string; photo_key: string | null; verification: string | null; u: string }>().then((r) => r.results),
  ]);
  const out: CircleNow[] = [];
  for (const r of rows) {
    if (hide.has(r.u) || r.u === viewerId) continue;
    const m = marks[r.id];
    if (!m && !online.has(r.id)) continue;
    out.push({
      pid: r.id, name: r.display_name, photo: r.photo_key ? mediaUrl(r.photo_key) : null, verified: r.verification === 'verified',
      // An open Session is a door to it; a private one tells only that it is happening, so the door is the person.
      href: m && m.s ? '/sessions/' + m.s : '/' + r.handle,
      line: m ? presenceLabel(m) : 'Online', live: !!m,
    });
  }
  return out.sort((a, b) => Number(b.live) - Number(a.live) || a.name.localeCompare(b.name)).slice(0, CIRCLE_MAX);
}
