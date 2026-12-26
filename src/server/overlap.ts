/**
 * What a signed-in visitor has in common with a member: connections they both hold and published works
 * they both appear on. Real rows only; empty when there is no overlap. Never cached publicly.
 */
import { hiddenOwners } from './directory';
import { mayOpen, readIdentity } from './identity';
import { maySee } from '@/lib/profile-identity';
import { mediaUrl } from './profiles';

export interface Overlap {
  /** The visitor and this member are already connected. */
  connected: boolean;
  mutualCount: number;
  mutuals: { handle: string; name: string; photo: string | null }[];
  works: { id: string; title: string; cover: string | null; year: string }[];
}

export const NO_OVERLAP: Overlap = { connected: false, mutualCount: 0, mutuals: [], works: [] };

/** How many people a member is connected to: accepted connections, each counted once. */
export async function connectionCount(db: D1Database, userId: string): Promise<number> {
  const r = await db.prepare("SELECT COUNT(DISTINCT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END) AS n FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status = 'accepted'")
    .bind(userId).first<{ n: number }>();
  return r?.n ?? 0;
}

/** One settings read per person with mutual connections, so the most are capped; past it a count is left out, never guessed. */
const MUTUALS_MAX = 100;

/**
 * How many connections a member shares with each of these people, for suggestions (their order and the "N mutual" line).
 * The same rules as overlap() below: nothing for someone who switched Connections off, and people in `hidden` (access
 * ended, or blocked either way) are not counted. Anyone not in the answer has no count to show.
 */
export async function mutualCounts(env: Env, people: { userId: string; profileId: string }[], links: { friends: Map<string, Set<string>>; mine: Set<string>; hidden: Set<string> }): Promise<Map<string, number>> {
  const known = people.map((p) => ({ ...p, n: [...(links.friends.get(p.userId) ?? [])].filter((u) => links.mine.has(u) && !links.hidden.has(u)).length }))
    .filter((p) => p.n > 0).sort((a, b) => b.n - a.n).slice(0, MUTUALS_MAX);
  // Their own audience for Connections, read as the profile reads it. One that can't be read shows nothing.
  const shown = new Set((await Promise.all(known.map(async (p) => {
    try {
      await env.WAITLIST.get(`page:${p.profileId}`); // readIdentity takes a failed read for "nothing saved"; here it has to throw
      return maySee((await readIdentity(env, { id: p.profileId, locationVisibility: 'city' })).vis, 'connections', links.mine.has(p.userId) ? 'connections' : 'all') ? p.profileId : null;
    } catch { return null; }
  }))).filter((x) => x !== null));
  return new Map(known.filter((p) => shown.has(p.profileId)).map((p) => [p.userId, p.n]));
}

/**
 * Mutual connections follow the same rules as the profile's Connections (connection-faces.ts): the member says who
 * sees them, and nobody else is sent a name or a count; people whose access has ended or who are blocked either way are left out.
 */
export async function overlap(env: Env, viewerId: string, of: { userId: string; profileId: string }, /** The most mutual connections named. */ faceMax = 5): Promise<Overlap> {
  const db = env.DB, ownerId = of.userId;
  if (!viewerId || !ownerId || viewerId === ownerId) return NO_OVERLAP;
  const both = `WITH mine AS (SELECT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END AS u FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status = 'accepted'),
      theirs AS (SELECT CASE WHEN requester_id = ?2 THEN addressee_id ELSE requester_id END AS u FROM connections WHERE (requester_id = ?2 OR addressee_id = ?2) AND status = 'accepted')`;
  const [link, open, hidden, known, works] = await Promise.all([
    db.prepare("SELECT 1 FROM connections WHERE status = 'accepted' AND ((requester_id = ?1 AND addressee_id = ?2) OR (requester_id = ?2 AND addressee_id = ?1))").bind(viewerId, ownerId).first(),
    mayOpen(env, ownerId, viewerId, 'connections'),
    hiddenOwners(env, viewerId),
    db.prepare(`${both} SELECT DISTINCT mine.u, p.handle, p.display_name, p.photo_key FROM mine JOIN theirs USING (u)
        LEFT JOIN profiles p ON p.owner_user_id = mine.u AND p.kind = 'musician' AND p.status = 'published'
        WHERE NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.blocker_id = ?1 AND k.blocked_id = mine.u) OR (k.blocker_id = mine.u AND k.blocked_id = ?1)) ORDER BY p.display_name`)
      .bind(viewerId, ownerId).all<{ u: string; handle: string | null; display_name: string; photo_key: string | null }>(),
    // A work counts for someone when they own it or hold a confirmed credit on it.
    db.prepare(`SELECT r.id, r.title, r.cover_key, r.release_date FROM releases r
      WHERE r.status = 'published'
        AND (r.owner_user_id = ?1 OR EXISTS (SELECT 1 FROM release_credits c WHERE c.release_id = r.id AND c.user_id = ?1 AND c.status = 'confirmed'))
        AND (r.owner_user_id = ?2 OR EXISTS (SELECT 1 FROM release_credits c WHERE c.release_id = r.id AND c.user_id = ?2 AND c.status = 'confirmed'))
      ORDER BY coalesce(r.release_date, '') DESC LIMIT 6`).bind(viewerId, ownerId).all<{ id: string; title: string; cover_key: string | null; release_date: string | null }>(),
  ]);
  const shown = !open || hidden.has(ownerId) ? [] : known.results.filter((k) => !hidden.has(k.u));
  return {
    connected: !!link,
    mutualCount: new Set(shown.map((k) => k.u)).size,
    mutuals: shown.filter((k): k is typeof k & { handle: string } => !!k.handle).slice(0, faceMax).map((f) => ({ handle: f.handle, name: f.display_name, photo: mediaUrl(f.photo_key) ?? null })),
    works: works.results.map((w) => ({ id: w.id, title: w.title, cover: mediaUrl(w.cover_key) ?? null, year: w.release_date?.slice(0, 4) ?? '' })),
  };
}
