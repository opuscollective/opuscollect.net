/**
 * Musician profiles: read, validate, save, publish, photos.
 * All validation happens here on the server. Public reads never expose private fields.
 */
import { joinCollective } from './collective';
import { cleanHighlights } from '@/lib/highlights';
import { ensurePlace } from './places';
import { arrive } from './population';
import type { Arrival } from '@/lib/population';
import { hasInWorld } from './schema';
import { SOCIALS, SOCIAL_KEYS, expandHandle, type SocialKey } from '@/data/socials';
import { RESERVED, checkUsername } from '@/server/usernames';
import { SPECIALTY_KEYS, type Specialty } from '@/data/specialties';
import { GENRES } from '@/data/genres';
import { HttpError, audit, now, randomId, readCapped, str } from './util';
import { limit } from './ratelimit';
import { ImageFileError, stripJpeg, stripWebp } from '@/lib/image-strip';
import type { SessionUser } from './session';
import type { LocationVisibility } from '@/types/directory';

/** Profile links: the list lives in src/data/socials.ts (labels, hosts, icons). */
export const LINK_KEYS = SOCIAL_KEYS;
export type LinkKey = SocialKey;
const LINK_HOSTS = Object.fromEntries(SOCIALS.map((x) => [x.key, x.hosts])) as Record<LinkKey, string[] | null>;

export interface Credit { title: string; role: string; artist: string; year: string; url: string }
/** A highlight: a link the member pasted, kept as pasted. `caption` and `pinned` are optional (2026-12-16); rules in src/lib/highlights.ts. */
export interface PortfolioItem { title: string; url: string; caption?: string; pinned?: boolean }

export interface ProfileData {
  id: string;
  handle: string;
  displayName: string;
  primarySpecialty: Specialty | null;
  specialties: Specialty[]; // additional
  genres: string[];
  placeId: string | null;
  bio: string;
  openToCollab: boolean;
  showOnMap: boolean;
  /** Listed in World (directory, map, counts). Off keeps the page and link public but out of World. Always true before migration 0017. */
  inWorld: boolean;
  locationVisibility: LocationVisibility;
  photoKey: string | null;
  coverKey: string | null;
  links: Partial<Record<LinkKey, string>>;
  credits: Credit[];
  achievements: string[];
  collaborations: string[];
  portfolio: PortfolioItem[];
  status: 'draft' | 'published' | 'hidden';
  verification: 'none' | 'verified' | 'revoked';
  /** A standing granted on the account by hand (migration 0016), never earned or bought. Only 'founder' exists. */
  distinction: 'founder' | null;
  updatedAt: number;
}

interface Row {
  id: string; handle: string; display_name: string; primary_specialty: string | null; bio: string; place_id: string | null;
  photo_key: string | null; cover_key: string | null; open_to_collab: number; show_on_map: number; in_world?: number; location_visibility: LocationVisibility | null; links: string; credits: string; achievements: string;
  collaborations: string; portfolio: string; status: ProfileData['status']; verification: ProfileData['verification']; updated_at: number;
  owner_user_id: string;
  /** Absent until migration 0016 is applied. */
  distinction?: string | null;
}

const parse = <T>(s: string, fallback: T): T => { try { return JSON.parse(s) as T; } catch { return fallback; } };

async function hydrate(db: D1Database, r: Row): Promise<ProfileData> {
  const [sp, gn] = await db.batch([
    db.prepare('SELECT specialty, is_primary FROM profile_specialties WHERE profile_id = ?').bind(r.id),
    db.prepare('SELECT genre FROM profile_genres WHERE profile_id = ?').bind(r.id),
  ]);
  const specs = (sp!.results as { specialty: Specialty; is_primary: number }[]);
  return {
    id: r.id, handle: r.handle, displayName: r.display_name,
    primarySpecialty: (r.primary_specialty as Specialty) ?? null,
    specialties: specs.filter((s) => !s.is_primary).map((s) => s.specialty),
    genres: (gn!.results as { genre: string }[]).map((g) => g.genre),
    placeId: r.place_id, bio: r.bio, openToCollab: !!r.open_to_collab, showOnMap: r.show_on_map !== 0, inWorld: r.in_world !== 0, locationVisibility: r.location_visibility ?? 'city', photoKey: r.photo_key, coverKey: r.cover_key,
    links: parse(r.links, {}), credits: parse(r.credits, []), achievements: parse(r.achievements, []),
    collaborations: parse(r.collaborations, []), portfolio: parse(r.portfolio, []),
    status: r.status,
    // The founder is verified regardless of the verification column.
    verification: r.distinction === 'founder' ? 'verified' : r.verification,
    distinction: r.distinction === 'founder' ? 'founder' : null, updatedAt: r.updated_at,
  };
}

export async function getMyProfile(db: D1Database, userId: string) {
  const r = await db.prepare("SELECT * FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(userId).first<Row>();
  return r ? hydrate(db, r) : null;
}

/** Public profile by handle. Drafts and hidden profiles are visible only to their owner. */
export async function getPublicProfile(db: D1Database, handle: string, viewerId: string | null) {
  const r = await db.prepare("SELECT * FROM profiles WHERE handle = ? AND kind = 'musician'").bind(handle).first<Row>();
  if (!r) return null;
  const isOwner = viewerId === r.owner_user_id;
  if (r.status !== 'published' && !isOwner) return null;
  return { profile: await hydrate(db, r), isOwner, ownerId: r.owner_user_id };
}

// ---------- validation ----------
export const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 30);
export { RESERVED };

export function cleanUrl(v: unknown, hosts: string[] | null): string {
  const s = str(v, 500);
  if (!s) return '';
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { throw new HttpError(400, `“${s.slice(0, 60)}” isn’t a valid link.`); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new HttpError(400, 'Links must start with https://');
  u.protocol = 'https:';
  if (hosts && !hosts.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))) {
    throw new HttpError(400, `That link should be on ${hosts[0]}.`);
  }
  return u.toString();
}

export const VISIBILITY: readonly LocationVisibility[] = ['city', 'metro', 'region', 'hidden'];
export const toVisibility = (v: unknown, fallback: LocationVisibility = 'city'): LocationVisibility =>
  typeof v === 'string' && (VISIBILITY as readonly string[]).includes(v) ? (v as LocationVisibility) : fallback;

const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);

export interface SaveInput {
  handle?: unknown; displayName?: unknown; primarySpecialty?: unknown; specialties?: unknown; genres?: unknown;
  placeId?: unknown; bio?: unknown; openToCollab?: unknown; showOnMap?: unknown; inWorld?: unknown; locationVisibility?: unknown; links?: unknown; credits?: unknown; achievements?: unknown;
  collaborations?: unknown; portfolio?: unknown; publish?: unknown;
}

/** What's still missing before a profile can be published. Email, name and specialty. A city is optional (Bogo 2027-01-01): without one a member is on Opus but not on the map. A photo, genres, bio and the rest too. */
export function missingForPublish(p: ProfileData, emailVerified: boolean): string[] {
  const m: string[] = [];
  if (!emailVerified) m.push('Confirm your email address');
  if (!p.displayName) m.push('Name');
  if (!p.primarySpecialty) m.push('Main role');
  return m;
}

function cleanLinks(input: unknown): Partial<Record<LinkKey, string>> {
  const linksIn = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const links: Partial<Record<LinkKey, string>> = {};
  for (const k of LINK_KEYS) { const u = cleanUrl(expandHandle(k, linksIn[k]), LINK_HOSTS[k]); if (u) links[k] = u; }
  return links;
}

/** Saves only the member's social links (Customize page). A bare @handle is expanded, unknown hosts are dropped. */
/** The links, cleaned; a refused one says so before anything else is written. */
export const checkLinks = (input: unknown) => { try { return cleanLinks(input); } catch (e) { throw e instanceof HttpError ? new HttpError(e.status, e.message, 'socials') : e; } };
export async function saveLinks(db: D1Database, profileId: string, input: unknown) {
  const links = cleanLinks(input);
  await db.prepare('UPDATE profiles SET links = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(links), now(), profileId).run();
  return links;
}

const cleanCredits = (v: unknown): Credit[] => list(v, 30).map((c) => {
  const o = (c ?? {}) as Record<string, unknown>;
  return { title: str(o.title, 120), role: str(o.role, 80), artist: str(o.artist, 120), year: str(o.year, 4).replace(/\D/g, ''), url: cleanUrl(o.url, null) };
}).filter((c) => c.title);
const cleanCollaborations = (v: unknown) => list(v, 20).map((a) => str(a, 120)).filter(Boolean);

/** Works > Highlights and credits: the typed credits, videos and links, and past collaborations. Only what is sent changes. */
export async function saveExtras(db: D1Database, user: SessionUser, body: { credits?: unknown; portfolio?: unknown; collaborations?: unknown }) {
  await limit(db, `profile-save:${user.id}`, 60, 10 * 60_000);
  const p = await getMyProfile(db, user.id);
  if (!p) throw new HttpError(404, 'Set up your profile first.');
  const credits = body.credits === undefined ? p.credits : cleanCredits(body.credits);
  const portfolio = body.portfolio === undefined ? p.portfolio : cleanHighlights(body.portfolio);
  const collaborations = body.collaborations === undefined ? p.collaborations : cleanCollaborations(body.collaborations);
  await db.prepare('UPDATE profiles SET credits = ?, portfolio = ?, collaborations = ?, updated_at = ? WHERE id = ?')
    .bind(JSON.stringify(credits), JSON.stringify(portfolio), JSON.stringify(collaborations), now(), p.id).run();
  return { credits, portfolio, collaborations };
}

/** A page Opus hid after a report is not the owner's to bring back: it can be neither published nor turned into a draft. */
const HIDDEN_PAGE = 'Opus has hidden this page after a report, so it can’t be published. Write to us from Help.';

/** Settings > Profile visibility: city shown or not, on the map, in World. Publishing goes through publishProfile / unpublish. */
export async function saveVisibility(db: D1Database, user: SessionUser, body: { locationVisibility?: unknown; showOnMap?: unknown; inWorld?: unknown; unpublish?: unknown }, opts: { counted?: boolean } = {}) {
  if (!opts.counted) await limit(db, `profile-save:${user.id}`, 60, 10 * 60_000);
  const p = await getMyProfile(db, user.id);
  if (!p) throw new HttpError(404, 'Set up your profile first.');
  const vis = toVisibility(body.locationVisibility, p.locationVisibility);
  const map = typeof body.showOnMap === 'boolean' ? body.showOnMap : p.showOnMap;
  const status = body.unpublish === true && p.status === 'published' ? 'draft' : p.status; // a page Opus hid stays hidden
  await db.prepare('UPDATE profiles SET location_visibility = ?, show_on_map = ?, updated_at = ? WHERE id = ?').bind(vis, map ? 1 : 0, now(), p.id).run();
  // Only a published page becomes a draft, decided as it is written: a page hidden a moment ago stays hidden.
  if (status !== p.status) await db.prepare("UPDATE profiles SET status = 'draft' WHERE id = ? AND status = 'published'").bind(p.id).run();
  if (typeof body.inWorld === 'boolean' && (await hasInWorld(db))) await db.prepare('UPDATE profiles SET in_world = ? WHERE id = ?').bind(body.inWorld ? 1 : 0, p.id).run();
  if (status !== p.status) await audit(db, user.id, 'profile.unpublished', { id: p.id });
  return { locationVisibility: vis, showOnMap: map, inWorld: typeof body.inWorld === 'boolean' ? body.inWorld : p.inWorld, status };
}

/** `counted`: the caller has its own rate limit (autosave, src/server/identity.ts). */
export async function saveProfile(env: Env, user: SessionUser, body: SaveInput, opts: { counted?: boolean } = {}) {
  const db = env.DB;
  if (!opts.counted) await limit(db, `profile-save:${user.id}`, 60, 10 * 60_000);
  const existing = await getMyProfile(db, user.id);

  const displayName = str(body.displayName, 80);
  if (!displayName) throw new HttpError(400, 'Add your name.', 'displayName');

  const primary = typeof body.primarySpecialty === 'string' && (SPECIALTY_KEYS as readonly string[]).includes(body.primarySpecialty) ? (body.primarySpecialty as Specialty) : null;
  if (!primary) throw new HttpError(400, 'Choose your primary specialty.', 'primarySpecialty');
  // Anything a save leaves out keeps what is stored (Edit profile no longer sends credits, highlights or privacy; those
  // have their own places), so moving a field to another screen never erases it.
  const keep = <T,>(k: keyof SaveInput, cur: T | undefined, fresh: () => T): T => (body[k] === undefined && existing && cur !== undefined ? cur : fresh());
  const additional = keep('specialties', existing?.specialties.filter((s) => s !== body.primarySpecialty), () => [...new Set(list(body.specialties, 12).filter((s): s is Specialty => typeof s === 'string' && (SPECIALTY_KEYS as readonly string[]).includes(s) && s !== primary))].slice(0, 6));

  const genres = keep('genres', existing?.genres, () => [...new Set(list(body.genres, 20).filter((g): g is string => typeof g === 'string' && (GENRES as readonly string[]).includes(g)))].slice(0, 5));

  // Left out, it stays as it is; sent empty, it is taken off.
  const placeId = body.placeId === undefined && existing ? existing.placeId : str(body.placeId, 80) || null;
  if (placeId && !(await ensurePlace(env, placeId))) throw new HttpError(400, 'Choose a city from the list.', 'placeId');

  const bio = keep('bio', existing?.bio, () => str(body.bio, 1200));

  // Social links are edited in Customize page (one place). A save that doesn't send them keeps what is there.
  const links = body.links === undefined && existing ? existing.links : cleanLinks(body.links);

  const credits: Credit[] = keep('credits', existing?.credits, () => cleanCredits(body.credits));
  const achievements = keep('achievements', existing?.achievements, () => list(body.achievements, 12).map((a) => str(a, 200)).filter(Boolean));
  const collaborations = keep('collaborations', existing?.collaborations, () => cleanCollaborations(body.collaborations));
  const portfolio: PortfolioItem[] = keep('portfolio', existing?.portfolio, () => cleanHighlights(body.portfolio));

  // Handle: user-chosen or derived from the name; must be unique.
  // A derived address (setup has no address field) never fails: a short, reserved or taken one gets a short tail.
  // Only an address the member typed is refused, next to that field.
  const typed = slugify(str(body.handle, 40));
  const tail = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');
  let handle = typed || existing?.handle || slugify(displayName) || 'member';
  if (typed && typed !== existing?.handle) {
    // The same rules as the availability check: shape, reserved names, taken, and addresses someone used before.
    const a = await checkUsername(db, typed, existing?.id ?? null);
    if (!a.ok) throw new HttpError(a.reason.includes('taken') ? 409 : 400, a.reason, 'handle');
  }
  if (!typed && !existing?.handle && (handle.length < 3 || RESERVED.has(handle))) handle = `${handle.slice(0, 24)}-${tail()}`;
  const taken = await db.prepare('SELECT owner_user_id FROM profiles WHERE handle = ?').bind(handle).first<{ owner_user_id: string }>();
  if (taken && taken.owner_user_id !== user.id) {
    if (typed) throw new HttpError(409, 'That profile address is taken. Try another.', 'handle');
    handle = `${handle.slice(0, 24)}-${tail()}`;
  }

  // A published profile must stay complete; check before writing anything.
  const willPublish = body.publish === true || (body.publish !== false && existing?.status === 'published');
  if (willPublish) {
    const missing = missingForPublish({
      ...(existing ?? ({} as ProfileData)), displayName, primarySpecialty: primary, placeId, genres, bio, photoKey: existing?.photoKey ?? null,
    } as ProfileData, user.emailVerified);
    if (missing.length) {
      if (body.publish === true && existing?.status !== 'published') {
        // First publish: save the draft anyway, then explain what's missing (handled below).
      } else throw new HttpError(400, `Published profiles need: ${missing.join(', ')}.`);
    }
  }

  const t = now();
  const id = existing?.id ?? randomId();
  const openToCollab = 1; // Everyone on Opus is open to connect. The column is kept but no longer used.
  const showOnMap = body.showOnMap === undefined && existing ? (existing.showOnMap ? 1 : 0) : body.showOnMap === false ? 0 : 1;
  const vis = toVisibility(body.locationVisibility, existing?.locationVisibility);
  const build = (handle: string) => {
  const stmts: D1PreparedStatement[] = [];
  if (existing) {
    stmts.push(db.prepare(`UPDATE profiles SET handle=?, display_name=?, primary_specialty=?, bio=?, place_id=?, open_to_collab=?, show_on_map=?, location_visibility=?, links=?, credits=?,
      achievements=?, collaborations=?, portfolio=?, updated_at=? WHERE id=?`)
      .bind(handle, displayName, primary, bio, placeId, openToCollab, showOnMap, vis, JSON.stringify(links), JSON.stringify(credits),
        JSON.stringify(achievements), JSON.stringify(collaborations), JSON.stringify(portfolio), t, id));
  } else {
    stmts.push(db.prepare(`INSERT INTO profiles (id, kind, owner_user_id, handle, display_name, primary_specialty, bio, place_id, open_to_collab, show_on_map, location_visibility, links, credits,
      achievements, collaborations, portfolio, status, created_at, updated_at) VALUES (?, 'musician', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`)
      .bind(id, user.id, handle, displayName, primary, bio, placeId, openToCollab, showOnMap, vis, JSON.stringify(links), JSON.stringify(credits),
        JSON.stringify(achievements), JSON.stringify(collaborations), JSON.stringify(portfolio), t, t));
  }
  stmts.push(db.prepare('DELETE FROM profile_specialties WHERE profile_id = ?').bind(id));
  stmts.push(db.prepare('INSERT INTO profile_specialties (profile_id, specialty, is_primary) VALUES (?, ?, 1)').bind(id, primary));
  for (const s of additional) stmts.push(db.prepare('INSERT INTO profile_specialties (profile_id, specialty, is_primary) VALUES (?, ?, 0)').bind(id, s));
  stmts.push(db.prepare('DELETE FROM profile_genres WHERE profile_id = ?').bind(id));
  for (const g of genres) stmts.push(db.prepare('INSERT INTO profile_genres (profile_id, genre) VALUES (?, ?)').bind(id, g));
  return stmts;
  };
  // Two people can arrive at the same derived address in the same moment: the database's unique index decides, and
  // the one who lost gets a short tail instead of an error. An address the member typed is refused next to the field.
  for (let attempt = 0; ; attempt++) {
    try { await db.batch(build(handle)); break; }
    catch (e) {
      if (!/UNIQUE/i.test(String((e as Error)?.message ?? e)) || !/handle/i.test(String((e as Error)?.message ?? e)) || attempt >= 2) throw e;
      if (typed) throw new HttpError(409, 'That profile address is taken. Try another.', 'handle');
      handle = `${handle.slice(0, 24)}-${tail()}`;
    }
  }
  if (typeof body.inWorld === 'boolean' && (await hasInWorld(db))) await db.prepare('UPDATE profiles SET in_world = ? WHERE id = ?').bind(body.inWorld ? 1 : 0, id).run();

  const saved = (await getMyProfile(db, user.id))!;
  let status = saved.status;
  if (body.publish === true) {
    const missing = missingForPublish(saved, user.emailVerified);
    if (missing.length) throw new HttpError(400, `Saved. To publish, add: ${missing.join(', ')}.`);
    if (saved.status === 'hidden') throw new HttpError(403, HIDDEN_PAGE);
    status = 'published';
  } else if (body.publish === false && saved.status === 'published') status = 'draft';
  let joined: Arrival | null = null;
  if (status === 'published' && saved.status !== 'published') { joined = await goLive(env, user.id, id); saved.status = status; }
  else if (status !== saved.status) {
    await db.prepare('UPDATE profiles SET status = ?, updated_at = ? WHERE id = ? AND status = ?').bind(status, now(), id, 'published').run();
    saved.status = status;
    await audit(db, user.id, 'profile.unpublished', { id });
  }
  return { profile: saved, missing: missingForPublish(saved, user.emailVerified), joined };
}

/**
 * The moment a page goes public, for every way of publishing. Two presses at once publish once: only the request that
 * really changed the row is told that Opus grew (src/server/population.ts), and only the first time for each member.
 */
const HIDDEN_PAGE = 'Opus has hidden this page after a report, so it can’t be published. Write to us from Help.';
async function goLive(env: Env, userId: string, id: string): Promise<Arrival | null> {
  const r = await env.DB.prepare("UPDATE profiles SET status = 'published', updated_at = ? WHERE id = ? AND status = 'draft'").bind(now(), id).run();
  if (!r.meta.changes) return null;
  await audit(env.DB, userId, 'profile.published', { id });
  await joinCollective(env.DB, userId);
  return arrive(env, userId).catch((e) => { console.error('arrive failed', e); return null; });
}

/** Publishes the member's saved draft as it is (the last step of setup). Nothing else about the profile changes. */
export async function publishProfile(env: Env, user: SessionUser) {
  const db = env.DB;
  await limit(db, `profile-save:${user.id}`, 60, 10 * 60_000);
  const p = await getMyProfile(db, user.id);
  if (!p) throw new HttpError(400, 'Set up your profile first.');
  if (p.status === 'hidden') throw new HttpError(403, HIDDEN_PAGE);
  const missing = missingForPublish(p, user.emailVerified);
  if (missing.length) throw new HttpError(400, `To publish, add: ${missing.join(', ')}.`);
  const joined = p.status === 'published' ? null : await goLive(env, user.id, p.id);
  p.status = 'published';
  return { profile: p, missing: [] as string[], joined };
}

// ---------- photos ----------
const MAX_BYTES = 5 * 1024 * 1024;

/** Metadata stripping lives in src/lib/image-strip.ts (pure, tested); a damaged file is a 400 here. */
const asHttp = <T,>(f: () => T): T => { try { return f(); } catch (e) { if (e instanceof ImageFileError) throw new HttpError(400, e.message); throw e; } };
export const stripJpegMetadata = (buf: Uint8Array) => asHttp(() => stripJpeg(buf));
export const stripWebpMetadata = (buf: Uint8Array) => asHttp(() => stripWebp(buf));

/** Any profile the user owns can take a photo and cover; defaults to their musician profile. */
export interface ImageTarget { id: string; photoKey: string | null; coverKey: string | null; status: string }

export async function uploadImage(env: Env, user: SessionUser, request: Request, slot: 'photo' | 'cover', target?: ImageTarget | null) {
  const db = env.DB;
  await limit(db, `upload:${user.id}`, 30, 60 * 60_000);
  const profile = target === undefined ? await getMyProfile(db, user.id) : target;
  if (!profile) throw new HttpError(400, 'Save your profile details before adding photos.');
  const { clean, ext, type } = await cleanUpload(request);
  const key = `p/${profile.id}/${slot}-${randomId(12)}.${ext}`;
  await env.MEDIA.put(key, clean, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } }).then(() => undefined); // R2Object is not serializable through the local dev proxy
  const old = slot === 'photo' ? profile.photoKey : profile.coverKey;
  await db.prepare(`UPDATE profiles SET ${slot === 'photo' ? 'photo_key' : 'cover_key'} = ?, updated_at = ? WHERE id = ?`).bind(key, now(), profile.id).run();
  if (old) await env.MEDIA.delete(old);
  return key;
}

/** Reads an uploaded image, checks its real bytes, and strips all metadata (including GPS). */
export async function cleanUpload(request: Request): Promise<{ clean: Uint8Array; ext: string; type: string }> {
  const type = (request.headers.get('content-type') || '').split(';')[0]!.trim();
  const raw = await readCapped(request, MAX_BYTES, 'Images must be 5 MB or smaller.');
  if (raw.length < 100) throw new HttpError(400, 'That image is empty.');
  // Check the actual bytes, not just the declared type.
  if (raw[0] === 0xff && raw[1] === 0xd8 && type === 'image/jpeg') return { clean: stripJpegMetadata(raw), ext: 'jpg', type };
  if (type === 'image/webp' && String.fromCharCode(...raw.subarray(8, 12)) === 'WEBP') return { clean: stripWebpMetadata(raw), ext: 'webp', type };
  throw new HttpError(415, 'Use a JPEG or WebP image.');
}

// ---------- galleries ----------
export const GALLERY_MAX = 8;
/** A person's photo portfolio (studios keep 8). Each photo is shrunk to 2000px in the browser, so 24 is a few megabytes. */
export const PHOTOS_MAX = 24;
export interface GalleryImage { id: string; url: string; key: string }

export async function listGallery(db: D1Database, profileId: string): Promise<GalleryImage[]> {
  const { results } = await db.prepare('SELECT id, key FROM profile_gallery WHERE profile_id = ? ORDER BY sort, created_at').bind(profileId).all<{ id: string; key: string }>();
  return results.map((r) => ({ id: r.id, url: mediaUrl(r.key)!, key: r.key }));
}

/** Adds a photo to a profile's gallery. The caller passes a profile the user owns. */
export async function addGalleryImage(env: Env, user: SessionUser, request: Request, profile: { id: string }, max = GALLERY_MAX) {
  const db = env.DB;
  await limit(db, `upload:${user.id}`, 60, 60 * 60_000);
  const n = await db.prepare('SELECT COUNT(*) AS n FROM profile_gallery WHERE profile_id = ?').bind(profile.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= max) throw new HttpError(400, `A gallery holds up to ${max} photos. Remove one first.`);
  const { clean, ext, type } = await cleanUpload(request);
  const key = `p/${profile.id}/gallery-${randomId(12)}.${ext}`;
  await env.MEDIA.put(key, clean, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } }).then(() => undefined); // R2Object is not serializable through the local dev proxy
  const id = randomId();
  await db.prepare('INSERT INTO profile_gallery (id, profile_id, key, sort, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, profile.id, key, (n?.n ?? 0), now()).run();
  return { id, url: mediaUrl(key)! };
}

export async function removeGalleryImage(env: Env, profile: { id: string }, imageId: unknown) {
  const id = str(imageId, 40);
  const row = await env.DB.prepare('SELECT key FROM profile_gallery WHERE id = ? AND profile_id = ?').bind(id, profile.id).first<{ key: string }>();
  if (!row) throw new HttpError(404, 'That photo is already gone.');
  await env.DB.prepare('DELETE FROM profile_gallery WHERE id = ?').bind(id).run();
  await env.MEDIA.delete(row.key);
}

export async function removeImage(env: Env, user: SessionUser, slot: 'photo' | 'cover', target?: ImageTarget | null) {
  const profile = target === undefined ? await getMyProfile(env.DB, user.id) : target;
  if (!profile) return;
  const old = slot === 'photo' ? profile.photoKey : profile.coverKey;
  if (!old) return;
  await env.DB.prepare(`UPDATE profiles SET ${slot === 'photo' ? 'photo_key' : 'cover_key'} = NULL, updated_at = ? WHERE id = ?`).bind(now(), profile.id).run();
  await env.MEDIA.delete(old);
}

export const mediaUrl = (key: string | null) => (key ? `/media/${key}` : null);
