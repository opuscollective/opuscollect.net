/**
 * City guide: an editorial view of one place in World, built only from the listings Opus has.
 * A header with real counts, then shelves: one per Primary Specialty with enough people here, one for everyone else, then
 * studios. Each shelf is a single row. Nothing is ranked by payment; verified members lead each shelf.
 * Pure: no DOM. Relative imports with extensions so `node --test` can load it.
 */
import { placeShelves, roleShelves } from './world-scope.ts';
import type { Specialty } from '../data/specialties.ts';
import type { Listing, ListingKind } from '../types/directory';

export interface GuidePlace { name: string; lat: number; lng: number }
export interface ShelfFilter { kind?: ListingKind; specialty?: Specialty; hire?: boolean }
export interface Shelf { key: string; title: string; items: Listing[]; total: number; filter: ShelfFilter }
export interface CityGuide { name: string; total: number; musicians: number; studios: number; organizations: number; shelves: Shelf[] }

/** Members counted as "in" a place: within this distance of it, by their metro point. */
export const GUIDE_KM = 100;

const R = Math.PI / 180;
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const x = Math.sin(a.lat * R) * Math.sin(b.lat * R) + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.cos((a.lng - b.lng) * R);
  return Math.acos(Math.min(1, Math.max(-1, x))) * 6371;
}
const onMapPoint = (l: Listing) => l.location.precision === 'approximate' || l.location.precision === 'exact';
const metroPoint = (l: Listing) => l.metro ?? { lat: l.location.lat, lng: l.location.lng };

export function inPlace(all: Listing[], place: GuidePlace, km = GUIDE_KM): Listing[] {
  return all.filter((l) => onMapPoint(l) && kmBetween(place, metroPoint(l)) <= km);
}

export function cityGuide(all: Listing[], place: GuidePlace, km = GUIDE_KM): CityGuide {
  const here = inPlace(all, place, km);
  const musicians = here.filter((l) => l.kind === 'musician');
  const studios = here.filter((l) => l.kind === 'studio');
  const orgs = here.filter((l) => l.kind === 'organization');
  // People by role, one row each once a role has enough people here; the rest stand together (src/lib/world-scope.ts).
  const shelves: Shelf[] = [...roleShelves(musicians), ...placeShelves(here)];

  return { name: place.name, total: here.length, musicians: musicians.length, studios: studios.length, organizations: orgs.length, shelves };
}
