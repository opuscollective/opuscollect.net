/**
 * The world's cities for the city box and World's search (Bogo 2026-11-29: any city, anywhere).
 * Pure functions over the bundled list (scripts/gen-geo.mjs writes it to public/data/geo/): the browser and the
 * Worker both read the same small files, so nothing is geocoded by an outside service.
 * A town near an Opus city is that city ("Smyrna is in the Atlanta area"); a town near a bigger city that is not on
 * Opus yet folds into it; anything else is its own city. Relative imports with .ts so the node test runner loads it.
 */
import { PLACES, geoId, countryName, type Place } from '../data/places.ts';

export interface GeoRow { name: string; country: string; region: string; lat: number; lng: number; pop: number }
export interface GeoPick { id: string; label: string; sub: string; lat: number; lng: number }

export const foldGeo = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** The file a name lives in: its first two letters. */
export const shardKey = (s: string) => (foldGeo(s).replace(/ /g, '') + '__').slice(0, 2);
export const shardPath = (s: string) => `/data/geo/${shardKey(s)}.txt`;
export const HUBS_PATH = '/data/geo/hubs.txt';

export function parseRows(text: string): GeoRow[] {
  const out: GeoRow[] = [];
  for (const line of text.split('\n')) {
    const [name, country, region, la, lo, pop] = line.split('\t');
    if (name && country && la && lo) out.push({ name, country, region: region ?? '', lat: Number(la) / 100, lng: Number(lo) / 100, pop: Number(pop) || 0 });
  }
  return out;
}

/** Towns whose name starts with what was typed ("marietta", "marietta ga"), biggest first (the files are sorted that way). */
export function searchRows(rows: GeoRow[], query: string, limit = 6): GeoRow[] {
  const q = foldGeo(query);
  if (q.length < 2) return [];
  const out: GeoRow[] = [];
  for (const r of rows) {
    const n = foldGeo(r.name);
    const full = `${n} ${r.region.toLowerCase()} ${foldGeo(countryName(r.country))}`.replace(/\s+/g, ' ');
    if (n.startsWith(q) || full.startsWith(q) || `${n} ${foldGeo(countryName(r.country))}`.startsWith(q)) { out.push(r); if (out.length >= limit) break; }
  }
  return out;
}

const rad = (d: number) => (d * Math.PI) / 180;
export const kmBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const METROS = PLACES.filter((p) => p.kind === 'metro');
/** How far a town can sit from a city and still be "in its area". */
export const AREA_KM = 50;
const nearest = <T extends { lat: number; lng: number }>(pt: { lat: number; lng: number }, list: T[], ok: (x: T) => boolean = () => true) => {
  let best: { x: T; d: number } | null = null;
  for (const x of list) { if (!ok(x)) continue; const d = kmBetween(pt, x); if (!best || d < best.d) best = { x, d }; }
  return best;
};
const labelOf = (c: { name: string; region?: string }) => [c.name, c.region].filter(Boolean).join(', ');
const sameTown = (a: GeoRow, b: GeoRow) => a.name === b.name && a.country === b.country && kmBetween(a, b) < 5;

/** The city a town belongs to: an Opus city within reach, else a bigger city within reach, else itself. */
export function resolveRow(row: GeoRow, hubs: GeoRow[]): GeoPick {
  const opus = nearest(row, METROS);
  if (opus && opus.d <= AREA_KM) {
    const m: Place = opus.x, same = foldGeo(m.name) === foldGeo(row.name) && opus.d < 15;
    return { id: m.id, label: labelOf(m), sub: same ? m.countryName : `${row.name} is in the ${m.name} area`, lat: m.lat, lng: m.lng };
  }
  const hub = nearest(row, hubs, (h) => h.pop > row.pop && h.pop >= 100 && !sameTown(h, row));
  if (hub && hub.d <= AREA_KM) {
    const h = hub.x;
    return { id: geoId({ ...h, region: h.region || undefined }), label: labelOf(h), sub: `${row.name} is in the ${h.name} area`, lat: h.lat, lng: h.lng };
  }
  return { id: geoId({ ...row, region: row.region || undefined }), label: labelOf(row), sub: countryName(row.country), lat: row.lat, lng: row.lng };
}

/** A point (a ZIP's centre) to its city: an Opus city within reach, else the nearest big city within 150 km. */
export function resolvePoint(pt: { lat: number; lng: number }, hubs: GeoRow[]): GeoPick | null {
  const opus = nearest(pt, METROS);
  if (opus && opus.d <= AREA_KM) return { id: opus.x.id, label: labelOf(opus.x), sub: opus.x.countryName, lat: opus.x.lat, lng: opus.x.lng };
  const hub = nearest(pt, hubs);
  if (hub && hub.d <= 150) return resolveRow(hub.x, hubs);
  return opus && opus.d <= 250 ? { id: opus.x.id, label: labelOf(opus.x), sub: opus.x.countryName, lat: opus.x.lat, lng: opus.x.lng } : null;
}

/** True when this id names a town in these rows: the server's check before it accepts a new city. */
export const rowForId = (rows: GeoRow[], id: string) => rows.find((r) => geoId({ ...r, region: r.region || undefined }) === id) ?? null;
