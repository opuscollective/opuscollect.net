// Opus score in the browser: the people living around a point, read from the bundled population files
// (scripts/gen-geo.mjs). One small file covers every city of 100,000+; any other place adds up the towns in the
// one to four squares around it. Nothing leaves Opus and nothing is stored. Rules: src/lib/territory.ts.
import { AREAS_PATH, CITY_KM, areaNear, cityPeople, parsePop, peopleWithin, popTilePath, tilesAround, type PopRow } from '@/lib/territory';

const text = (url: string) => fetch(url).then((r) => (r.ok ? r.text() : ''));
let areas: Promise<PopRow[]> | null = null;
const tiles = new Map<string, Promise<PopRow[]>>();
const tile = (t: string) => tiles.get(t) ?? tiles.set(t, text(popTilePath(t)).then(parsePop).catch(() => [])).get(t)!;

/** People living within AREA_KM of the point, or null when the files can't be read or nobody is listed there. */
export async function populationAround(lat: number, lng: number): Promise<number | null> {
  try {
    areas ??= text(AREAS_PATH).then(parsePop);
    const ready = areaNear(await areas, lat, lng);
    if (ready) return ready;
    const rows = (await Promise.all(tilesAround(lat, lng).map(tile))).flat();
    return peopleWithin(rows, lat, lng) || null;
  } catch { areas = null; return null; }
}

/** The city's own population (inside its boundary), or null when the files can't be read or no town is there. */
export async function cityPopulation(lat: number, lng: number, exact = false): Promise<number | null> {
  try {
    const rows = (await Promise.all(tilesAround(lat, lng, CITY_KM).map(tile))).flat();
    return cityPeople(rows, lat, lng, exact);
  } catch { return null; }
}
