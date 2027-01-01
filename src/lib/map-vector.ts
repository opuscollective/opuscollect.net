/**
 * The street map's own drawing (Standard): what is on it, in what order, and how strongly, from the whole globe to a street.
 * Pure data for MapLibre, no DOM: world-map.ts mounts it and repaints it when the theme changes, and tests/map-vector.test.ts
 * holds it to its rules. Streets, water and names are OpenFreeMap's (OpenMapTiles schema).
 *
 * The order of importance is land, water and green first, then how a city is built, then its great roads, then the rest.
 * A road is drawn only from the distance at which it helps somebody read the city: at the distance World opens a city,
 * that is motorways and avenues, never every street.
 */
import type { ExpressionSpecification, FilterSpecification, LayerSpecification } from 'maplibre-gl';

/** Colours come from the theme tokens (--map-* in styles/tokens.css). */
export interface MapPalette {
  bg: string; land: string; water: string; river: string; wood: string; grass: string; sand: string; park: string; urban: string; building: string;
  road: string; roadMid: string; roadMajor: string; rail: string; border: string; label: string; labelStrong: string; labelWater: string; halo: string;
}
type Stops = [number, number][];
const zoom = (stops: Stops, base?: number): ExpressionSpecification =>
  [...(base ? ['interpolate', ['exponential', base], ['zoom']] : ['interpolate', ['linear'], ['zoom']]), ...stops.flat()] as unknown as ExpressionSpecification;
const cls = (...names: string[]): FilterSpecification => ['in', ['get', 'class'], ['literal', names]];
const all = (...f: FilterSpecification[]): FilterSpecification => ['all', ...f] as unknown as FilterSpecification;
/** A name people reading English can read, whatever the country writes: 東京 is Tokyo. */
export const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
const REG = ['Noto Sans Regular'], BOLD = ['Noto Sans Bold'], ITALIC = ['Noto Sans Italic'];

export function vectorLayers(C: MapPalette): LayerSpecification[] {
  const omt = (layer: string) => ({ source: 'omt', 'source-layer': layer });
  const open: FilterSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];
  const road = (id: string, classes: string[], minzoom: number, color: string, width: Stops, opacity: Stops): LayerSpecification => ({
    id, type: 'line', ...omt('transportation'), minzoom, filter: all(cls(...classes), open), layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': zoom(width, 1.5), 'line-opacity': zoom(opacity) },
  });
  const text = (size: ExpressionSpecification | number, font: string[], more: Record<string, unknown> = {}) => ({ 'text-field': NAME, 'text-font': font, 'text-size': size, 'text-max-width': 8, 'text-padding': 6, ...more });
  const ink = (color: string, opacity: Stops, halo = 1.2) => ({ 'text-color': color, 'text-halo-color': C.halo, 'text-halo-width': halo, 'text-halo-blur': 0.6, 'text-opacity': zoom(opacity) });
  return [
    // The ground.
    { id: 'omt-urban', type: 'fill', ...omt('landuse'), minzoom: 5, filter: cls('residential', 'suburb', 'quarter', 'neighbourhood', 'commercial', 'industrial', 'retail'), paint: { 'fill-color': C.urban, 'fill-antialias': false, 'fill-opacity': zoom([[5, 0.5], [8, 1]]) } },
    { id: 'omt-green', type: 'fill', ...omt('landcover'), minzoom: 4, filter: cls('wood', 'grass', 'farmland', 'wetland'),
      paint: { 'fill-antialias': false, 'fill-color': ['match', ['get', 'class'], 'wood', C.wood, 'wetland', C.wood, C.grass], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 9, ['match', ['get', 'class'], 'farmland', 0.4, 0.95]] } },
    { id: 'omt-sand', type: 'fill', ...omt('landcover'), minzoom: 5, filter: cls('sand', 'rock', 'ice'), paint: { 'fill-color': C.sand, 'fill-antialias': false, 'fill-opacity': 0.7 } },
    { id: 'omt-park', type: 'fill', ...omt('park'), minzoom: 7, paint: { 'fill-color': C.park, 'fill-antialias': false, 'fill-opacity': zoom([[7, 0.35], [11, 0.7]]) } },
    { id: 'omt-garden', type: 'fill', ...omt('landcover'), minzoom: 10, filter: ['in', ['get', 'subclass'], ['literal', ['park', 'garden', 'golf_course', 'cemetery', 'recreation_ground', 'village_green']]], paint: { 'fill-color': C.park, 'fill-opacity': zoom([[10, 0.6], [12, 1]]) } },
    { id: 'omt-water', type: 'fill', ...omt('water'), minzoom: 4, paint: { 'fill-color': C.water } },
    { id: 'omt-river', type: 'line', ...omt('waterway'), minzoom: 7, filter: cls('river', 'canal'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.river, 'line-width': zoom([[7, 0.5], [11, 1.2], [15, 4]]), 'line-opacity': zoom([[7, 0], [8, 1]]) } },
    // How it is built.
    { id: 'omt-building', type: 'fill', ...omt('building'), minzoom: 12.5, paint: { 'fill-color': C.building, 'fill-opacity': zoom([[12.5, 0], [14, 0.95]]) } },
    { id: 'omt-rail', type: 'line', ...omt('transportation'), minzoom: 11, filter: all(cls('rail'), open), paint: { 'line-color': C.rail, 'line-width': zoom([[11, 0.5], [16, 1.6]]), 'line-opacity': zoom([[11, 0], [12.5, 0.8]]) } },
    // How it is crossed: each rank arrives as the one above it has room around it.
    road('omt-road-minor', ['minor', 'service'], 12.5, C.road, [[12.5, 0.4], [16, 4], [18, 12]], [[12.5, 0], [13.6, 1]]),
    road('omt-road-local', ['tertiary'], 11.5, C.road, [[11.5, 0.5], [16, 6], [18, 16]], [[11.5, 0], [12.6, 1]]),
    road('omt-road-mid', ['secondary'], 10.4, C.roadMid, [[10.4, 0.5], [13, 1.4], [16, 7], [18, 18]], [[10.4, 0], [11.6, 1]]),
    road('omt-road-main', ['primary'], 8.6, C.roadMid, [[8.6, 0.4], [11, 1], [13, 2], [16, 8], [18, 20]], [[8.6, 0], [10, 0.8], [12, 1]]),
    road('omt-road-major', ['motorway', 'trunk'], 5, C.roadMajor, [[5, 0.4], [9, 0.9], [11, 1.5], [13, 2.6], [16, 9], [18, 22]], [[5, 0], [6.5, 0.55], [9, 0.9], [11, 1]]),
    { id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': C.border, 'line-width': zoom([[0, 0.4], [6, 1]]), 'line-opacity': zoom([[0, 0.12], [3, 0.2], [4.5, 0.9], [8, 0.5], [10, 0]]) } },
    { id: 'omt-region-line', type: 'line', ...omt('boundary'), minzoom: 4, filter: all(['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]), paint: { 'line-color': C.border, 'line-width': 0.7, 'line-dasharray': [3, 3], 'line-opacity': zoom([[4, 0], [5, 0.7], [8, 0.35], [10, 0]]) } },
    // Names (close in, every fountain has one: only real water keeps its name there), last to first in importance: a name lower in this list is placed first and keeps its room.
    { id: 'omt-road-name', type: 'symbol', ...omt('transportation_name'), minzoom: 13.5, filter: cls('primary', 'secondary', 'tertiary', 'trunk', 'minor'), layout: { ...text(zoom([[13.5, 10], [17, 12.5]]), REG), 'symbol-placement': 'line', 'symbol-spacing': 360 } as never, paint: ink(C.label, [[13.5, 0], [14.3, 0.9]]) },
    { id: 'omt-water-name', type: 'symbol', ...omt('water_name'), minzoom: 5, filter: ['step', ['zoom'], true, 14, ['!=', ['get', 'class'], 'lake']] as unknown as FilterSpecification, layout: text(zoom([[5, 10.5], [12, 12.5]]), ITALIC, { 'text-letter-spacing': 0.06, 'text-max-width': 6 }) as never, paint: ink(C.labelWater, [[5, 0], [6, 0.85]], 0.8) },
    { id: 'omt-quarter', type: 'symbol', ...omt('place'), minzoom: 11, filter: ['step', ['zoom'], ['==', ['get', 'class'], 'suburb'], 13, cls('suburb', 'quarter', 'neighbourhood')] as unknown as FilterSpecification,
      layout: text(zoom([[11, 10.5], [15, 12.5]]), REG, { 'text-letter-spacing': 0.02, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }) as never, paint: ink(C.label, [[11, 0], [11.8, 0.95]]) },
    { id: 'omt-place', type: 'symbol', ...omt('place'), minzoom: 5,
      filter: ['all', cls('city', 'town'), ['<=', ['coalesce', ['get', 'rank'], 99], ['step', ['zoom'], 6, 6, 8, 7, 10, 8, 11, 9.5, 12, 10.5, 14, 11.5, 99]]] as unknown as FilterSpecification,
      layout: text(['interpolate', ['linear'], ['zoom'], 5, ['match', ['get', 'class'], 'city', 11.5, 10.5], 11, ['match', ['get', 'class'], 'city', 15, 11.5], 14, ['match', ['get', 'class'], 'city', 17, 13]] as ExpressionSpecification, REG, { 'text-letter-spacing': 0.01, 'text-padding': 14, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }) as never,
      paint: { ...ink(C.labelStrong, [[5, 0], [5.4, 1]]), 'text-color': ['match', ['get', 'class'], 'city', C.labelStrong, C.label] } },
    { id: 'omt-state', type: 'symbol', ...omt('place'), minzoom: 3.8, maxzoom: 8, filter: cls('state'), layout: text(zoom([[4, 10], [7, 12.5]]), REG, { 'text-letter-spacing': 0.14, 'text-transform': 'uppercase', 'text-max-width': 7 }) as never, paint: ink(C.label, [[3.8, 0], [4.4, 0.75], [7, 0.75], [8, 0]]) },
    { id: 'omt-city-major', type: 'symbol', ...omt('place'), minzoom: 3, maxzoom: 5, filter: all(cls('city'), ['<=', ['coalesce', ['get', 'rank'], 99], 5]), layout: text(11.5, BOLD, { 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }) as never, paint: ink(C.labelStrong, [[3, 0], [3.5, 1]]) },
    { id: 'omt-country', type: 'symbol', ...omt('place'), minzoom: 2.8, maxzoom: 7, filter: cls('country'), layout: text(zoom([[3, 11], [6, 15]]), BOLD, { 'text-letter-spacing': 0.16, 'text-transform': 'uppercase', 'text-max-width': 7 }) as never, paint: ink(C.labelStrong, [[2.8, 0], [3.4, 0.9], [6, 0.9], [7, 0]], 1.4) },
  ];
}
