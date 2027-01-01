/**
 * How World looks (Bogo 2027-01-01, "Cinematic cartography"; preview only until he approves; docs/world-cinematic.md).
 * Pure rules, no DOM: what each look draws, where satellite pictures stop being sharp, and how the map hands over there.
 * world-earth.ts puts them on the map; tests/world-looks.test.ts holds them to it.
 *
 *   opus       satellite ground graded to Opus, with names and quiet roads: for exploring
 *   satellite  the same pictures as they are, names optional
 *   standard   the street map (map-vector.ts): for finding your way, and the fallback for every device
 *   cinema     opus pushed as far as it goes (3D ground, steeper camera): the comparison only, not offered in World
 */
import type { ExpressionSpecification } from 'maplibre-gl';
import { vectorLayers, type MapPalette } from './map-vector.ts';

export const LOOKS = ['opus', 'satellite', 'standard'] as const;
export type WorldLook = (typeof LOOKS)[number] | 'cinema';
export const LOOK_NAMES: Record<(typeof LOOKS)[number], [string, string]> = {
  opus: ['Opus', 'Satellite with names and roads'], satellite: ['Satellite', 'The pictures as they are'], standard: ['Standard', 'Streets and neighborhoods'],
};
export interface LookState { look: WorldLook; /** Names over Satellite. */ labels: boolean; /** The camera may lean and turn. Off: always from above, north up. */ tilt: boolean }
export const isImagery = (l: WorldLook) => l !== 'standard';

/** What was saved, or the first answer. A device that asked for less data, or cannot read the pictures, starts on Standard. */
export function readLook(raw: string | null, light: boolean): LookState {
  const first: LookState = { look: light ? 'standard' : 'opus', labels: false, tilt: true };
  try {
    const s = JSON.parse(raw ?? '') as Partial<LookState>;
    return { look: LOOKS.includes(s.look as never) ? s.look! : first.look, labels: s.labels === true, tilt: s.tilt !== false };
  } catch { return first; }
}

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

/** Official aerial photographs, free to use with their name beside them, from where the satellite stops being sharp. */
export interface Aerial { id: string; tiles: string; max: number; bounds: [number, number, number, number]; credit: string }
export const AERIAL_FROM = 13;
export const AERIALS: Aerial[] = [
  { id: 'us', tiles: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', max: 16, bounds: [-125, 24.4, -66.8, 49.4], credit: '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">USGS The National Map</a>' },
  { id: 'fr', tiles: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', max: 19, bounds: [-5.2, 42.3, 8.3, 51.1], credit: '<a href="https://cartes.gouv.fr" target="_blank" rel="noopener">IGN</a>' },
  { id: 'jp', tiles: 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', max: 18, bounds: [128, 30, 146, 45.6], credit: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">GSI Japan</a>' },
];
const inside = (b: [number, number, number, number], lat: number, lng: number) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3];
/** The aerial pictures of a place, where the satellite leads down to them. `down`: services that did not answer. */
export const aerialAt = (ix: EarthIndex, lat: number, lng: number, down: ReadonlySet<string> = new Set()): Aerial | undefined =>
  finest(ix, lat, lng) < FINEST - 1 ? undefined : AERIALS.find((a) => inside(a.bounds, lat, lng) && !down.has(a.id));

/**
 * The distance at which the pictures of a place would begin to soften, so the street map takes over there: a little past
 * their own detail. Null where aerial photographs carry on to the street.
 */
export const handover = (ix: EarthIndex, lat: number, lng: number, down?: ReadonlySet<string>): number | null =>
  aerialAt(ix, lat, lng, down) ? null : finest(ix, lat, lng) + 1.2;

// ---------- What each look draws ----------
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
const INK = { name: '#ffffff', soft: 'rgba(255,255,255,.94)', halo: 'rgba(5,9,17,.82)', water: '#cfe3f7', road: '#fff3dc', line: '#ffffff' };
const SHOW: Stops = [[0, 1]], NONE: Stops = [[0, 0]];
/** Roads over pictures are a hint of light, and each rank waits longer than on the street map: the picture already shows them. */
const OVER: Record<string, Stops> = {
  'omt-building': NONE, 'omt-rail': NONE,
  'omt-road-minor': NONE, 'omt-road-local': [[13, 0], [14, 0.16], [15.5, 0.06]], 'omt-road-mid': [[11.6, 0], [13, 0.24], [15, 0.1]],
  'omt-road-main': [[9.6, 0], [11, 0.2], [13, 0.32], [15, 0.12]], 'omt-road-major': [[5.5, 0], [7, 0.26], [11, 0.4], [13, 0.4], [15, 0.14]],
  borders: [[1.5, 0], [3, 0.22], [5, 0.42], [8, 0.25], [10, 0]], 'omt-region-line': [[4, 0], [5, 0.28], [8, 0.14], [10, 0]],
};
const STREET_OPACITY = (paint: Record<string, unknown>, key: string): Stops => {
  const v = paint[key];
  if (typeof v === 'number') return [[0, v]];
  if (Array.isArray(v) && v[2] && Array.isArray(v[2]) && v[2][0] === 'zoom') { const s = v.slice(3) as number[], out: Stops = []; for (let i = 0; i < s.length; i += 2) if (typeof s[i + 1] === 'number') out.push([s[i]!, s[i + 1]!]); if (out.length) return out; }
  return SHOW;
};

/** The street map's paint in a look: `{ layer: { property: value } }`. Ground fills are under the pictures and keep theirs. */
export function lookPaint(C: MapPalette, s: LookState, H: number | null): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  const swap = (a: string, b: unknown) => (H === null ? a : (['interpolate', ['linear'], ['zoom'], H, a, H + 1, b] as unknown));
  const plain = s.look === 'satellite' && !s.labels;
  for (const l of vectorLayers(C)) {
    const paint = { ...(l.paint ?? {}) } as Record<string, unknown>;
    out[l.id] = paint;
    if (!isImagery(s.look)) continue;
    if (l.type === 'symbol') {
      paint['text-color'] = swap(l.id === 'omt-water-name' ? INK.water : l.id === 'omt-quarter' || l.id === 'omt-road-name' ? INK.soft : INK.name, paint['text-color']);
      paint['text-halo-color'] = swap(INK.halo, C.halo); paint['text-halo-width'] = 1.5;
      const street = STREET_OPACITY(paint, 'text-opacity');
      // Half-faded words over a picture read as smudges, so neighborhoods wait, then arrive quickly.
      paint['text-opacity'] = ramp(handStops(plain ? NONE : l.id === 'omt-quarter' ? [[11.35, 0], [11.55, 1]] : street, H, street));
    } else if (OVER[l.id]) {
      const line = l.type === 'line', key = line ? 'line-opacity' : 'fill-opacity', street = STREET_OPACITY(paint, key);
      if (line && l.id !== 'omt-rail') paint['line-color'] = swap(l.id.startsWith('omt-road') ? INK.road : INK.line, paint['line-color']);
      paint[key] = ramp(handStops(plain ? NONE : OVER[l.id]!, H, street));
    }
  }
  return out;
}

/** The pictures themselves. Opus: deeper shadows, calmer colour, nothing burned out; a lift in the light theme, never a black veil. */
export function picturePaint(s: LookState, light: boolean, H: number | null, from: [number, number]): Record<string, unknown> {
  const grade = s.look === 'satellite' ? { 'raster-saturation': 0, 'raster-contrast': 0, 'raster-brightness-min': 0, 'raster-brightness-max': 1 }
    : light ? { 'raster-saturation': -0.16, 'raster-contrast': -0.02, 'raster-brightness-min': 0.07, 'raster-brightness-max': 1 }
    : { 'raster-saturation': -0.2, 'raster-contrast': 0.12, 'raster-brightness-min': 0.01, 'raster-brightness-max': s.look === 'cinema' ? 0.86 : 0.84 };
  const stops: Stops = [[from[0], 0], [from[1], 1]];
  if (H !== null) stops.push([Math.max(H, from[1] + 0.1), 1], [Math.max(H, from[1] + 0.1) + 0.9, 0]);
  return { ...grade, 'raster-opacity': isImagery(s.look) ? ramp(stops) : 0 };
}

/** Aerial photographs come brighter and bluer than the satellite above them; graded to meet it. Satellite leaves them as they are. */
export const aerialGrade = (s: LookState, light: boolean, a: Pick<Aerial, 'id'>): Record<string, unknown> => (s.look === 'satellite' ? {}
  : { 'raster-brightness-max': light ? 0.94 : a.id === 'us' ? 0.72 : 0.8, 'raster-saturation': a.id === 'us' ? -0.34 : -0.2, 'raster-contrast': light ? -0.04 : 0.06 });

/** Light across the land. */
export function reliefPaint(s: LookState, light: boolean): Record<string, unknown> {
  const k = s.look === 'cinema' ? 1.35 : s.look === 'standard' ? (light ? 0.5 : 0.62) : 1;
  const tone = light && s.look === 'standard' ? { 'hillshade-shadow-color': '#8b93a1', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#b9c0cb' }
    : { 'hillshade-shadow-color': '#03070f', 'hillshade-highlight-color': s.look === 'standard' ? 'rgba(190,206,230,.28)' : 'rgba(255,238,210,.34)', 'hillshade-accent-color': '#0a111f' };
  return { ...tone, 'hillshade-exaggeration': ramp([[4, 0], [6, 0.3 * k], [9, 0.38 * k], [12, 0.26 * k], [14.5, 0.08 * k]]) };
}

/** How the camera stands when it arrives at a city. Never steeper on a phone, where the far half of a leaning map is mostly haze. */
export const arrival = (s: LookState, phone: boolean) => ({ zoom: s.look === 'standard' ? 10.6 : s.look === 'cinema' ? 12.6 : 11.7, pitch: !s.tilt || s.look === 'standard' ? 0 : s.look === 'cinema' ? 56 : phone ? 26 : 36 });
/** From here on a city's people are a name at the foot of the map, never a mark over a street or a building. */
export const DOCK_ZOOM = 12.9;
