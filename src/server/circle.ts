/**
 * The people in a public Session right now, for Search. The viewer's own connections who are online are a different
 * question with one answer: `onlineNow` in online.ts.
 */
import { hiddenOwners } from './directory.ts';
import { marksFor } from './presence.ts';
import { invisibleUsers, liveStatus } from './status.ts';
import { mediaUrl } from './profiles.ts';
import { presenceLabel } from '../lib/session-room.ts';

export interface CircleNow { pid: string; name: string; href: string; photo: string | null; verified: boolean; line: string; live: boolean }

export const LIVE_MAX = 12;

/**
 * Discover's people row (Bogo 2026-12-23: "It show people that are live in a session too"): every member who is in a
 * PUBLIC Session right now, hosts and the people in it, whoever they are to the viewer. The same marks as everywhere
 * else, cut down by the same rules (`marksFor`: each member's own audience setting), and a private Session is never
 * here in any form, not even masked. Blocked, revoked and
 * invisible members ("Show when I'm online" off) and the viewer are left out. Nothing is stored.
 */
export async function liveNow(env: Env, viewerId: string, t = Date.now()): Promise<CircleNow[]> {
  const all = await liveStatus(env, t);
  if (!Object.keys(all.creating).length) return [];
  const [marks, hide, unseen] = await Promise.all([marksFor(env.DB, all.creating, viewerId), hiddenOwners(env, viewerId), invisibleUsers(env, t)]);
  const open = Object.entries(marks).filter(([pid, m]) => m.s && !m.p && all.creating[pid]?.u !== viewerId && !hide.has(all.creating[pid]?.u ?? '') && !unseen.has(all.creating[pid]?.u ?? ''));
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
