/**
 * World's scope: "Opus is global by default and local by choice" (Bogo 2027-01-01).
 *
 * World opens on everybody. A city is somewhere a member goes, and comes back from. Two scopes, one page:
 * - Worldwide: no city chosen. Recently Joined, then people by role, then studios.
 * - A city: who is there, then Rest of World, so a city with one person (or none) is never a dead end.
 * Where the map's camera happens to be never decides what the panel lists.
 *
 * Pure: no DOM, no network. Every rule is tested in tests/world-scope.test.ts.
 */
import { SPECIALTIES, SPECIALTY_KEYS, type Specialty } from '../data/specialties.ts';
import { GROUPS_ENABLED } from './features.ts';
import { num, type Population } from './population.ts';
import type { GeoPoint, Listing, MusicianListing } from '../types/directory';
import type { Shelf, ShelfFilter } from './world-guide.ts';

/* ---------- a place, said the same way everywhere ---------- */

const SHORT: Record<string, string> = { US: 'US', GB: 'UK', AE: 'UAE' };
/** "US", "UK", else the country's own name. */
export const shortCountry = (code: string, name?: string) => SHORT[code.toUpperCase()] ?? name ?? code;

const cityOf = (loc: GeoPoint) => loc.city.replace(/ area$/, '');
const key = (loc: GeoPoint) => `${cityOf(loc)}|${loc.country}`.toLowerCase();

/** Cities that share a name inside one country (Portland, Oregon and Portland, Maine): these say their region instead. */
export function sharedNames(all: Pick<Listing, 'location'>[]): Set<string> {
  const regions = new Map<string, Set<string>>();
  for (const { location: l } of all) if (l.city && l.region) regions.set(key(l), (regions.get(key(l)) ?? new Set()).add(l.region));
  return new Set([...regions].filter(([, r]) => r.size > 1).map(([k]) => k));
}

/** "Birmingham, US", "London, UK", "Nairobi, Kenya"; a region or country alone when that is all they show; '' when they show nothing. */
export function shortPlace(loc: GeoPoint, shared?: Set<string>): string {
  if (loc.precision === 'hidden') return '';
  const country = shortCountry(loc.country, loc.countryName);
  if (loc.precision === 'region' || !loc.city) return [loc.region, country].filter(Boolean).join(', ');
  return [cityOf(loc), shared?.has(key(loc)) && loc.region ? loc.region : country].filter(Boolean).join(', ');
}

/** "1,248 creatives across 86 cities and 24 countries." Opus Population only, and nothing that says nothing. */
export function worldLine(p: Population): string {
  if (!p.world) return '';
  const who = `${num(p.world)} ${p.world === 1 ? 'creative' : 'creatives'}`;
  const countries = new Set(p.cities.map((c) => c.countryName)).size;
  if (p.cities.length < 2) return `${who} worldwide.`;
  return `${who} across ${num(p.cities.length)} cities${countries > 1 ? ` and ${num(countries)} countries` : ''}.`;
}

/* ---------- the lists ---------- */

export const SHELF_MAX = 12;
/** A role gets its own row once this many people share it. Fewer, and they stand together in one. */
export const ROLE_MIN = 3;

const isPerson = (l: Listing): l is MusicianListing => l.kind === 'musician';
const verified = (l: Listing) => l.kind === 'musician' ? l.verification === 'verified' : l.kind === 'studio' ? l.verification !== 'none' : l.verified;
const pictured = (l: Listing) => Number(!!l.photo || (l.kind === 'musician' && !!l.art));
/** Verified first, then the ones with a picture, then a stable order. Never paid placement. */
export const lead = <T extends Listing>(ls: T[]): T[] => [...ls].sort((a, b) => Number(verified(b)) - Number(verified(a)) || pictured(b) - pictured(a) || a.id.localeCompare(b.id));

/** The newest members, newest first. Someone who keeps their join date to themselves has no `joined` and is not in it. */
export const recentlyJoined = (all: Listing[], max = SHELF_MAX): MusicianListing[] =>
  all.filter((l): l is MusicianListing => isPerson(l) && !!l.joined).sort((a, b) => b.joined! - a.joined! || a.id.localeCompare(b.id)).slice(0, max);

/**
 * People by what they do: a row per role with enough people, most first, and one row for everyone else. Nobody is in two.
 * `all` is who "See all" would open when that is more than the row draws from (the newest members are already above).
 */
export function roleShelves(people: Listing[], all: Listing[] = people): Shelf[] {
  const group = (ls: Listing[]) => {
    const m = new Map<Specialty, MusicianListing[]>();
    for (const p of ls) if (isPerson(p)) m.set(p.primarySpecialty, [...(m.get(p.primarySpecialty) ?? []), p]);
    return m;
  };
  const by = group(people), whole = group(all);
  const at = (s: Specialty) => { const i = SPECIALTY_KEYS.indexOf(s); return i < 0 ? SPECIALTY_KEYS.length : i; };
  const big = [...by].filter(([, ls]) => ls.length >= ROLE_MIN).sort((a, b) => b[1].length - a[1].length || at(a[0]) - at(b[0]));
  const shelf = (k: string, title: string, items: Listing[], total: number, filter: ShelfFilter): Shelf => ({ key: k, title, items: lead(items).slice(0, SHELF_MAX), total, filter });
  const out = big.map(([s, ls]) => shelf(`spec-${s}`, SPECIALTIES[s]?.plural ?? 'Creatives', ls, whole.get(s)?.length ?? ls.length, { kind: 'musician', specialty: s }));
  const rest = [...by].filter(([, ls]) => ls.length < ROLE_MIN).flatMap(([, ls]) => ls);
  if (rest.length) out.push(shelf('more', out.length ? 'More creatives' : 'Creatives', rest, out.length ? rest.length : all.filter(isPerson).length, { kind: 'musician' }));
  return out;
}

export function placeShelves(all: Listing[]): Shelf[] {
  const studios = all.filter((l) => l.kind === 'studio'), orgs = GROUPS_ENABLED ? all.filter((l) => l.kind === 'organization') : [];
  const out: Shelf[] = [];
  if (studios.length) out.push({ key: 'studios', title: 'Studios', items: lead(studios).slice(0, SHELF_MAX), total: studios.length, filter: { kind: 'studio' } });
  if (orgs.length) out.push({ key: 'orgs', title: 'Bands, crews and groups', items: lead(orgs).slice(0, SHELF_MAX), total: orgs.length, filter: { kind: 'organization' } });
  return out;
}

/** Worldwide: the newest first, then everyone not already shown, by role, then studios. */
export function worldwide(all: Listing[]): Shelf[] {
  const people = all.filter(isPerson), recent = recentlyJoined(all), shown = new Set(recent.map((l) => l.id));
  const out: Shelf[] = recent.length ? [{ key: 'recent', title: 'Recently Joined', items: recent, total: people.length, filter: { kind: 'musician' } }] : [];
  return [...out, ...roleShelves(people.filter((l) => !shown.has(l.id)), people), ...placeShelves(all)];
}

/** People outside the place being looked at: as many different cities as possible first, the newest of each leading. */
export function restOfWorld(all: Listing[], here: Set<string>, max = SHELF_MAX): MusicianListing[] {
  const turns = new Map<string, number>();
  return all.filter((l): l is MusicianListing => isPerson(l) && !here.has(l.id))
    .sort((a, b) => (b.joined ?? 0) - (a.joined ?? 0) || a.id.localeCompare(b.id))
    .map((l) => { const k = key(l.location), t = turns.get(k) ?? 0; turns.set(k, t + 1); return { l, t }; })
    .sort((a, b) => a.t - b.t).slice(0, max).map((x) => x.l);
}

/* ---------- where World opens ---------- */

/**
 * The member's own choice, private to them. `home` is read from their profile when it is needed, never copied here, and
 * nothing here ever changes the profile: the city someone likes to open on is not where they say they live.
 */
export type WorldMode = 'world' | 'home' | 'last' | 'city';
export interface Spot { name: string; lat: number; lng: number }
export interface WorldDefault { mode: WorldMode; city?: Spot }
export const WORLDWIDE: WorldDefault = { mode: 'world' };

export function cleanSpot(raw: unknown): Spot | null {
  const r = raw as Partial<Spot> | null;
  const name = typeof r?.name === 'string' ? r.name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80) : '';
  if (!name || typeof r?.lat !== 'number' || typeof r.lng !== 'number' || !(Math.abs(r.lat) <= 90) || !(Math.abs(r.lng) <= 180)) return null;
  return { name, lat: +r.lat.toFixed(4), lng: +r.lng.toFixed(4) };
}
export function cleanDefault(raw: unknown): WorldDefault {
  const r = raw as { mode?: unknown; city?: unknown } | null;
  if (r?.mode === 'home' || r?.mode === 'last') return { mode: r.mode };
  const city = r?.mode === 'city' ? cleanSpot(r.city) : null;
  return city ? { mode: 'city', city } : WORLDWIDE;
}
/** The city World opens on, or null for Worldwide: also when the city the choice needs is not there (no city on the profile, nothing explored yet). */
export const opensOn = (d: WorldDefault, home: Spot | null, last: Spot | null): Spot | null =>
  d.mode === 'home' ? home : d.mode === 'last' ? last : d.mode === 'city' ? d.city ?? null : null;
