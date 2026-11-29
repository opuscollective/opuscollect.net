/**
 * City guide: an editorial view of one place in World, built only from the listings Opus has.
 * A header with real counts, then shelves: People (one section for everyone), Studios, organizations. Nothing is ranked by payment; verified members lead each shelf.
 * Pure: no DOM. Relative imports with extensions so `node --test` can load it.
 */
import { HIRE_ENABLED } from './features.ts';
import type { Specialty } from '../data/specialties.ts';
import type { Listing, ListingKind } from '../types/directory';

export interface GuidePlace { name: string; lat: number; lng: number }
export interface ShelfFilter { kind?: ListingKind; specialty?: Specialty; hire?: boolean }
export interface Shelf { key: string; title: string; items: Listing[]; total: number; filter: ShelfFilter }
export interface CityGuide { name: string; total: number; musicians: number; studios: number; organizations: number; shelves: Shelf[] }

/** Members counted as "in" a place: within this distance of it, by their metro point. */
export const GUIDE_KM = 100;
const SHELF_MAX = 12;

const R = Math.PI / 180;
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const x = Math.sin(a.lat * R) * Math.sin(b.lat * R) + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.cos((a.lng - b.lng) * R);
  return Math.acos(Math.min(1, Math.max(-1, x))) * 6371;
}
const onMapPoint = (l: Listing) => l.location.precision === 'approximate' || l.location.precision === 'exact';
const metroPoint = (l: Listing) => l.metro ?? { lat: l.location.lat, lng: l.location.lng };
const verified = (l: Listing) =>
  l.kind === 'musician' ? l.verification === 'verified' : l.kind === 'studio' ? l.verification !== 'none' : l.verified;
/** Verified first, then a stable order. Never paid placement. */
const lead = (ls: Listing[]) => [...ls].sort((a, b) => Number(verified(b)) - Number(verified(a)) || a.id.localeCompare(b.id));

export function inPlace(all: Listing[], place: GuidePlace, km = GUIDE_KM): Listing[] {
  return all.filter((l) => onMapPoint(l) && kmBetween(place, metroPoint(l)) <= km);
}

export function cityGuide(all: Listing[], place: GuidePlace, km = GUIDE_KM): CityGuide {
  const here = inPlace(all, place, km);
  const musicians = here.filter((l) => l.kind === 'musician');
  const studios = here.filter((l) => l.kind === 'studio');
  const orgs = here.filter((l) => l.kind === 'organization');
  const shelf = (key: string, title: string, items: Listing[], filter: ShelfFilter): Shelf =>
    ({ key, title, items: lead(items).slice(0, SHELF_MAX), total: items.length, filter });

  // People live in ONE section (Bogo 2026-11-29: not split under specialty headings). Verified lead, then a stable
  // order; "See all" opens everyone, and World's specialty pills narrow from there.
  const shelves: Shelf[] = [];
  if (musicians.length) shelves.push(shelf('people', 'People', musicians, { kind: 'musician' }));
  if (studios.length) shelves.push(shelf('studios', 'Studios', studios, { kind: 'studio' }));
  const hire = HIRE_ENABLED ? musicians.filter((l) => l.kind === 'musician' && l.forHire) : [];
  if (hire.length >= 2) shelves.push(shelf('hire', 'For hire', hire, { kind: 'musician', hire: true }));
  if (orgs.length) shelves.push(shelf('orgs', 'Bands, crews and groups', orgs, { kind: 'organization' }));

  return { name: place.name, total: here.length, musicians: musicians.length, studios: studios.length, organizations: orgs.length, shelves };
}
