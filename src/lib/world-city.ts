/**
 * World's city map: how the Earth hands over to the streets, how a flight ends, and how a city is built (Bogo 2027-01-01:
 * "Establish Refined Vector as the sole city map experience"; docs/world-cinematic.md). Pure rules, no DOM:
 * world-map.ts mounts them, tests/world-city.test.ts holds them to it. The streets themselves are map-vector.ts.
 */
import type { ExpressionSpecification, FilterSpecification, LayerSpecification, LightSpecification } from 'maplibre-gl';

/**
 * The Earth from space stays until the ground below has arrived. The dark map comes through a long, thinning veil of the
 * Earth's own land and sea; the light one takes over quickly, where a veil is only mud.
 */
export const earthOpacity = (light: boolean): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], 0, 1, 3.2, 1, ...(light ? [3.9, 0] : [4.3, 0.4, 6, 0])] as unknown as ExpressionSpecification;
/** Below this the ground on screen is the Earth's picture, so names on it are white in either theme. */
export const EARTH_ZOOM = 3.5;

/** Where a flight to a city ends: always overhead, north up. */
export const ARRIVE = 11;
/** The lean on the way down, and when a person asks for 3D. Never steeper on a phone, where the far half of a leaning map is haze. */
export const LEAN = { fall: (phone: boolean) => (phone ? 18 : 30), view: (phone: boolean) => (phone ? 45 : 54) };
/** From here on a city's people are a line at the foot of the map, never a mark over a street or a building. */
export const DOCK_ZOOM = 12.9;

/** Theme tokens (--map-built, --map-tower, --map-shade in styles/tokens.css). */
export interface BuiltPalette { built: string; tower: string; shade: string }
const H: ExpressionSpecification = ['coalesce', ['get', 'render_height'], 6];
/** An outline whose parts are drawn by themselves would stand inside them. */
const SHOWN: FilterSpecification = ['!=', ['coalesce', ['get', 'hide_3d'], false], true];
const all = (...f: unknown[]) => ['all', ...f] as unknown as FilterSpecification;
/** Zoom at which buildings begin to rise, and where they stand at full height. */
export const RISE: [number, number] = [13.8, 15];
const rise = (v: ExpressionSpecification): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], RISE[0], 0, RISE[1], v];

/**
 * How far a building's shadow falls, in pixels at zoom 14; it doubles with each level, as the ground does. The sun stands
 * in the north-west, where maps have always put it, so shadows fall to the south-east and turn with the map.
 * Three heights, three lengths: the flat copies cost next to nothing, where real shadows would cost a second drawing of the city.
 */
export const SHADOWS: { id: string; from: number; to: number; px: number }[] = [
  { id: 'omt-shade-low', from: 0, to: 14, px: 1.1 }, { id: 'omt-shade-mid', from: 14, to: 45, px: 3 }, { id: 'omt-shade-tall', from: 45, to: 1e4, px: 6 },
];
export function builtLayers(C: BuiltPalette, light: boolean): LayerSpecification[] {
  const omt = { source: 'omt', 'source-layer': 'building', minzoom: 13.6 };
  return [
    ...SHADOWS.map(({ id, from, to, px }): LayerSpecification => ({
      id, type: 'fill', ...omt, filter: all(SHOWN, ['>=', H, from], ['<', H, to]),
      paint: {
        'fill-color': C.shade, 'fill-antialias': false, 'fill-translate-anchor': 'map',
        'fill-translate': ['interpolate', ['exponential', 2], ['zoom'], 14, ['literal', [px, px]], 18, ['literal', [px * 16, px * 16]]] as unknown as [number, number],
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], RISE[0], 0, RISE[1], light ? 0.24 : 0.55],
      },
    })),
    {
      id: 'omt-3d', type: 'fill-extrusion', ...omt, filter: SHOWN,
      paint: {
        'fill-extrusion-height': rise(H), 'fill-extrusion-base': rise(['coalesce', ['get', 'render_min_height'], 0]),
        // The higher it stands the more light it catches, so a skyline reads at a glance.
        'fill-extrusion-color': ['interpolate', ['linear'], H, 6, C.built, 110, C.tower],
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], RISE[0], 0, RISE[0] + 0.7, 0.96],
      },
    },
  ];
}
/** From space the light is the sun on the atmosphere's rim; over a city it stands where the shadows say it does. */
export const cityLight = (light: boolean): LightSpecification => ({
  anchor: 'map', color: '#ffffff',
  position: ['interpolate', ['linear'], ['zoom'], 6, ['literal', [1.5, 90, 80]], 9, ['literal', [1.3, 315, 26]]] as unknown as [number, number, number],
  intensity: light ? 0.19 : 0.45,
});

/** The street map's tiles around a point, asked for as a flight leaves, so the streets are there when it lands. */
export function tilesAround(lat: number, lng: number, z: number): string[] {
  const n = 2 ** z, r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180, fx = (((lng + 180) / 360) % 1 + 1) % 1 * n, fy = ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n;
  // The tile it stands in and the three nearest: never more.
  const x = Math.floor(fx), y = Math.floor(fy), dx = fx - x < 0.5 ? -1 : 1, dy = fy - y < 0.5 ? -1 : 1, out: string[] = [];
  for (const [i, j] of [[0, 0], [dx, 0], [0, dy], [dx, dy]] as const) if (y + j >= 0 && y + j < n) out.push(`${z}/${(x + i + n) % n}/${y + j}`);
  return out;
}
