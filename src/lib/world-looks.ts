/**
 * World's two maps (Bogo 2027-01-01: "B, Refined Vector for everyday usability. D, Natural Satellite for geographic
 * immersion. One intuitive control connecting the two."; preview only until he approves; docs/world-cinematic.md).
 * Pure rules, no DOM: where there are pictures, where they stop being sharp, and how the street map takes over there.
 * world-earth.ts puts them on the map; tests/world-looks.test.ts holds them to it.
 *
 * Satellite is the pictures as they are: no grade, no veil, no roads, and only the names that help.
 */
import type { ExpressionSpecification } from 'maplibre-gl';
import { vectorLayers, type MapPalette } from './map-vector.ts';

/** Kept on this device, and with the account (/api/world-default). */
export const SATELLITE_KEY = 'opus.world.satellite';

// ---------- Where the pictures are ----------
/** Opus's own tiles (public/data/earth/index.json): every tile to zoom 6, then boxes of whole tiles, `[x0, y0, x1, y1)`, per zoom. */
export interface EarthIndex { low: Record<string, string[]>; boxes: Record<string, [number, number, number, number][]> }
export const tileAt = (lat: number, lng: number, z: number): [number, number] => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180, n = 2 ** z;
  return [Math.floor((((lng + 180) / 360) % 1 + 1) % 1 * n), Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n)];
};
export const BASE = 6, FINEST = 13;
export const hasTile = (ix: EarthIndex, z: number, x: number, y: number): boolean =>
  z <= BASE ? !!ix.low[z]?.includes(x + '_' + y) : !!ix.boxes[z]?.some((b) => x >= b[0] && x < b[2] && y >= b[1] && y < b[3]);
/** The finest picture Opus has of a place. */
export function finest(ix: EarthIndex, lat: number, lng: number): number {
  for (let z = FINEST; z > BASE; z--) { const [x, y] = tileAt(lat, lng, z); if (hasTile(ix, z, x, y)) return z; }
  return BASE;
}

/** Official aerial photographs, free to use with their name beside them: the whole country each of them publishes. */
export interface Aerial { id: string; /** Its name in countries-50m.json. */ land: string; tiles: string; max: number; bounds: [number, number, number, number]; credit: string }
export const AERIALS: Aerial[] = [
  { id: 'us', land: 'United States of America', tiles: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', max: 16, bounds: [-125, 24.4, -66.8, 49.4], credit: '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">USGS The National Map</a>' },
  { id: 'fr', land: 'France', tiles: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', max: 19, bounds: [-5.2, 42.3, 8.3, 51.1], credit: '<a href="https://cartes.gouv.fr" target="_blank" rel="noopener">IGN</a>' },
  { id: 'jp', land: 'Japan', tiles: 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', max: 18, bounds: [128, 30, 146, 45.6], credit: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">GSI Japan</a>' },
];
const inside = (b: [number, number, number, number], lat: number, lng: number) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3];
/** The country at a point, or null on water. Asked only inside a service's own box. */
export type LandAt = (lat: number, lng: number) => string | null;
/**
 * The aerial photographs of a place and the distance they begin at: under Opus's own pictures where those are fine, else
 * from where the far ones end. On the water the one in use stays. `down`: services that did not answer.
 */
export function aerialAt(ix: EarthIndex, lat: number, lng: number, o: { down?: ReadonlySet<string>; land?: LandAt; was?: string } = {}): { aerial: Aerial; from: number } | undefined {
  const box = AERIALS.filter((a) => inside(a.bounds, lat, lng) && !o.down?.has(a.id)); if (!box.length) return undefined;
  const f = finest(ix, lat, lng);
  if (f >= FINEST - 1) return { aerial: box[0]!, from: FINEST };
  const land = o.land?.(lat, lng), a = box.find((x) => (land ? x.land === land : land === null && x.id === o.was));
  return a && { aerial: a, from: f + 1 };
}
/** The distance at which the pictures of a place would begin to soften, so the street map takes over there. Null where photographs carry on to the street. */
export const handover = (ix: EarthIndex, lat: number, lng: number, o?: Parameters<typeof aerialAt>[3]): number | null =>
  aerialAt(ix, lat, lng, o) ? null : finest(ix, lat, lng) + 1.2;

// ---------- What is drawn ----------
type Stops = [number, number][];
const ramp = (stops: Stops): number | ExpressionSpecification => (stops.length === 1 ? stops[0]![1] : (['interpolate', ['linear'], ['zoom'], ...stops.flat()] as unknown as ExpressionSpecification));
const at = (stops: Stops, z: number): number => {
  if (z <= stops[0]![0]) return stops[0]![1];
  for (let i = 1; i < stops.length; i++) { const [a, va] = stops[i - 1]!, [b, vb] = stops[i]!; if (z <= b) return va + ((vb - va) * (z - a)) / (b - a); }
  return stops[stops.length - 1]![1];
};
/** `over` while there are pictures; from the handover, over one level of zoom, the street map's own strength. */
export function handStops(over: Stops, H: number | null, street: Stops): Stops {
  if (H === null) return over;
  return [...over.filter((s) => s[0] < H), [H, at(over, H)], [H + 1, at(street, H + 1)], ...street.filter((s) => s[0] > H + 1)];
}
const INK = { name: '#ffffff', soft: 'rgba(255,255,255,.94)', halo: 'rgba(5,9,17,.82)', water: '#cfe3f7', line: '#ffffff' };
const SHOW: Stops = [[0, 1]], NONE: Stops = [[0, 0]];
/** Over a picture: a trace of the borders from afar, and nothing else. The Earth is the map. */
const OVER: Record<string, Stops> = {
  'omt-building': NONE, 'omt-rail': NONE, 'omt-road-minor': NONE, 'omt-road-local': NONE, 'omt-road-mid': NONE, 'omt-road-main': NONE, 'omt-road-major': NONE,
  borders: [[1.5, 0], [3, 0.2], [5, 0.34], [8, 0.18], [10, 0]], 'omt-region-line': [[4, 0], [5, 0.2], [8, 0.08], [10, 0]],
};
/** Names over a picture are for knowing where you are: countries, towns, water, then neighborhoods close in. Never streets. */
const NAMES: Record<string, Stops> = { 'omt-quarter': [[12.2, 0], [12.5, 1]], 'omt-road-name': NONE };
const streetOpacity = (v: unknown): Stops => {
  if (typeof v === 'number') return [[0, v]];
  if (Array.isArray(v) && Array.isArray(v[2]) && v[2][0] === 'zoom') { const s = v.slice(3) as number[], out: Stops = []; for (let i = 0; i < s.length; i += 2) if (typeof s[i + 1] === 'number') out.push([s[i]!, s[i + 1]!]); if (out.length) return out; }
  return SHOW;
};
/** The street map's paint: its own, or what stands over the pictures. `{ layer: { property: value } }`. Ground fills are under the pictures and keep theirs. */
export function mapPaint(C: MapPalette, satellite: boolean, H: number | null): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  const swap = (a: string, b: unknown) => (H === null ? a : (['interpolate', ['linear'], ['zoom'], H, a, H + 1, b] as unknown));
  for (const l of vectorLayers(C)) {
    const paint = { ...(l.paint ?? {}) } as Record<string, unknown>;
    out[l.id] = paint;
    if (!satellite) continue;
    if (l.type === 'symbol') {
      paint['text-color'] = swap(l.id === 'omt-water-name' ? INK.water : l.id === 'omt-quarter' ? INK.soft : INK.name, paint['text-color']);
      paint['text-halo-color'] = swap(INK.halo, C.halo); paint['text-halo-width'] = 1.5;
      const street = streetOpacity(paint['text-opacity']);
      paint['text-opacity'] = ramp(handStops(NAMES[l.id] ?? street, H, street));
    } else if (OVER[l.id]) {
      const line = l.type === 'line', key = line ? 'line-opacity' : 'fill-opacity', street = streetOpacity(paint[key]);
      if (l.id === 'borders' || l.id === 'omt-region-line') paint['line-color'] = swap(INK.line, paint['line-color']);
      paint[key] = ramp(handStops(OVER[l.id]!, H, street));
    }
  }
  return out;
}
/** How strongly a picture shows: in over `from`, out at the handover. Nothing else is ever done to it. */
export function pictureOpacity(on: boolean, H: number | null, from: [number, number]): number | ExpressionSpecification {
  if (!on) return 0;
  const stops: Stops = [[from[0], 0], [from[1], 1]];
  if (H !== null) { const h = Math.max(H, from[1] + 0.1); stops.push([h, 1], [h + 0.9, 0]); }
  return ramp(stops);
}
/**
 * The Earth from space stays until the ground below has arrived. Pictures take over at once. The dark street map comes
 * through a long, thinning veil of the Earth's own land and sea; the light one takes over quickly, where a veil is only mud.
 */
export const earthOpacity = (on: boolean, light = false): ExpressionSpecification => ramp(on ? [[0, 1], [3.7, 1], [4.2, 0]] : light ? [[0, 1], [3.2, 1], [3.9, 0]] : [[0, 1], [3.2, 1], [4.3, 0.4], [6, 0]]) as ExpressionSpecification;

/** Where a flight to a city ends. Always overhead: the lean belongs to the way down (`LEAN`), and to whoever asks for it. */
export const arrivalZoom = (satellite: boolean) => (satellite ? 11.7 : 11);
/** On the way down; and when a person asks for perspective. Never steeper on a phone, where the far half of a leaning map is haze. */
export const LEAN = { fall: (phone: boolean) => (phone ? 18 : 30), view: (phone: boolean) => (phone ? 45 : 54) };
/** From here on a city's people are a name at the foot of the map, never a mark over a street or a building. */
export const DOCK_ZOOM = 12.9;
