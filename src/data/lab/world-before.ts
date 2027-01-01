/** World's street map as it was before 2027-01-01 (commit 1f64b8c), for the comparison at /lab/world only. */
import type { LayerSpecification } from 'maplibre-gl';
const DARK = { bg: '#0a0a0a', water: '#07090c', park: '#181d1a', border: 'rgba(214, 224, 240, 0.22)', road: '#33363d', roadMajor: '#5a5f69', building: '#212226', label: '#9aa5b4', labelStrong: '#e8ecf2' };
const LIGHT = { bg: '#f1f1f3', water: '#c9dcec', park: '#dbe8d6', border: 'rgba(60, 66, 80, 0.3)', road: '#ffffff', roadMajor: '#d3ccbb', building: '#e6e3db', label: '#66707d', labelStrong: '#20252c' };
export const GROUND = { dark: { water: '#07090c', land: '#17181b' }, light: { water: '#c9dcec', land: '#f6f5f1' } };
export function beforeLayers(light: boolean): LayerSpecification[] {
  const B = light ? LIGHT : DARK;
  return [
      // City detail (OpenFreeMap). Fades in as you zoom toward a city.
      { id: 'omt-water', type: 'fill', source: 'omt', 'source-layer': 'water', minzoom: 4, paint: { 'fill-color': B.water } },
      // Woods and green land hinted from far out, parks closer in: the ground keeps some of the Earth's character.
      { id: 'omt-green', type: 'fill', source: 'omt', 'source-layer': 'landcover', minzoom: 4, filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]],
        paint: { 'fill-color': B.park, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.35, 9, 0.6] } },
      { id: 'omt-park', type: 'fill', source: 'omt', 'source-layer': 'park', minzoom: 7, paint: { 'fill-color': B.park } },
      { id: 'omt-building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': B.building } },
      { id: 'omt-road-minor', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary']]],
        paint: { 'line-color': B.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.3, 16, 3] } },
      { id: 'omt-road-major', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 5,
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
        paint: { 'line-color': B.roadMajor, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.4, 16, 5] } },
      { id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': B.border, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.4, 6, 1], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.12, 3, 0.2, 4.5, 1] } },
      // Names all the way down, so there is always a place to steer by: countries as the Earth imagery hands over,
      // then states and the big cities, then every city and town. Each fades in rather than popping.
      { id: 'omt-country', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 2.8, maxzoom: 7,
        filter: ['==', ['get', 'class'], 'country'],
        layout: { 'text-field': ['get', 'name:latin'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 6, 15], 'text-letter-spacing': 0.16, 'text-transform': 'uppercase', 'text-max-width': 7 },
        paint: { 'text-color': B.labelStrong, 'text-halo-color': B.bg, 'text-halo-width': 1.4, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 2.8, 0, 3.4, 0.9, 6, 0.9, 7, 0] } },
      { id: 'omt-state', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 3.8, maxzoom: 8,
        filter: ['==', ['get', 'class'], 'state'],
        layout: { 'text-field': ['get', 'name:latin'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 7, 13], 'text-letter-spacing': 0.14, 'text-transform': 'uppercase', 'text-max-width': 7 },
        paint: { 'text-color': B.label, 'text-halo-color': B.bg, 'text-halo-width': 1.2, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 3.8, 0, 4.4, 0.85, 7, 0.85, 8, 0] } },
      { id: 'omt-city-major', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 3, maxzoom: 5,
        filter: ['all', ['==', ['get', 'class'], 'city'], ['<=', ['coalesce', ['get', 'rank'], 99], 5]],
        layout: { 'text-field': ['get', 'name:latin'], 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
        paint: { 'text-color': B.labelStrong, 'text-halo-color': B.bg, 'text-halo-width': 1.3, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0, 3.5, 1] } },
      { id: 'omt-place', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 5,
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'suburb', 'neighbourhood']]],
        layout: { 'text-field': ['get', 'name:latin'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 14, 13.5], 'text-letter-spacing': 0.03, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
        paint: { 'text-color': B.labelStrong, 'text-halo-color': B.bg, 'text-halo-width': 1.3 } },
  ];
}
