/**
 * The people behind the numbers on a profile: connections, followers, and the ones you both know. Read from accepted
 * connections and follows only, and always for one signed-in viewer: a list its owner keeps to themselves or to their
 * connections is refused here, whatever the page drew. Revoked members and anyone blocked either way are left out.
 */
import { SPECIALTIES } from '@/data/specialties';
import { shortWhere } from '@/lib/place-short';
import { hiddenOwners } from './directory';
import { socialReady } from './feed';
import { identityFor, narrowed, readIdentity, viewerOf } from './identity';
import { audienceOf } from '@/lib/profile-identity';
import { isBlockedEitherWay } from './connections';
import { getPublicProfile, mediaUrl } from './profiles';
import { HttpError } from './util';
import type { SessionUser } from './session';
import type { LocationVisibility } from '@/types/directory';

const labelOf = (k: string): string => (SPECIALTIES as Record<string, { label: string } | undefined>)[k]?.label ?? '';

export const PEOPLE_LISTS = ['connections', 'followers', 'following', 'mutuals'] as const;
export type PeopleList = (typeof PEOPLE_LISTS)[number];
export interface ListedPerson { handle: string; name: string; photo: string | null; verified: boolean; line: string; mutual: boolean; me: boolean }

const PAGE = 40;
/** The accepted connections of ?1, once each. */
const CONNS = "SELECT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END AS u, MAX(coalesce(responded_at, created_at)) AS at FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status = 'accepted' GROUP BY 1";
const FOLLOWERS = 'SELECT follower_id AS u, created_at AS at FROM follows WHERE followee_id = ?1';
const FOLLOWING = 'SELECT followee_id AS u, created_at AS at FROM follows WHERE follower_id = ?1';
/** Someone who can be shown at all: a published profile. The counts use the same rule as the lists. */
const LIVE = "JOIN profiles p ON p.owner_user_id = t.u AND p.kind = 'musician' AND p.status = 'published'";

/** The numbers in the header. The same people the lists would show to somebody nobody has blocked. */
export async function peopleCounts(db: D1Database, ownerId: string): Promise<{ connections: number; followers: number; following: number }> {
  const count = (from: string) => `(SELECT COUNT(*) FROM (${from}) t ${LIVE})`;
  const social = await socialReady(db);
  const r = await db.prepare(`SELECT ${count(CONNS)} AS c${social ? `, ${count(FOLLOWERS)} AS f, ${count(FOLLOWING)} AS g` : ''}`).bind(ownerId).first<{ c: number; f?: number; g?: number }>();
  return { connections: r?.c ?? 0, followers: r?.f ?? 0, following: r?.g ?? 0 };
}

export async function listPeople(env: Env, viewer: SessionUser, handle: string, list: PeopleList, cursor: unknown, words: unknown = ''): Promise<{ people: ListedPerson[]; next: string | null }> {
  const db = env.DB;
  const found = await getPublicProfile(db, handle, viewer.id);
  if (!found) throw new HttpError(404, 'Not found.');
  const { profile: p, ownerId, isOwner } = found;
  if (!isOwner && ((await hiddenOwners(env, viewer.id)).has(ownerId) || (await isBlockedEitherWay(db, viewer.id, ownerId)))) throw new HttpError(404, 'Not found.');
  const { can } = identityFor(await readIdentity(env, p), p, await viewerOf(db, viewer.id, ownerId));
  // Mutual connections follow the same choice as the list they are part of (Bogo 2026-12-25). Followers and
  // Following are one choice of the member's too, open unless they narrow it (Bogo 2026-12-26; private before that).
  const follows = list === 'followers' || list === 'following';
  if (!can(follows ? 'followers' : 'connections') || (follows && !(await socialReady(db)))) throw new HttpError(403, 'This list is private.');
  // Someone who keeps their own followers and following to themselves (or to their connections) isn't named in other people's lists either.
  const kept = follows && !isOwner ? await narrowed(db) : null;
  const unnamed = (r: { p: string; u: string; mutual: number }) => { const a = r.u === viewer.id || !kept ? 'all' : audienceOf(kept.get(r.p) ?? {}, 'followers'); return a === 'me' || (a === 'connections' && !r.mutual); };
  const from = Math.max(0, Math.min(5000, Math.floor(Number(cursor)) || 0));
  const hide = await hiddenOwners(env, viewer.id);
  // Every typed word somewhere in the name or the @name; what the list may hold is decided above and never by the search.
  const find = String(words ?? '').trim().slice(0, 60).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4).map((w) => '%' + w.replace(/^@/, '').replace(/[\\%_]/g, '\\$&') + '%');
  const mutual = "EXISTS (SELECT 1 FROM connections m WHERE m.status = 'accepted' AND ((m.requester_id = ?2 AND m.addressee_id = t.u) OR (m.requester_id = t.u AND m.addressee_id = ?2)))";
  const { results } = await db.prepare(`SELECT t.u, p.id AS p, p.handle, p.display_name, p.photo_key, p.verification, p.distinction, p.primary_specialty, p.place_id, p.location_visibility, (?1 <> ?2 AND ${mutual}) AS mutual
      FROM (${list === 'followers' ? FOLLOWERS : list === 'following' ? FOLLOWING : CONNS}) t ${LIVE} WHERE ${list === 'mutuals' ? `?1 <> ?2 AND ${mutual}` : '1'}${find.map((_, i) => ` AND (lower(p.display_name) LIKE ?${i + 4} ESCAPE '\\' OR p.handle LIKE ?${i + 4} ESCAPE '\\')`).join('')}
      ORDER BY mutual DESC, t.at DESC, t.u LIMIT ${PAGE + 1} OFFSET ?3`).bind(ownerId, viewer.id, from, ...find)
    .all<{ u: string; p: string; handle: string; display_name: string; photo_key: string | null; verification: string; distinction: string | null; primary_specialty: string | null; place_id: string | null; location_visibility: LocationVisibility | null; mutual: number }>();
  return {
    people: results.slice(0, PAGE).filter((r) => !hide.has(r.u) && !unnamed(r)).map((r) => ({
      handle: r.handle, name: r.display_name, photo: mediaUrl(r.photo_key) ?? null, verified: r.verification === 'verified' || r.distinction === 'founder', me: r.u === viewer.id, mutual: !!r.mutual,
      line: [r.primary_specialty ? labelOf(r.primary_specialty) : '', shortWhere(r.place_id, r.location_visibility ?? 'city').label].filter(Boolean).join(' · '),
    })),
    next: results.length > PAGE ? String(from + PAGE) : null,
  };
}
