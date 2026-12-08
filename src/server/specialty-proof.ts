import type { Backing } from '@/lib/specialty-proof';

/** What a member has on Opus to back their specialties: the roles they hold on published works, and their portfolio photos. */
export async function backing(db: D1Database, ownerUserId: string, profileId: string): Promise<Backing> {
  const [roles, photos] = await Promise.all([
    db.prepare("SELECT DISTINCT c.role FROM release_credits c JOIN releases r ON r.id = c.release_id WHERE c.user_id = ? AND c.status <> 'declined' AND r.status = 'published'").bind(ownerUserId).all<{ role: string }>().catch(() => ({ results: [] as { role: string }[] })),
    db.prepare('SELECT COUNT(*) AS n FROM profile_gallery WHERE profile_id = ?').bind(profileId).first<{ n: number }>().catch(() => null),
  ]);
  return { roles: roles.results.map((r) => r.role), photos: photos?.n ?? 0 };
}
