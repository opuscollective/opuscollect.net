/**
 * Profile identity, server side: the member's page settings, their optional facts, and who may see each one.
 * Rules and defaults are in src/lib/profile-identity.ts. Table: profile_identity (migration 0053); before it is on a
 * database everything here falls back to the page settings in KV, and the new facts are simply not offered.
 *
 * The one way out is `identityFor(...)`: it returns only what this viewer may see. Rows, birth dates and `vis` never go
 * into a page, a JSON answer or a card. The owner's own editor reads `myIdentity`.
 */
import { PLACE_BY_ID } from '@/data/places';
import { tzForPlace } from '@/lib/place-tz';
import { ORDER_KEYS, SECTION_KEYS, VIS_KEYS, audienceOf, birthFor, cleanBirth, cleanFacts, cleanVis, dayIn, isAudience, isVisKey, maySee, yearIsImplied, EMPTY_FACTS,
  type Audience, type Birth, type BirthView, type Facts, type Viewer, type VisKey, type VisMap } from '@/lib/profile-identity';
import { cleanPage, getPageConfig, savePageConfig, type PageConfig } from './page-config';
import { getMyProfile, checkLinks, saveLinks, saveProfile, saveVisibility, type ProfileData, type SaveInput } from './profiles';
import { ensurePlace } from './places';
import { hasTable } from './schema';
import { isBlockedEitherWay } from './connections';
import { limit } from './ratelimit';
import { HttpError, now } from './util';
import type { SessionUser } from './session';

export const identityReady = (db: D1Database) => hasTable(db, 'profile_identity');

interface Row { birth_month: number | null; birth_day: number | null; birth_year: number | null; data: string; vis: string; page: string | null }
export interface Identity { ready: boolean; birth: Birth | null; facts: Facts; vis: VisMap; page: PageConfig; /** How closely they say where they are, also while it is kept to connections. SERVER ONLY. */ place: PlaceMode }
type PlaceMode = Exclude<ProfileData['locationVisibility'], 'hidden'>;

const parse = (s: string | null | undefined): unknown => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };

/** What is stored in the location column decides; the table only says whether connections still see it. */
function wholeVis(stored: VisMap, page: PageConfig, locationHidden: boolean): VisMap {
  const vis: VisMap = { ...stored };
  // A section switched off before this table existed.
  for (const k of SECTION_KEYS) if (page.hide.includes(k) && !vis[k]) vis[k] = 'me';
  if (locationHidden) vis.location = stored.location === 'connections' ? 'connections' : 'me'; else delete vis.location;
  return vis;
}

/** Everything about one profile. SERVER ONLY: cut it down with `identityFor` before it goes anywhere. */
export async function readIdentity(env: Env, p: Pick<ProfileData, 'id' | 'locationVisibility'>): Promise<Identity> {
  const ready = await identityReady(env.DB);
  const r = ready ? await env.DB.prepare('SELECT birth_month, birth_day, birth_year, data, vis, page FROM profile_identity WHERE profile_id = ?').bind(p.id).first<Row>() : null;
  const page = await pageOf(env, p.id, r), stored = cleanVis(parse(r?.vis));
  const kept = obj(parse(r?.data)).place;
  return {
    ready, page, place: p.locationVisibility !== 'hidden' ? p.locationVisibility : kept === 'region' || kept === 'metro' ? kept : 'city', facts: r ? cleanFacts(parse(r.data)) : EMPTY_FACTS, vis: wholeVis(stored, page, p.locationVisibility === 'hidden'),
    birth: r && r.birth_month && r.birth_day ? { month: r.birth_month, day: r.birth_day, year: r.birth_year } : null,
  };
}

/** The older copy. Its order was never drawn on a member's page, so it is not a choice they made: the page keeps the order it had. */
async function kvPage(env: Env, profileId: string): Promise<PageConfig> {
  return { ...(await getPageConfig(env.WAITLIST, profileId)), order: cleanPage({ order: [...ORDER_KEYS] }).order };
}

/** The settings kept in the row (its audiences say what is hidden, not the list inside it), else the older KV copy. */
async function pageOf(env: Env, profileId: string, r: { page: string | null; vis: string } | null): Promise<PageConfig> {
  if (!r?.page) return kvPage(env, profileId);
  const page = cleanPage(parse(r.page));
  return { ...page, hide: hidden(page.hide, cleanVis(parse(r.vis))) };
}

/** The member's page settings: the copy in the database leads, KV stands in until they first save here. */
export async function getMemberPage(env: Env, profileId: string): Promise<PageConfig> {
  if (await identityReady(env.DB)) {
    return pageOf(env, profileId, await env.DB.prepare('SELECT page, vis FROM profile_identity WHERE profile_id = ?').bind(profileId).first<{ page: string | null; vis: string }>());
  }
  return kvPage(env, profileId);
}

/** Settings, Profile visibility: the city switch there is Everyone or Only me, so an earlier "Connections" does not outlive it. */
/** Saves the basics (setup, the older screens). Who may see the city is kept in two places; both follow a change here. */
export async function saveMemberProfile(env: Env, user: SessionUser, body: SaveInput) {
  const p = body.locationVisibility === undefined ? null : await getMyProfile(env.DB, user.id);
  const was = p && (await identityReady(env.DB)) ? await readIdentity(env, p) : null;
  const r = await saveProfile(env, user, body);
  if (p && was && r.profile.locationVisibility !== p.locationVisibility) {
    const location = r.profile.locationVisibility === 'hidden' ? 'me' as const : 'all' as const;
    await writeChanges(env, p.id, { facts: { place: was.place }, vis: { location } }, { page: was.page, vis: { ...was.vis, location } });
  }
  return r;
}
export async function saveMemberVisibility(env: Env, user: SessionUser, body: Record<string, unknown>) {
  const p = await getMyProfile(env.DB, user.id), was = p && (await identityReady(env.DB)) ? await readIdentity(env, p) : null;
  const r = await saveVisibility(env.DB, user, body);
  if (p && was && r.locationVisibility !== p.locationVisibility) {
    const location = r.locationVisibility === 'hidden' ? 'me' as const : 'all' as const;
    await writeChanges(env, p.id, { facts: { place: was.place }, vis: { location } }, { page: was.page, vis: { ...was.vis, location } });
  }
  return r;
}

/** The older screens' save (/api/page, travel): only what is sent, and differs from now, is written. */
export async function saveMemberPage(env: Env, profileId: string, raw: unknown): Promise<PageConfig> {
  const cur = await getMemberPage(env, profileId), next = cleanPage({ ...cur, ...obj(raw) });
  if (!(await identityReady(env.DB))) return savePageConfig(env.WAITLIST, profileId, next);
  const page = Object.fromEntries((Object.keys(next) as (keyof PageConfig)[]).filter((k) => k !== 'hide' && JSON.stringify(next[k]) !== JSON.stringify(cur[k])).map((k) => [k, next[k]]));
  // Those screens only know shown and hidden: showing a section again opens it to everyone, hiding it keeps it to its owner.
  const vis: VisMap = {};
  for (const k of SECTION_KEYS) if (next.hide.includes(k) !== cur.hide.includes(k)) vis[k] = next.hide.includes(k) ? 'me' : 'all';
  await writeChanges(env, profileId, { page, vis }, { page: next, vis: wholeVis({}, next, false) });
  return getMemberPage(env, profileId);
}

/**
 * Writes changed keys only, merged inside the database, so two saves at once (two tabs, a page being left) never put
 * back a choice the other one just made. `whole` is what a member's first row starts from.
 */
async function writeChanges(env: Env, profileId: string, change: { page?: object; vis?: VisMap; facts?: object }, whole: { page: PageConfig; vis: VisMap }) {
  await env.DB.prepare(`INSERT INTO profile_identity (profile_id, data, vis, page, updated_at) VALUES (?1, ?2, ?3, ?4, ?7)
    ON CONFLICT(profile_id) DO UPDATE SET data = json_patch(data, ?2), vis = json_patch(vis, ?5), page = CASE WHEN page IS NULL THEN ?4 ELSE json_patch(page, ?6) END, updated_at = ?7`)
    .bind(profileId, JSON.stringify(change.facts ?? {}), JSON.stringify(whole.vis), JSON.stringify(whole.page), JSON.stringify(change.vis ?? {}), JSON.stringify(change.page ?? {}), now()).run();
  // KV keeps a copy for the places that read many members at once (World's "5 yrs"): never a start year its owner narrowed.
  const r = await env.DB.prepare('SELECT page, vis FROM profile_identity WHERE profile_id = ?').bind(profileId).first<{ page: string | null; vis: string }>();
  const page = await pageOf(env, profileId, r);
  await savePageConfig(env.WAITLIST, profileId, audienceOf(cleanVis(parse(r?.vis)), 'since') === 'all' ? page : { ...page, since: 0 });
}

/* ---------- what one viewer is given ---------- */

/** Who is looking at whose page. */
export async function viewerOf(db: D1Database, viewerId: string | null | undefined, ownerId: string): Promise<Viewer> {
  if (!viewerId) return 'public';
  if (viewerId === ownerId) return 'me';
  const r = await db.prepare("SELECT 1 AS ok FROM connections WHERE status = 'accepted' AND ((requester_id = ?1 AND addressee_id = ?2) OR (requester_id = ?2 AND addressee_id = ?1))").bind(viewerId, ownerId).first();
  if (await isBlockedEitherWay(db, viewerId, ownerId)) return 'blocked';
  return r ? 'connections' : 'all';
}

/** For the APIs beside the profile (posts, hours, Sounds): may this viewer see that part of this member's profile? */
export async function mayOpen(env: Env, ownerId: string, viewerId: string | null | undefined, k: VisKey): Promise<boolean> {
  const db = env.DB, viewer = await viewerOf(db, viewerId, ownerId);
  if (viewer === 'me') return true;
  if (viewer === 'blocked') return false;
  const p = await db.prepare("SELECT id, location_visibility FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(ownerId).first<{ id: string; location_visibility: ProfileData['locationVisibility'] }>();
  // The same reading as the page itself: a section they switched off before they had a row here stays off.
  return !!p && maySee((await readIdentity(env, { id: p.id, locationVisibility: p.location_visibility })).vis, k, viewer);
}

export interface IdentityView {
  /** Whether this viewer may see a fact or a part of the page. */
  can: (k: VisKey) => boolean;
  birth: BirthView;
  /** Only the facts they may see; the rest are empty. */
  facts: Facts;
}

export const zoneOf = (placeId: string | null) => { const pl = placeId ? PLACE_BY_ID.get(placeId) : undefined; return tzForPlace(pl) ?? 'UTC'; };

export function identityFor(i: Identity, p: Pick<ProfileData, 'placeId'>, viewer: Viewer, locale = 'en-US', at = now()): IdentityView {
  const can = (k: VisKey) => maySee(i.vis, k, viewer), f = i.facts;
  return {
    can,
    birth: birthFor(i.birth, i.vis, viewer, dayIn(zoneOf(p.placeId), at), locale),
    facts: {
      hometown: can('hometown') ? f.hometown : '', languages: can('languages') ? f.languages : [], tools: can('tools') ? f.tools : [], influences: can('influences') ? f.influences : [],
      rotation: can('rotation') ? f.rotation : [], lookingFor: can('lookingFor') ? f.lookingFor : [], workingOn: can('workingOn') ? f.workingOn : '', philosophy: can('philosophy') ? f.philosophy : '',
      sound: can('sound') ? f.sound : '', look: f.look,
    },
  };
}

/**
 * The audiences of every member who narrowed something, for lists of many people (World, search, Discover). Those
 * lists are drawn for everyone on Opus, so they hold only what is open to everyone. Empty before the migration.
 */
export async function narrowed(db: D1Database, onlyId?: string): Promise<Map<string, VisMap>> {
  const out = new Map<string, VisMap>();
  if (!(await identityReady(db))) return out;
  const { results } = await db.prepare(`SELECT profile_id, vis FROM profile_identity WHERE ${onlyId ? 'profile_id = ?1' : "vis <> '{}'"}`).bind(...(onlyId ? [onlyId] : [])).all<{ profile_id: string; vis: string }>();
  for (const r of results) out.set(r.profile_id, cleanVis(parse(r.vis)));
  return out;
}

/* ---------- the owner's editor ---------- */

export interface MyIdentity { ready: boolean; birth: Birth | null; facts: Facts; vis: Record<VisKey, Audience>; page: PageConfig; yearImplied: boolean }
export const mine = (i: Identity): MyIdentity => ({
  ready: i.ready, birth: i.birth, facts: i.facts, page: i.page, yearImplied: yearIsImplied(i.birth, i.vis),
  vis: Object.fromEntries(VIS_KEYS.map((k) => [k, audienceOf(i.vis, k)])) as Record<VisKey, Audience>,
});

const PAGE_KEYS = ['tagline', 'featured', 'links', 'order', 'since', 'bannerY', 'demoOrder', 'role', 'away'] as const;
const FACT_FIELDS = Object.keys(EMPTY_FACTS) as (keyof Facts)[];
const PROFILE_FIELDS = ['displayName', 'handle', 'primarySpecialty', 'specialties', 'genres', 'placeId', 'bio'] as const;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * One autosave: only what is sent changes, and the answer is what is now stored. A refused field (a taken username, a
 * date that is not a date) stops the whole save before anything is written, so the screen and the database agree.
 */
export async function patchIdentity(env: Env, user: SessionUser, input: Record<string, unknown>): Promise<{ profile: ProfileData; identity: MyIdentity }> {
  const db = env.DB, body = obj(input);
  await limit(db, `identity-save:${user.id}`, 400, 10 * 60_000);
  const p = await getMyProfile(db, user.id);
  if (!p) throw new HttpError(404, 'Set up your profile first.');
  if (!(await identityReady(db))) throw new HttpError(503, 'Saving isn’t available right now.');
  const cur = await readIdentity(env, p);

  // 1. Check everything first.
  let birth: Birth | null | undefined;
  if ('birth' in body) {
    const r = cleanBirth(body.birth, dayIn(zoneOf(typeof body.placeId === 'string' ? body.placeId : p.placeId), now()));
    if (!r.ok) throw new HttpError(400, r.error, r.field);
    birth = r.birth;
  }
  const visIn = obj(body.vis), vis: VisMap = { ...cur.vis };
  for (const [k, v] of Object.entries(visIn)) { if (!isVisKey(k) || !isAudience(v)) throw new HttpError(400, 'That setting isn’t one we know.'); vis[k] = v; }
  const factsIn = obj(body.facts), facts: Record<string, unknown> = {};
  if (typeof factsIn.hometown === 'string' && factsIn.hometown && !(await ensurePlace(env, factsIn.hometown))) throw new HttpError(400, 'Choose a city from the list.', 'hometown');
  const merged = cleanFacts({ ...cur.facts, ...factsIn, look: { ...cur.facts.look, ...obj(factsIn.look) } });
  for (const k of FACT_FIELDS) if (k in factsIn) facts[k] = merged[k];
  const pageIn = obj(body.page);
  if (pageIn.away && !(await ensurePlace(env, String(pageIn.away)))) throw new HttpError(400, 'Choose a city from the list.', 'away');

  // 2. The profile row (names, roles, city, bio, links), with its own checks; links are checked before any of it.
  const socials = body.socials && typeof body.socials === 'object' ? checkLinks(body.socials) : null;
  const prof: SaveInput = {};
  for (const k of PROFILE_FIELDS) if (k in body) prof[k] = body[k];
  if (Object.keys(prof).length) await saveProfile(env, user, { displayName: p.displayName, primarySpecialty: p.primarySpecialty, placeId: p.placeId, ...prof }, { counted: true });
  if (socials) await saveLinks(db, p.id, socials);
  // Someone who only ever gave their region keeps that, through switching it off and on again.
  if (visIn.location) { await saveVisibility(db, user, { locationVisibility: visIn.location === 'all' ? cur.place : 'hidden' }, { counted: true }); facts.place = cur.place; }

  // 3. This table: the changed keys only.
  const page = cleanPage({ ...cur.page, ...Object.fromEntries(PAGE_KEYS.filter((k) => k in pageIn).map((k) => [k, pageIn[k]])) });
  const pageChange = Object.fromEntries(PAGE_KEYS.filter((k) => k in pageIn).map((k) => [k, page[k]]));
  await writeChanges(env, p.id, { facts, vis: visIn as VisMap, page: pageChange }, { page, vis });
  if (birth !== undefined) await db.prepare('UPDATE profile_identity SET birth_month = ?, birth_day = ?, birth_year = ? WHERE profile_id = ?').bind(birth?.month ?? null, birth?.day ?? null, birth?.year ?? null, p.id).run();

  const profile = (await getMyProfile(db, user.id))!;
  return { profile, identity: mine(await readIdentity(env, profile)) };
}

/** The page settings' own list of hidden sections, in step with the audiences (anything not open to everyone). */
const hidden = (was: string[], vis: VisMap) => [...was.filter((k) => !(SECTION_KEYS as readonly string[]).includes(k)), ...SECTION_KEYS.filter((k) => audienceOf(vis, k) !== 'all')];

/** The look goes back to how a new page looks. Photos, words, order of work and every setting of who sees what stay. */
export async function resetLook(env: Env, user: SessionUser) {
  const r = await patchIdentity(env, user, { facts: { look: { light: 'auto', x: 50, zoom: 1, dim: 0, blur: 0 } }, page: { order: [...ORDER_KEYS], bannerY: 50 } });
  return r;
}
