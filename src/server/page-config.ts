/**
 * Page settings: how a member's public page is presented (tagline, featured work, link buttons, which sections show
 * and in what order). Stored in KV as `page:<profileId>` so it needs no database change.
 */
import { cleanBannerY } from '@/lib/banner';
import { customRole } from '@/data/taxonomy';
import { cleanTagline } from '@/lib/profile-identity';

/** Only a role that is not already on the list is kept as typed (a listed one is chosen in the picker instead). */
const cleanRole = (v: unknown) => { const r = customRole(v); return r && 'label' in r ? r.label : ''; };
import { creatingSince } from '@/lib/creating';
import { cleanUrl } from './profiles';
import { PLACE_BY_ID } from '@/data/places';

/** In the order a new page has them. Who sees each one is `vis` in src/server/identity.ts; `hide` lists those not open to everyone. */
export const PAGE_SECTIONS: Record<string, string> = { works: 'Discography', demos: 'Sounds', credits: 'Credits', posts: 'Posts', about: 'Highlights', photos: 'Photos',
  availability: 'Availability', collaborators: 'Works with', journey: 'Level and achievements', cities: 'Cities',
  // Who a member is connected to: the faces, the count and the mutual connections. Off = only they see them.
  connections: 'Connections' };
/** Groups arrange their own sections. */
export const GROUP_SECTIONS: Record<string, string> = { members: 'Members', works: 'Works', events: 'Upcoming' };
export type PageSection = string;

export interface PageLink { label: string; url: string }
/** Essentials: the works a member puts first (up to MAX_ESSENTIALS), and a short line per work on what it is and means. */
export const MAX_ESSENTIALS = 6;
export const NOTE_MAX = 220;
export interface PageConfig { tagline: string; featured: string | null; links: PageLink[]; order: PageSection[]; hide: PageSection[]; essentials: string[]; notes: Record<string, string>;
  /** Look: keys from src/lib/page-style.ts. Empty = the default for the account. */
  accent: string; backdrop: string;
  /** The title worn under the name: 'level' or 'a:<achievement id>'. Shown only while earned. */
  title: string;
  /** Achievements the member puts first in their showcase (ids, up to MAX_PINS). */
  pins: string[];
  /** Travel. `away`: the metro the member says they are in right now ('' = at home; home is the profile city).
   *  `cities`: metros the member marked as places they have been or regularly are. Self-marked: they earn nothing. */
  away: string; cities: string[];
  /** The year the member started creating (0 = not said). Kept as a year so "N years" stays right over time. Public. */
  since: number;
  /** Demo order on the profile (Demo ids, the member's own order; others follow newest first). */
  demoOrder: string[];
  /** Where the banner (profiles.cover_key) is anchored vertically, 0 = top, 100 = bottom. The image is never cropped
   *  in storage; this only picks which band shows. */
  bannerY: number;
  /** A role the member typed that is not on the list, shown in place of "Other Creative" (taxonomy customRole). */
  role: string;
  /** What leads each tab (Bogo 2026-12-26): post ids, and works by release id, `hl:<id>` or `photos`. */
  pinPosts: string[]; pinWorks: string[];
  /** Works by other people that the member also shows under Works (release ids). They stay under Credits. */
  creditWorks: string[] }
export const MAX_PIN_POSTS = 3;
export const MAX_PIN_WORKS = 6;
export const MAX_CREDIT_WORKS = 30;
export const MAX_PINS = 4;
export const MAX_CITIES = 24;
const isMetro = (v: unknown): v is string => typeof v === 'string' && PLACE_BY_ID.get(v)?.kind === 'metro';

/** A start year between 1930 and this year, else 0. */
export const cleanSince = (v: unknown) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 1930 && n <= new Date().getUTCFullYear() ? n : 0; };
/** "Creating since 2021" (src/lib/creating.ts); '' when not said. */
export const yearsLine = (since: number) => creatingSince(since);

export const DEFAULT_PAGE: PageConfig = { tagline: '', featured: null, links: [], order: Object.keys(PAGE_SECTIONS), hide: [], essentials: [], notes: {}, accent: '', backdrop: '', title: '', pins: [], away: '', cities: [], since: 0, demoOrder: [], bannerY: 50, role: '', pinPosts: [], pinWorks: [], creditWorks: [] };

export function cleanPage(raw: unknown, sections: Record<string, string> = PAGE_SECTIONS): PageConfig {
  const keys = Object.keys(sections);
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const tagline = cleanTagline(o.tagline);
  // A release id, `demo:<id>` for a sound, `hl:<id>` for a highlight, or `none`: nothing is featured (Bogo 2026-12-21). null = automatic.
  const featured = typeof o.featured === 'string' && /^(demo:|hl:)?[\w-]{1,40}$/.test(o.featured) ? o.featured : null;
  const links: PageLink[] = [];
  for (const l of Array.isArray(o.links) ? o.links : []) {
    const r = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
    const url = cleanUrl(r.url, null);
    const label = String(r.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (url && label && links.length < 8) links.push({ label, url });
  }
  const order = [...new Set((Array.isArray(o.order) ? o.order : []).filter((k): k is string => typeof k === 'string' && keys.includes(k)))];
  for (const k of keys) if (!order.includes(k)) order.push(k);
  const hide = [...new Set((Array.isArray(o.hide) ? o.hide : []).filter((k): k is string => typeof k === 'string' && keys.includes(k)))];
  const id = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
  const essentials = [...new Set((Array.isArray(o.essentials) ? o.essentials : []).filter(id))].slice(0, MAX_ESSENTIALS);
  const notes: Record<string, string> = {};
  const rawNotes = (o.notes && typeof o.notes === 'object' ? o.notes : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(rawNotes)) {
    const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
    if (id(k) && t && Object.keys(notes).length < 60) notes[k] = t;
  }
  const key = (v: unknown) => (typeof v === 'string' && /^[a-z0-9:-]{1,40}$/.test(v) ? v : '');
  const pins = [...new Set((Array.isArray(o.pins) ? o.pins : []).map(key).filter(Boolean))].slice(0, MAX_PINS);
  return { tagline, featured, links, order, hide, essentials, notes, accent: key(o.accent), backdrop: key(o.backdrop), title: key(o.title), pins,
    away: isMetro(o.away) ? o.away : '', cities: [...new Set((Array.isArray(o.cities) ? o.cities : []).filter(isMetro))].slice(0, MAX_CITIES), since: cleanSince(o.since),
    demoOrder: [...new Set((Array.isArray(o.demoOrder) ? o.demoOrder : []).filter(id))].slice(0, 40), bannerY: cleanBannerY(o.bannerY), role: cleanRole(o.role),
    pinPosts: ids(o.pinPosts, id, MAX_PIN_POSTS), pinWorks: ids(o.pinWorks, (v): v is string => typeof v === 'string' && /^(hl:)?[\w-]{1,40}$/.test(v), MAX_PIN_WORKS), creditWorks: ids(o.creditWorks, id, MAX_CREDIT_WORKS) };
}
const ids = (v: unknown, ok: (x: unknown) => x is string, max: number): string[] => [...new Set((Array.isArray(v) ? v : []).filter(ok))].slice(0, max);

const SINCE_KEY = 'since:v1';
/** Every member's start year by profile id (see savePageConfig). Like `status:v1`: if writes ever get busy, move it to a column (a migration: ask Bogo). */
export async function sinceIndex(kv: KVNamespace | undefined): Promise<Record<string, number>> {
  try { const o = JSON.parse((await kv?.get(SINCE_KEY)) ?? '{}') as Record<string, unknown>; const out: Record<string, number> = {}; for (const [k, v] of Object.entries(o)) { const y = cleanSince(v); if (y) out[k] = y; } return out; } catch { return {}; }
}
/** The short proof line on a World circle: "8 yrs · 14 collaborators". Real numbers only; '' when there is nothing to say. */
export const proofLine = (since: number, credits: number, collaborators = 0, year = new Date().getUTCFullYear()) =>
  [since && year - since >= 1 ? `${year - since} ${year - since === 1 ? 'yr' : 'yrs'}` : '',
    // Collaborations lead (Bogo 2026-12-07: who you've worked with says more than a credits count); credits when there are none yet.
    collaborators > 0 ? `${collaborators} ${collaborators === 1 ? 'collaborator' : 'collaborators'}` : credits > 0 ? `${credits} ${credits === 1 ? 'work' : 'works'}` : ''].filter(Boolean).join(' · ');

export async function getPageConfig(kv: KVNamespace | undefined, profileId: string, sections: Record<string, string> = PAGE_SECTIONS): Promise<PageConfig> {
  const fallback = cleanPage({}, sections);
  if (!kv) return fallback;
  try { return cleanPage(JSON.parse((await kv.get(`page:${profileId}`)) ?? '{}'), sections); } catch { return fallback; }
}

/**
 * Of these profiles, the ones whose Connections may be used in front of other members. A page's settings that could not
 * be read count as switched off, so a failed read never shows what someone hid.
 */
export async function connectionsShown(kv: KVNamespace, profileIds: string[]): Promise<Set<string>> {
  const shown = await Promise.all(profileIds.map(async (id) => {
    try { return !cleanPage(JSON.parse((await kv.get(`page:${id}`)) ?? '{}')).hide.includes('connections'); } catch { return false; }
  }));
  return new Set(profileIds.filter((_, i) => shown[i]));
}

export async function savePageConfig(kv: KVNamespace, profileId: string, raw: unknown, sections: Record<string, string> = PAGE_SECTIONS) {
  const c = cleanPage(raw, sections);
  await kv.put(`page:${profileId}`, JSON.stringify(c));
  // World's circles show "8 yrs": one small document holds every member's start year, so a directory of any size is one read.
  try { const all = await sinceIndex(kv); if ((all[profileId] ?? 0) !== c.since) { if (c.since) all[profileId] = c.since; else delete all[profileId]; await kv.put(SINCE_KEY, JSON.stringify(all)); } } catch { /* the profile still shows it */ }
  return c;
}
