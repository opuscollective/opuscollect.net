/**
 * LocationCluster: hierarchical aggregation for the World map.
 * Country → State/Region → City, and at the closest level a city's studios on their own points.
 *
 * Every point used here is already public (a city or metro centre from the places table),
 * so an aggregate can never be more precise than the listings in it. Members who show only
 * their region, or no location, are never on the map (onMap false) and are skipped.
 * Pure functions, no DOM: shared by the map and the unit tests.
 */
import { hasPoint, type Listing } from '../types/directory.ts';

export type GeoLevel = 'country' | 'region' | 'metro' | 'place';

/** Zoom thresholds where the map switches level. */
export const LEVEL_ZOOM = { region: 2.6, metro: 4.6, place: 8 } as const;

export const levelForZoom = (z: number): GeoLevel =>
  z < LEVEL_ZOOM.region ? 'country' : z < LEVEL_ZOOM.metro ? 'region' : z < LEVEL_ZOOM.place ? 'metro' : 'place';

export interface Aggregate {
  key: string;
  level: GeoLevel;
  name: string;
  /** The cities in it. One: opening the marker opens that city. */
  cities: { name: string; lat: number; lng: number }[];
  lat: number;
  lng: number;
  /** Creatives there, so the map agrees with the city's Opus Population; places only where there are no creatives yet. */
  count: number;
  people: number;
  ids: string[];
  /** [west, south, east, north] of the member points, to zoom into. */
  bounds: [number, number, number, number];
}

const metroPoint = (l: Listing) => l.metro ?? { name: l.location.city.replace(/ area$/, ''), lat: l.location.lat, lng: l.location.lng };

/** Listings that may appear on the map at all. */
export const mappable = (ls: Listing[]) => ls.filter((l) => l.onMap !== false && hasPoint(l));

/** A city's people stand together on the city's own point at every level: nobody is ever given a spot of their own. Closer in, studios leave the group for the area they list. */
export function aggregate(ls: Listing[], level: GeoLevel): Aggregate[] {
  const groups = new Map<string, { name: string; pts: { lat: number; lng: number }[]; ids: string[]; people: number; cities: Map<string, { name: string; lat: number; lng: number }> }>();
  for (const l of mappable(ls)) {
    const m = metroPoint(l);
    const country = l.location.countryName ?? l.location.country;
    const own = level === 'place' && l.kind !== 'musician';
    let key: string, name: string;
    if (level === 'country') { key = l.location.country; name = country; }
    else if (level === 'region') {
      key = l.location.country + '|' + (l.location.region ?? '');
      name = l.location.region ? l.location.region + ', ' + country : country;
    } else if (own) { key = l.location.lat.toFixed(4) + ',' + l.location.lng.toFixed(4); name = l.location.city || m.name; }
    else { key = l.location.country + '|' + m.name; name = m.name; }
    const g = groups.get(key) ?? groups.set(key, { name, pts: [], ids: [], people: 0, cities: new Map() }).get(key)!;
    // Aggregates are placed from metro points (Hoover counts toward Birmingham).
    g.pts.push(own ? { lat: l.location.lat, lng: l.location.lng } : { lat: m.lat, lng: m.lng });
    g.cities.set(m.name + '|' + l.location.country, { name: m.name, lat: m.lat, lng: m.lng });
    g.ids.push(l.id); if (l.kind === 'musician') g.people++;
  }
  const out: Aggregate[] = [];
  for (const [key, g] of groups) {
    const lats = g.pts.map((p) => p.lat), lngs = g.pts.map((p) => p.lng);
    // Weighted centre for regions and countries; the metro point itself for metros.
    const lat = lats.reduce((a, b) => a + b, 0) / lats.length;
    const lng = lngs.reduce((a, b) => a + b, 0) / lngs.length;
    out.push({ key: level + ':' + key, level, name: g.name, cities: [...g.cities.values()], lat, lng, count: g.people || g.ids.length, people: g.people, ids: g.ids, bounds: [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)] });
  }
  return out;
}

/**
 * Close to the streets. Every listing known by its city alone leaves the map and is told at its foot, people and
 * studios alike: the city's point is some street corner, and a mark standing there would read as an address.
 * Only a place whose own exact point is public may stay.
 */
export function atStreets(ls: Listing[]): { stays: Aggregate[]; away: Aggregate[] } {
  const exact = (l: Listing) => l.kind !== 'musician' && l.location.precision === 'exact';
  return { stays: aggregate(ls.filter(exact), 'place'), away: aggregate(ls.filter((l) => !exact(l)), 'metro') };
}

/** "9 creatives · 1 studio", leaving out whichever there are none of. */
export const whoIsHere = (people: number, places: number): string =>
  [people && `${people.toLocaleString('en-US')} ${people === 1 ? 'creative' : 'creatives'}`, places && `${places.toLocaleString('en-US')} ${places === 1 ? 'studio' : 'studios'}`].filter(Boolean).join(' · ');
