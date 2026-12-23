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

export const LIVE_MAX = 12;

/**
 * Discover's people row (Bogo 2026-12-23: "It show people that are live in a session too"): every member who is in a
 * PUBLIC Session right now, hosts and the people in it, whoever they are to the viewer. The same marks as everywhere
 * else, cut down by the same rules (`marksFor`: each member's own audience setting), and a private Session is never
 * here in any form, not even masked. Blocked and revoked members and the viewer are left out. Nothing is stored.
 */
export async function liveNow(env: Env, viewerId: string, t = Date.now()): Promise<CircleNow[]> {
  const all = await liveStatus(env, t);
  if (!Object.keys(all.creating).length) return [];
  const [marks, hide] = await Promise.all([marksFor(env.DB, all.creating, viewerId), hiddenOwners(env, viewerId)]);
  const open = Object.entries(marks).filter(([pid, m]) => m.s && !m.p && all.creating[pid]?.u !== viewerId && !hide.has(all.creating[pid]?.u ?? ''));
  if (!open.length) return [];
  // Hosts first, then the fuller rooms.
  const pick = open.sort((a, b) => (b[1].h ?? 0) - (a[1].h ?? 0) || (b[1].n ?? 0) - (a[1].n ?? 0)).slice(0, LIVE_MAX);
  const { results } = await env.DB.prepare('SELECT id, handle, display_name, photo_key, verification FROM profiles WHERE id IN (' + pick.map(() => '?').join(',') + ") AND kind = 'musician' AND status = 'published'")
    .bind(...pick.map(([pid]) => pid)).all<{ id: string; handle: string; display_name: string; photo_key: string | null; verification: string | null }>();
  const by = new Map(results.map((r) => [r.id, r]));
  const out: CircleNow[] = [];
  for (const [pid, m] of pick) {
    const r = by.get(pid);
    if (r) out.push({ pid, name: r.display_name, photo: r.photo_key ? mediaUrl(r.photo_key) : null, verified: r.verification === 'verified', href: '/sessions/' + m.s, line: m.t || presenceLabel(m), live: true });
  }
  return out;
}
