/**
 * People, read from real rows only (Bogo 2026-11-29):
 * - `recentMembers`: who just joined and where from, for the visitor's first impression on the homepage.
 * - `suggestions`: members a signed-in member could connect with, by signals already in the data.
 * Both start from `publicMusicians`, so only confirmed, published members who are shown in World appear, with the
 * place each of them chose to show (city level at most). Nothing is stored, nothing is paid for, nothing is invented:
 * too few people means a shorter list, never padding.
 */
import { publicMusicians, revokedOwners } from './directory';
import { mutualCounts } from './overlap';
import { SPECIALTIES } from '@/data/specialties';
import type { MusicianListing } from '@/types/directory';

const DAY = 86_400_000;
export interface PersonCard { id: string; line: string; href: string; name: string; photo: string | null; specialty: string; city: string; at?: number; why?: string; wave?: 'sent' | 'connected'; verified: boolean }

const card = (m: MusicianListing): PersonCard => ({
  id: m.id, line: m.genres.slice(0, 2).join(' · '), href: m.href ?? '/' + m.slug, name: m.name, photo: m.photo ?? m.art ?? null, specialty: SPECIALTIES[m.primarySpecialty]?.label ?? '', city: m.metro?.name ?? m.location.city ?? '', verified: m.verification === 'verified',
});
async function owners(db: D1Database) {
  const { results } = await db.prepare("SELECT id, owner_user_id, created_at FROM profiles WHERE kind = 'musician' AND status = 'published'").all<{ id: string; owner_user_id: string; created_at: number }>();
  return new Map(results.map((r) => [r.id, r]));
}

/** The newest members, newest first, from the last 90 days. */
export async function recentMembers(env: Env, max = 6, t = Date.now()): Promise<PersonCard[]> {
  const [people, own] = await Promise.all([revokedOwners(env).then((h) => publicMusicians(env.DB, undefined, h)), owners(env.DB)]);
  return people.map((m) => ({ ...card(m), at: own.get(m.id)?.created_at ?? 0 }))
    .filter((p) => p.at > t - 90 * DAY).sort((a, b) => b.at - a.at).slice(0, max);
}

/**
 * Who to meet. Points: same city 3, each mutual connection 2 (up to 3), each shared genre 1 (up to 2), a different
 * specialty from yours 1 (people look for what they are not). Anyone already connected, asked, or blocked is left out.
 * A candidate needs at least one real reason; ties go to the newest profile.
 */
/** Members who joined in the last 30 days in the signed-in member's own city, newest first. Not the member themselves. */
export async function newInCity(env: Env, userId: string, max = 4, t = Date.now()): Promise<{ city: string; people: PersonCard[] }> {
  const [people, own] = await Promise.all([revokedOwners(env).then((h) => publicMusicians(env.DB, undefined, h)), owners(env.DB)]);
  const me = people.find((m) => own.get(m.id)?.owner_user_id === userId);
  const city = me?.metro?.name ?? me?.location.city ?? '';
  if (!city) return { city: '', people: [] };
  // Where the member stands with each of them, so a wave is offered once: asked either way = sent, accepted = connected.
  const [conns, blocks] = await Promise.all([
    env.DB.prepare("SELECT requester_id AS a, addressee_id AS b, status FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status IN ('pending', 'accepted')").bind(userId).all<{ a: string; b: string; status: string }>(),
    env.DB.prepare('SELECT blocker_id AS a, blocked_id AS b FROM blocks WHERE blocker_id = ?1 OR blocked_id = ?1').bind(userId).all<{ a: string; b: string }>(),
  ]);
  const state = new Map(conns.results.map((c) => [c.a === userId ? c.b : c.a, c.status === 'accepted' ? 'connected' as const : 'sent' as const]));
  const blocked = new Set(blocks.results.map((b) => (b.a === userId ? b.b : b.a)));
  const userOf = (id: string) => own.get(id)?.owner_user_id ?? '';
  return { city, people: people.filter((m) => m.id !== me!.id && card(m).city === city && !blocked.has(userOf(m.id)))
    .map((m) => ({ ...card(m), at: own.get(m.id)?.created_at ?? 0, wave: state.get(userOf(m.id)) }))
    .filter((p) => p.at > t - 30 * DAY).sort((a, b) => b.at - a.at).slice(0, max) };
}

export async function suggestions(env: Env, userId: string, max = 4): Promise<PersonCard[]> {
  const db = env.DB;
  const [revoked, people, own, conns, blocks] = await Promise.all([
    revokedOwners(env), revokedOwners(env).then((h) => publicMusicians(db, undefined, h)), owners(db),
    db.prepare("SELECT requester_id AS a, addressee_id AS b, status FROM connections WHERE status IN ('pending', 'accepted') LIMIT 20000").all<{ a: string; b: string; status: string }>(),
    db.prepare('SELECT blocker_id AS a, blocked_id AS b FROM blocks WHERE blocker_id = ?1 OR blocked_id = ?1').bind(userId).all<{ a: string; b: string }>(),
  ]);
  const userOf = (m: MusicianListing) => own.get(m.id)?.owner_user_id ?? '';
  const me = people.find((m) => userOf(m) === userId);
  const skip = new Set<string>([userId]);
  const friends = new Map<string, Set<string>>();
  for (const c of conns.results) {
    if (c.a === userId) skip.add(c.b); else if (c.b === userId) skip.add(c.a);
    if (c.status !== 'accepted') continue;
    (friends.get(c.a) ?? friends.set(c.a, new Set()).get(c.a)!).add(c.b);
    (friends.get(c.b) ?? friends.set(c.b, new Set()).get(c.b)!).add(c.a);
  }
  const hidden = new Set(revoked);
  for (const b of blocks.results) { skip.add(b.a); skip.add(b.b); hidden.add(b.a === userId ? b.b : b.a); }
  const mine = friends.get(userId) ?? new Set<string>();
  const myCity = me?.metro?.name ?? me?.location.city ?? '', myGenres = new Set(me?.genres ?? []);
  const candidates = people.filter((m) => !skip.has(userOf(m)) && userOf(m));
  const mutuals = await mutualCounts(env, candidates.map((m) => ({ userId: userOf(m), profileId: m.id })), { friends, mine, hidden });
  return candidates.map((m) => {
    const c = card(m);
    const mutual = mutuals.get(userOf(m)) ?? 0;
    const shared = m.genres.filter((g) => myGenres.has(g));
    const sameCity = !!myCity && c.city === myCity;
    const reasons = sameCity || mutual || shared.length;
    const score = (sameCity ? 3 : 0) + Math.min(mutual, 3) * 2 + Math.min(shared.length, 2) + (me && m.primarySpecialty !== me.primarySpecialty ? 1 : 0);
    const why = mutual ? `${mutual} mutual` : shared.length ? shared[0]! : sameCity ? myCity : '';
    return { c: { ...c, why }, score, reasons, at: own.get(m.id)?.created_at ?? 0 };
  }).filter((x) => x.reasons).sort((a, b) => b.score - a.score || b.at - a.at).slice(0, max).map((x) => x.c);
}
