/** Loads the bundled city files on demand (see src/lib/geo-place.ts). Each file is fetched once per page. */
import { PLACE_BY_ID } from '@/data/places';
import { HUBS_PATH, parseRows, resolvePoint, resolveRow, searchRows, shardPath, foldGeo, type GeoPick, type GeoRow } from '@/lib/geo-place';

const files = new Map<string, Promise<GeoRow[]>>();
const load = (path: string) => {
  let p = files.get(path);
  if (!p) { p = fetch(path).then((r) => (r.ok ? r.text() : '')).then(parseRows).catch(() => { files.delete(path); return []; }); files.set(path, p); }
  return p;
};

/** Towns matching what was typed, anywhere in the world. Empty under two letters. */
export async function geoTowns(query: string, limit = 6): Promise<GeoRow[]> {
  if (foldGeo(query).replace(/ /g, '').length < 2) return [];
  return searchRows(await load(shardPath(query)), query, limit);
}
/** The same, each folded into the city it belongs to (for choosing a home city). */
export async function geoCities(query: string, limit = 6): Promise<GeoPick[]> {
  const rows = await geoTowns(query, limit);
  if (!rows.length) return [];
  const hubs = await load(HUBS_PATH);
  const seen = new Set<string>();
  return rows.map((r) => resolveRow(r, hubs)).filter((o) => PLACE_BY_ID.has(o.id) && !seen.has(o.id) && !!seen.add(o.id));
}
export const geoPoint = async (pt: { lat: number; lng: number }) => resolvePoint(pt, await load(HUBS_PATH));
