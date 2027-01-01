/**
 * World map (MapLibre GL JS 5).
 * One canvas does both jobs: a 3D globe when zoomed out, and a flat street-level
 * map when zoomed into a city. The globe-to-map transition is built into MapLibre's
 * globe projection, so there is no hand-off between two libraries.
 *
 * Base layers:
 *  - Countries come from our own file (/data/countries-50m.json), so the globe works
 *    with no third-party tile service.
 *  - Streets, water and place names come from OpenFreeMap vector tiles (free, no key)
 *    and appear from zoom 4. If that service is unreachable the map still works.
 */
import { motion, dur } from '@/lib/motion';
import { liveCount } from '@/lib/discord-events';
import maplibregl, { type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { hasPoint, type Listing } from '@/types/directory';
import { sunAt, sunlight, dayAmount } from '@/lib/sun';
import { GLOBE_LABELS, globeLabelEl } from '@/data/globe-labels';
import { mountLandmark, type LandmarkOpts } from './world-landmark';
import { aggregate, levelForZoom, nextZoom, placePoints, type Aggregate, type GeoLevel } from '@/lib/world-geo';

const OFM = 'https://tiles.openfreemap.org';

/** Map colours come from the theme tokens (--map-* in styles/tokens.css), so the map follows Light and Dark. */
interface Palette { bg: string; land: string; border: string; water: string; park: string; road: string; roadMajor: string; building: string; label: string; labelStrong: string; horizon: string }

function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    bg: v('--map-bg', '#0a0a0a'),
    land: v('--map-land', '#1c1d21'),
    border: v('--map-border', 'rgba(214,220,230,0.18)'),
    water: v('--map-water', '#0e0f11'),
    park: v('--map-park', '#181a1c'),
    road: v('--map-road', '#26282d'),
    roadMajor: v('--map-road-major', '#31343b'),
    building: v('--map-building', '#202125'),
    label: v('--map-label', '#8e8890'),
    labelStrong: v('--map-label-strong', '#e6eaf0'),
    horizon: v('--map-horizon', '#16181c'),
  };
}

/**
 * The Earth from space, the same picture as the homepage globe: NASA Blue Marble where the sun is up,
 * city lights where it is night, with the same soft twilight band. Painted once into a canvas in Web Mercator
 * (the night side is a low-resolution mask, scaled up, so the edge stays soft) and repainted every few minutes.
 * The imagery is 4096 px around the Earth, so it is shown only while it is sharp (to zoom ~3) and then hands
 * over to the street map, which is sharp at every zoom.
 */
const EARTH_COORDS: [[number, number], [number, number], [number, number], [number, number]] = [[-180, 85.0511], [180, 85.0511], [180, -85.0511], [-180, -85.0511]];
const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function earthCanvas(size: 2048 | 4096) {
  const [day, night] = await Promise.all([loadImg(`/images/earth/day-mercator-${size}.webp`), loadImg(`/images/earth/night-mercator-${size}.webp`)]);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const paint = () => {
    const sun = sunAt(new Date());
    const M = 256;
    const mask = document.createElement('canvas'); mask.width = mask.height = M;
    const mctx = mask.getContext('2d')!;
    const px = mctx.createImageData(M, M);
    for (let y = 0; y < M; y++) {
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / M))) * 180) / Math.PI;
      for (let x = 0; x < M; x++) {
        const lng = -180 + ((x + 0.5) / M) * 360;
        px.data[(y * M + x) * 4 + 3] = Math.round((1 - dayAmount(sunlight(lat, lng, sun))) * 255);
      }
    }
    mctx.putImageData(px, 0, 0);
    // Night lights only where it is night, then laid over the day picture.
    const nightLayer = document.createElement('canvas'); nightLayer.width = nightLayer.height = size;
    const nctx = nightLayer.getContext('2d')!;
    nctx.drawImage(night, 0, 0, size, size);
    nctx.globalCompositeOperation = 'destination-in';
    nctx.imageSmoothingQuality = 'high';
    nctx.drawImage(mask, 0, 0, size, size);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(day, 0, 0, size, size);
    ctx.drawImage(nightLayer, 0, 0);
    nightLayer.width = 0; // free it now
  };
  paint();
  return { canvas, paint };
}

const sky = (C: Palette) => ({
  'sky-color': C.bg,
  // The same thin blue atmosphere as the homepage globe, fading out as you come down to a city.
  'horizon-color': '#a9c8ff',
  'fog-color': C.bg,
  'sky-horizon-blend': 0.6,
  'horizon-fog-blend': 0.6,
  'fog-ground-blend': 0.9,
  'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 3, 0.6, 5, 0] as maplibregl.ExpressionSpecification,
});

/** Repaints an existing map in the current theme, keeping its data, markers and camera. */
function applyPalette(map: maplibregl.Map, C: Palette) {
  const paint: [string, string, string][] = [
    ['bg', 'background-color', C.water], ['land', 'fill-color', C.land], ['omt-water', 'fill-color', C.water],
    ['omt-park', 'fill-color', C.park], ['omt-green', 'fill-color', C.park], ['omt-building', 'fill-color', C.building], ['omt-road-minor', 'line-color', C.road],
    ['omt-road-major', 'line-color', C.roadMajor], ['borders', 'line-color', C.border], ['omt-place', 'text-color', C.labelStrong],
    ['omt-place', 'text-halo-color', C.bg],
    ...(['omt-country', 'omt-city-major'] as const).flatMap((id): [string, string, string][] => [[id, 'text-color', C.labelStrong], [id, 'text-halo-color', C.bg]]),
    ['omt-state', 'text-color', C.label], ['omt-state', 'text-halo-color', C.bg],
  ];
  for (const [id, prop, value] of paint) if (map.getLayer(id)) map.setPaintProperty(id, prop, value);
  map.setSky(sky(C));
}

function buildStyle(countries: GeoJSON.FeatureCollection): StyleSpecification {
  const C = readPalette();
  return {
    version: 8,
    projection: { type: 'globe' },
    // Lights the atmosphere around the globe, so it has the same blue rim as the homepage Earth.
    light: { anchor: 'map', position: [1.5, 90, 80] },
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sky: sky(C),
    sources: {
      countries: { type: 'geojson', data: countries },
      omt: { type: 'vector', url: `${OFM}/planet`, attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': C.water } },
      { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': C.land } },
      // City detail (OpenFreeMap). Fades in as you zoom toward a city.
      { id: 'omt-water', type: 'fill', source: 'omt', 'source-layer': 'water', minzoom: 4, paint: { 'fill-color': C.water } },
      // Woods and green land hinted from far out, parks closer in: the ground keeps some of the Earth's character.
      { id: 'omt-green', type: 'fill', source: 'omt', 'source-layer': 'landcover', minzoom: 4, filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]],
        paint: { 'fill-color': C.park, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.35, 9, 0.6] } },
      { id: 'omt-park', type: 'fill', source: 'omt', 'source-layer': 'park', minzoom: 7, paint: { 'fill-color': C.park } },
      { id: 'omt-building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': C.building } },
      { id: 'omt-road-minor', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary']]],
        paint: { 'line-color': C.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.3, 16, 3] } },
      { id: 'omt-road-major', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 5,
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]],
        paint: { 'line-color': C.roadMajor, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.4, 16, 5] } },
      { id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': C.border, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.4, 6, 1], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.12, 3, 0.2, 4.5, 1] } },
      // Names all the way down, so there is always a place to steer by: countries as the Earth imagery hands over,
      // then states and the big cities, then every city and town. Each fades in rather than popping.
      { id: 'omt-country', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 2.8, maxzoom: 7,
        filter: ['==', ['get', 'class'], 'country'],
        layout: { 'text-field': ['get', 'name:latin'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 6, 15], 'text-letter-spacing': 0.16, 'text-transform': 'uppercase', 'text-max-width': 7 },
        paint: { 'text-color': C.labelStrong, 'text-halo-color': C.bg, 'text-halo-width': 1.4, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 2.8, 0, 3.4, 0.9, 6, 0.9, 7, 0] } },
      { id: 'omt-state', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 3.8, maxzoom: 8,
        filter: ['==', ['get', 'class'], 'state'],
        layout: { 'text-field': ['get', 'name:latin'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 7, 13], 'text-letter-spacing': 0.14, 'text-transform': 'uppercase', 'text-max-width': 7 },
        paint: { 'text-color': C.label, 'text-halo-color': C.bg, 'text-halo-width': 1.2, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 3.8, 0, 4.4, 0.85, 7, 0.85, 8, 0] } },
      { id: 'omt-city-major', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 3, maxzoom: 5,
        filter: ['all', ['==', ['get', 'class'], 'city'], ['<=', ['coalesce', ['get', 'rank'], 99], 5]],
        layout: { 'text-field': ['get', 'name:latin'], 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
        paint: { 'text-color': C.labelStrong, 'text-halo-color': C.bg, 'text-halo-width': 1.3, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0, 3.5, 1] } },
      { id: 'omt-place', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 5,
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'suburb', 'neighbourhood']]],
        layout: { 'text-field': ['get', 'name:latin'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 14, 13.5], 'text-letter-spacing': 0.03, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
        paint: { 'text-color': C.labelStrong, 'text-halo-color': C.bg, 'text-halo-width': 1.3 } },
    ],
  };
}

export interface Camera { center: [number, number]; zoom: number }

export interface WorldMapApi {
  setData(listings: Listing[]): void;
  /** Resolves when the camera has settled on the city (or after a few seconds at most). */
  flyToCity(lat: number, lng: number): Promise<void>;
  flyToListing(l: Listing): void;
  /** Pan just enough to bring a listing into view, without changing the zoom the visitor chose. */
  ensureVisible(l: Listing): void;
  setActive(id: string | null): void;
  setHover(id: string | null): void;
  /** Marks the searched city with a quiet accent ring (null clears it). */
  setPlace(p: { lat: number; lng: number; name: string } | null): void;
  /** Events and sessions in the city being looked at, as pins (Bogo 2026-12-03). A handful for one city only: the
   *  world view keeps one Live pin per city. */
  setCityPins(list: { lat: number; lng: number; label: string; title: string; href: string; live?: boolean }[]): void;
  /** The city's own card, standing on its point on the map (Bogo 2026-12-03). Null takes it away. */
  setCityCard(el: HTMLElement | null, p?: { lat: number; lng: number }): void;
  /** Listening parties pinned on their cities: live ones pulse, upcoming ones are quiet. Each opens its party page. */
  setParties(list: PartyPin[]): void;
  /** Live sessions, one pin per city with its count (never one per session). A pin asks the page to open that city's list. */
  setLive(list: LivePin[], onOpen: (cityId: string) => void): void;
  /** Territory: a soft glow under each city with members, fuller the higher its Opus score level (src/lib/territory.ts). */
  setTerritory(list: TerritoryPin[]): void;
  /** The Opus Collective landmark's card (src/scripts/world-landmark.ts). The landmark itself is always on the map. */
  landmark: { open(focus?: boolean): void; close(focus?: boolean): void; isOpen(): boolean };
  zoomOut(): void;
  /** Straight to a point at a given distance (the playground). */
  zoomTo(lat: number, lng: number, zoom: number): void;
  /** Frames everything within `km` of a point (the driving-distance pills). */
  frameRadius(lat: number, lng: number, km: number): void;
  /** Back to the whole globe. */
  resetView(): void;
  getCenter(): { lat: number; lng: number };
  getBounds(): maplibregl.LngLatBounds;
  getZoom(): number;
  getCamera(): Camera;
  resize(): void;
  /** The directory now covers a different part of the map: keep the same place centred in what's visible. */
  reframe(): void;
  /** After the entrance: drop the handoff framing, and either rest or let the globe turn slowly. */
  release(worldwide: boolean): void;
  /** Resolves once the map has drawn everything for the current view. */
  ready(): Promise<void>;
  /** Frees the WebGL context and all markers (List view). */
  destroy(): void;
}

/** `n` live sessions in one city. */
export interface LivePin { id: string; name: string; lat: number; lng: number; n: number }
/** A city's standing on the map: `level` is the count of score milestones it has passed. */
export interface TerritoryPin { lat: number; lng: number; level: number }
export interface PartyPin { id: string; href: string; title: string; host: string; live: boolean; label: string; lat: number; lng: number }

export interface MapCallbacks {
  onSelect: (id: string) => void;
  onMove: () => void;
  /** A grouped marker (country, region, metro or cluster) was opened. */
  onGroup?: (name: string | null) => void;
}

export async function mountWorldMap(
  el: HTMLElement,
  initial: Listing[],
  cb: MapCallbacks,
  opts: { padBottom?: number; inset?: () => { left: number; bottom: number }; camera?: Camera | null; pad?: { top: number; bottom: number; left?: number; right?: number }; landmark?: LandmarkOpts } = {},
): Promise<WorldMapApi> {
  // Phones get the 2048 px Earth: a 4096 px canvas is near the limit some phone browsers allow.
  const earthP = earthCanvas(el.clientWidth < 700 ? 2048 : 4096).catch((err) => { console.warn('Earth imagery unavailable; showing the plain map.', err); return null; });
  const topo = (await fetch('/data/countries-50m.json').then((r) => r.json())) as Topology;
  const earth = await earthP;
  const countries = feature(topo, topo.objects.countries as GeometryCollection) as unknown as GeoJSON.FeatureCollection;
  const reduce = motion() !== 'fluid';
  // About as large as the homepage globe, and still within what the 4096 px imagery shows sharply.
  const homeZoom = () => (el.clientWidth < 700 ? 1 : el.clientWidth > 1400 ? 2.1 : 1.8);

  const map = new maplibregl.Map({
    container: el,
    style: buildStyle(countries),
    center: opts.camera?.center ?? [-40, 28],
    zoom: opts.camera?.zoom ?? homeZoom(),
    // The opening view is as far out as World goes (Bogo 2026-11-24): the Earth never shrinks to a dot.
    minZoom: homeZoom(),
    maxZoom: 17,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    renderWorldCopies: false,
  });
  map.touchZoomRotate.disableRotation();
  // On phones the bottom sheet covers the lower edge; centre the globe in the visible area.
  if (opts.padBottom) map.setPadding({ top: 0, left: 0, right: 0, bottom: opts.padBottom });
  // Coming from the homepage: the globe sits exactly where the homepage camera left it (see world-entry.ts).
  if (opts.pad) map.setPadding({ top: opts.pad.top, left: opts.pad.left ?? 0, right: opts.pad.right ?? 0, bottom: (opts.padBottom ?? 0) + opts.pad.bottom });
  const firstIdle = new Promise<void>((res) => map.once('idle', () => res()));
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  const onTheme = () => { if (map.isStyleLoaded()) applyPalette(map, readPalette()); else map.once('load', () => applyPalette(map, readPalette())); };
  window.addEventListener('opus:theme', onTheme);

  // Missing third-party tiles should not break the map. Log once and continue.
  let warned = false;
  map.on('error', (e) => {
    if (!warned) { warned = true; console.warn('Map tile source unavailable; showing base layers only.', e.error?.message); }
  });

  // ---- Data by level: Country → Region → Metro → City/Suburb (see lib/world-geo) ----
  let data = initial;
  let level: GeoLevel = levelForZoom(map.getZoom());
  const groups = new Map<string, Aggregate>();
  function toGeo(): GeoJSON.FeatureCollection {
    groups.clear();
    if (level === 'place') {
      return {
        type: 'FeatureCollection',
        features: placePoints(data).map((p) => ({
          type: 'Feature', properties: { id: p.id, kind: p.kind, approx: p.approx, n: 1 }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        })),
      };
    }
    const aggs = aggregate(data, level);
    for (const a of aggs) groups.set(a.key, a);
    return {
      type: 'FeatureCollection',
      features: aggs.map((a) => ({ type: 'Feature', properties: { agg: a.key, n: a.count }, geometry: { type: 'Point', coordinates: [a.lng, a.lat] } })),
    };
  }

  await new Promise<void>((res) => map.on('load', () => res()));
  if (earth) {
    // The same names as the homepage Earth, while the Earth imagery is showing.
    // Shown on the near side only: toward the edge of the planet names would pile up, so they step back there.
    const R = Math.PI / 180;
    const names = GLOBE_LABELS.map((l) => {
      const el = globeLabelEl(l);
      new maplibregl.Marker({ element: el, opacityWhenCovered: '0' }).setLngLat([l.lng, l.lat]).addTo(map);
      // A label is drawing, not a control: MapLibre gives every marker role=button and a name, which says otherwise.
      el.removeAttribute('role'); el.removeAttribute('aria-label'); el.setAttribute('aria-hidden', 'true');
      return { l, inner: el };
    });
    const hit = (a: DOMRect, b: DOMRect, pad: number) => a.left < b.right + pad && a.right + pad > b.left && a.top < b.bottom + pad && a.bottom + pad > b.top;
    const placeNames = () => {
      const off = map.getZoom() > 3.3;
      map.getContainer().classList.toggle('labels-off', off);
      if (off) return;
      const c = map.getCenter();
      const reach = map.getZoom() < 2.2 ? 0.42 : 0.2; // cosine of the furthest angle from the centre that still shows
      // Member markers always win; then names in order (continents, oceans, cities), each only where there is room.
      const taken = [...map.getContainer().querySelectorAll<HTMLElement>('.maplibregl-marker:not(.gl-label):not(.lm), .wm-place span, .lm__m')].map((m) => m.getBoundingClientRect());
      for (const { l, inner } of names) {
        const cos = Math.sin(l.lat * R) * Math.sin(c.lat * R) + Math.cos(l.lat * R) * Math.cos(c.lat * R) * Math.cos((l.lng - c.lng) * R);
        const r = inner.getBoundingClientRect();
        const far = cos < reach || taken.some((t) => hit(r, t, 4));
        inner.classList.toggle('is-far', far);
        if (!far) taken.push(r);
      }
    };
    // placeNames reads every marker's box (a forced layout), so while the map moves it runs at most every 150 ms
    // instead of every frame; it always runs once the map comes to rest.
    let namesRaf = 0, namesAt = 0;
    const queueNames = () => { if (!namesRaf) namesRaf = requestAnimationFrame(() => { namesRaf = 0; namesAt = performance.now(); placeNames(); }); };
    const moveNames = () => { if (performance.now() - namesAt > 150) queueNames(); };
    map.on('move', moveNames); map.on('moveend', queueNames); map.on('idle', queueNames); queueNames();
    // The Earth from space, under the street map, handing over to it before the imagery could soften.
    map.addSource('earth', { type: 'canvas', canvas: earth.canvas, coordinates: EARTH_COORDS, animate: false });
    map.addLayer({ id: 'earth', type: 'raster', source: 'earth',
      paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 0, 1, 3.1, 1, 3.9, 0], 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'omt-water');
  }
  // Keep the night side where it really is: repaint the Earth every five minutes.
  const sunTimer = earth ? setInterval(() => {
    earth.paint();
    const src = map.getSource('earth') as maplibregl.CanvasSource | undefined;
    if (src) { src.play(); requestAnimationFrame(() => src.pause()); }
  }, 5 * 60_000) : 0;

  // Groups that would overlap on screen merge into one count (summed), then split as you zoom in.
  map.addSource('listings', {
    type: 'geojson', data: toGeo(), cluster: true, clusterRadius: 46, clusterMaxZoom: 13,
    clusterProperties: { n: ['+', ['get', 'n']] },
  });
  // Invisible layer so querySourceFeatures has something to read; markers are HTML for full styling control.
  map.addLayer({ id: 'listings-hit', type: 'circle', source: 'listings', paint: { 'circle-radius': 0, 'circle-opacity': 0 } });

  // Territory: drawn by the map itself (not HTML), so a thousand cities cost one layer. It starts faint and fills
  // as a city passes score milestones; the glow is the same accent as the ring around the city in view.
  const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--c-accent').trim() || '#a9c7ec';
  map.addSource('territory', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'territory', type: 'circle', source: 'territory', paint: {
    'circle-color': accent(), 'circle-blur': 0.55, 'circle-pitch-alignment': 'map',
    // Fullest seen from far away, where the map is the story; close in it steps back behind the streets.
    'circle-opacity': ['interpolate', ['linear'], ['zoom'], 5, ['min', 0.6, ['+', 0.18, ['*', 0.045, ['get', 'level']]]], 10, ['min', 0.3, ['+', 0.09, ['*', 0.022, ['get', 'level']]]]],
    'circle-radius': ['interpolate', ['exponential', 1.5], ['zoom'], 1, ['+', 6, ['get', 'level']], 5, ['+', 20, ['*', 3, ['get', 'level']]], 8, 56, 11, 96, 14, 180],
  } });
  const onTerritoryTheme = () => { if (map.getLayer('territory')) map.setPaintProperty('territory', 'circle-color', accent()); };
  window.addEventListener('opus:theme', onTerritoryTheme);

  // ---- MapMarker: HTML markers for listings, groups and clusters ----
  const markers = new Map<string, maplibregl.Marker>();
  let onScreen = new Map<string, maplibregl.Marker>();
  let active: string | null = null;
  let hover: string | null = null;
  const size = (n: number) => String(Math.round(Math.min(54, 28 + Math.sqrt(n) * 3.6)));

  type SrcFeature = ReturnType<typeof map.querySourceFeatures>[number];
  function makeEl(f: SrcFeature): HTMLElement {
    const p = f.properties as Record<string, unknown>;
    const btn = document.createElement('button');
    btn.type = 'button';
    const at = (f.geometry as GeoJSON.Point).coordinates as [number, number];
    if (p.cluster) {
      const n = Number(p.n ?? p.point_count);
      btn.className = 'wm wm--cluster';
      btn.style.setProperty('--s', size(n));
      btn.innerHTML = '<span>' + n + '</span>';
      btn.setAttribute('aria-label', n + ' members here. Zoom in');
      btn.addEventListener('click', async (e) => {
        e.stopPropagation(); stop();
        const src = map.getSource('listings') as GeoJSONSource;
        const z = await src.getClusterExpansionZoom(Number(p.cluster_id));
        map.easeTo({ center: at, zoom: Math.min(z + 0.4, 16), duration: dur(700) });
        cb.onGroup?.(null);
      });
    } else if (p.agg) {
      const a = groups.get(String(p.agg))!;
      btn.className = 'wm wm--agg wm--' + a.level;
      btn.dataset.agg = a.key;
      btn.style.setProperty('--s', size(a.count));
      btn.innerHTML = '<span>' + a.count + '</span><em>' + a.name.replace(/[&<>"]/g, '') + '</em>';
      btn.setAttribute('aria-label', a.count + ' in ' + a.name + '. Show them');
      btn.addEventListener('click', (e) => {
        e.stopPropagation(); stop();
        const [w, s, ea, n] = a.bounds;
        const z = nextZoom(a.level);
        if (ea - w < 0.05 && n - s < 0.05) map.flyTo({ center: [a.lng, a.lat], zoom: z, duration: dur(900), essential: true });
        else map.fitBounds([[w, s], [ea, n]], { padding: 90, maxZoom: z, duration: dur(900) });
        cb.onGroup?.(a.name);
      });
    } else {
      btn.className = 'wm wm--' + p.kind + (p.approx ? ' wm--approx' : '');
      btn.dataset.id = String(p.id);
      btn.setAttribute('aria-label', 'Show listing ' + p.id);
      btn.innerHTML = '<i></i>';
      btn.addEventListener('click', (e) => { e.stopPropagation(); stop(); cb.onSelect(String(p.id)); });
    }
    return btn;
  }

  // DOM markers are bounded: only what is on screen (with a margin), and never more than MAX_MARKERS at once.
  // Clusters keep the count low down to street level; this guards a very dense city at the closest zoom.
  const MAX_MARKERS = 300;
  function renderMarkers() {
    const next = new Map<string, maplibregl.Marker>();
    const b = map.getBounds();
    const padLng = (b.getEast() - b.getWest()) * 0.15, padLat = (b.getNorth() - b.getSouth()) * 0.15;
    const near = (c: [number, number]) => level === 'country' || (c[0] >= b.getWest() - padLng && c[0] <= b.getEast() + padLng && c[1] >= b.getSouth() - padLat && c[1] <= b.getNorth() + padLat);
    for (const f of map.querySourceFeatures('listings')) {
      if (next.size >= MAX_MARKERS) break;
      const p = f.properties as Record<string, unknown>;
      if (!near((f.geometry as GeoJSON.Point).coordinates as [number, number])) continue;
      const key = p.cluster ? 'c' + p.cluster_id + ':' + p.n : p.agg ? String(p.agg) : String(p.id);
      if (next.has(key)) continue;
      // Right after a level change the source can still return the previous level's features for a frame.
      if (p.agg && !groups.has(String(p.agg))) continue;
      if (!p.cluster && !p.agg && level !== 'place') continue;
      let m = markers.get(key);
      if (!m) {
        m = new maplibregl.Marker({ element: makeEl(f) }).setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number]);
        markers.set(key, m);
      }
      next.set(key, m);
      if (!onScreen.has(key)) m.addTo(map);
    }
    for (const [k, m] of onScreen) if (!next.has(k)) m.remove();
    onScreen = next;
    paintStates();
  }

  /** The selected or hovered listing lights up its own marker, or the group that holds it. */
  function paintStates() {
    for (const [k, m] of onScreen) {
      const e = m.getElement();
      const g = groups.get(k);
      e.classList.toggle('is-active', g ? !!active && g.ids.includes(active) : k === active);
      e.classList.toggle('is-hover', g ? !!hover && g.ids.includes(hover) : k === hover);
    }
  }

  function refreshData() {
    (map.getSource('listings') as GeoJSONSource).setData(toGeo());
    for (const m of onScreen.values()) m.remove();
    onScreen.clear(); markers.clear();
  }

  let raf = 0;
  // Throttle (not debounce): during continuous animation a debounce would never fire.
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderMarkers(); }); };
  map.on('render', () => { if (map.isSourceLoaded('listings')) schedule(); });
  map.on('zoom', () => { const l = levelForZoom(map.getZoom()); if (l !== level) { level = l; refreshData(); } });
  map.on('moveend', () => cb.onMove());

  // Slow idle spin on the globe until the visitor touches the map (first visit only, never when restoring a view).
  let spinning = !reduce && !opts.camera;
  const spin = () => {
    if (!spinning || map.getZoom() > 2.6) return;
    const c = map.getCenter();
    map.easeTo({ center: [c.lng + 4, c.lat], duration: 1000, easing: (t) => t });
  };
  map.on('moveend', () => spinning && spin());
  const stop = () => { spinning = false; };
  const onMotionChange = () => { if (motion() !== 'fluid') stop(); };
  window.addEventListener('opus:motion', onMotionChange);
  ['mousedown', 'touchstart', 'wheel', 'dragstart'].forEach((ev) => map.on(ev as 'mousedown', stop));
  spin();

  let place: maplibregl.Marker | null = null;
  let cityCard: maplibregl.Marker | null = null;
  let cityPins: maplibregl.Marker[] = [];
  // Every move after the entrance frames the visible map: the part not covered by the floating directory card
  // (desktop Map view) or the bottom sheet (phones). Passing this on each
  // move also drops the homepage framing, which an interrupted release() would otherwise leave behind.
  const base = () => { const i = opts.inset?.(); return { top: 0, left: i?.left ?? 0, right: 0, bottom: i?.bottom ?? opts.padBottom ?? 0 }; };

  let partyMarkers: maplibregl.Marker[] = [];
  let liveMarkers: maplibregl.Marker[] = [];
  let liveList: LivePin[] = [], liveOpen: (cityId: string) => void = () => undefined, liveKey = '';
  // One pin per city, and cities that sit on top of each other at this zoom share one pin with the sum, so the map
  // stays readable from the whole globe down to the street. The busiest city of a shared pin is the one it opens.
  function drawLive() {
    const groups: { c: LivePin; x: number; y: number; n: number }[] = [];
    for (const c of liveList) {
      const pt = map.project([c.lng, c.lat]);
      const g = groups.find((o) => Math.hypot(o.x - pt.x, o.y - pt.y) < 64);
      if (g) g.n += c.n; else groups.push({ c, x: pt.x, y: pt.y, n: c.n });
    }
    const key = groups.map((g) => g.c.id + ':' + g.n).join('|');
    if (key === liveKey && liveMarkers.length === groups.length) return;
    liveKey = key;
    for (const m of liveMarkers) m.remove();
    liveMarkers = groups.map(({ c, n }) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'wm-live';
      b.setAttribute('aria-label', `${n.toLocaleString()} live ${n === 1 ? 'session' : 'sessions'} ${n === c.n ? 'in' : 'around'} ${c.name}`);
      const dot = document.createElement('i'), word = document.createElement('b'), num = document.createElement('span');
      word.textContent = 'Live'; num.textContent = liveCount(n); b.append(dot, word, num);
      b.addEventListener('click', (e) => { e.stopPropagation(); liveOpen(c.id); });
      return new maplibregl.Marker({ element: b, anchor: 'bottom', offset: [0, -16] }).setLngLat([c.lng, c.lat]).addTo(map);
    });
  }
  map.on('zoomend', () => { if (liveList.length) drawLive(); });
  const landmark = mountLandmark(map, { inset: opts.inset, ...opts.landmark });
  return {
    landmark,
    setData(ls) { data = ls; refreshData(); },
    flyToCity(lat, lng) {
      stop();
      // Settled = the move that ends at the city, not an earlier move this fly interrupted.
      const settled = new Promise<void>((res) => {
        const done = () => { map.off('moveend', check); clearTimeout(t); res(); };
        const check = () => { if (map.getZoom() > 9.9) done(); };
        const t = setTimeout(done, 9000);
        map.on('moveend', check);
      });
      // Fluid: a flight whose length follows the distance travelled. Reduced: a short direct move. Off: a cut.
      const m = motion();
      if (m === 'fluid') map.flyTo({ center: [lng, lat], padding: base(), zoom: 10.2, speed: 1.1, curve: 1.6, essential: true });
      else map.easeTo({ center: [lng, lat], padding: base(), zoom: 10.2, duration: m === 'off' ? 0 : 400, essential: true });
      return settled;
    },
    flyToListing(l) { stop(); map.flyTo({ center: [l.location.lng, l.location.lat], padding: base(), zoom: Math.max(map.getZoom(), l.location.precision === 'approximate' ? 11 : 12.5), duration: dur(900) }); },
    ensureVisible(l) {
      if (!hasPoint(l) || l.onMap === false) return;
      if (map.getBounds().contains([l.location.lng, l.location.lat])) return;
      stop(); map.easeTo({ center: [l.location.lng, l.location.lat], padding: base(), duration: dur(700) });
    },
    setActive(id) { active = id; paintStates(); },
    setHover(id) { hover = id; paintStates(); },
    setParties(list) {
      for (const m of partyMarkers) m.remove();
      partyMarkers = list.map((p, i) => {
        const a = document.createElement('a');
        a.className = 'wm-party' + (p.live ? ' wm-party--live' : '');
        a.href = p.href;
        a.setAttribute('aria-label', `${p.live ? 'Live now' : p.label}: ${p.title}, listening party hosted by ${p.host}`);
        const safe = (t: string) => t.replace(/[&<>"]/g, '');
        a.innerHTML = '<i></i><span><b>' + safe(p.live ? 'Live now' : p.label) + '</b>' + safe(p.title) + '</span>';
        // Several parties in one city fan out a little so each can be tapped.
        const same = list.slice(0, i).filter((q) => q.lat === p.lat && q.lng === p.lng).length;
        return new maplibregl.Marker({ element: a, anchor: 'bottom', offset: [same * 14, -same * 30] }).setLngLat([p.lng, p.lat]).addTo(map);
      });
    },
    setTerritory(list) {
      (map.getSource('territory') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: list.map((c) => (
        { type: 'Feature', geometry: { type: 'Point', coordinates: [c.lng, c.lat] }, properties: { level: c.level } })) });
    },
    setLive(list, onOpen) {
      liveList = [...list].sort((x, y) => y.n - x.n).slice(0, 400);
      liveOpen = onOpen;
      drawLive();
    },
    setPlace(p) {
      place?.remove(); place = null;
      if (!p) return;
      const pe = document.createElement('div');
      pe.className = 'wm-place';
      pe.setAttribute('aria-hidden', 'true');
      pe.innerHTML = '<i></i><span>' + p.name.replace(/[&<>"]/g, '') + '</span>';
      place = new maplibregl.Marker({ element: pe }).setLngLat([p.lng, p.lat]).addTo(map);
    },
    setCityPins(list) {
      for (const m of cityPins) m.remove();
      const safe = (t: string) => t.replace(/[&<>"]/g, '');
      cityPins = list.map((p) => {
        const a = document.createElement('a');
        a.className = 'wm-party wm-party--pin' + (p.live ? ' wm-party--live' : '');
        a.href = p.href;
        if (/^https?:/.test(p.href)) { a.target = '_blank'; a.rel = 'noopener'; }
        a.setAttribute('aria-label', `${p.live ? 'Live now' : p.label}: ${p.title}`);
        a.innerHTML = '<i></i><span><b>' + safe(p.live ? 'Live · ' + p.label : p.label) + '</b>' + safe(p.title) + '</span>';
        return new maplibregl.Marker({ element: a, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(map);
      });
    },
    setCityCard(el, p) {
      cityCard?.remove(); cityCard = null;
      if (!el || !p) return;
      const box = document.createElement('div');
      box.className = 'wm-city';
      box.append(el);
      for (const ev of ['mousedown', 'touchstart', 'dblclick', 'wheel'] as const) box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
      cityCard = new maplibregl.Marker({ element: box, anchor: 'bottom', offset: [0, -58] }).setLngLat([p.lng, p.lat]).addTo(map);
    },
    resetView() { stop(); map.flyTo({ padding: base(), zoom: homeZoom(), duration: dur(1100), essential: true }); },
    frameRadius(lat, lng, km) {
      stop();
      const dLat = km / 111, dLng = km / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
      map.fitBounds([[lng - dLng, lat - dLat], [lng + dLng, lat + dLat]], { padding: base(), duration: dur(900), essential: true });
    },
    zoomTo(lat, lng, zoom) { stop(); map.flyTo({ center: [lng, lat], zoom, padding: base(), duration: dur(1100), essential: true }); },
    zoomOut() { stop(); map.easeTo({ zoom: Math.max(homeZoom(), map.getZoom() - 3), duration: dur(800) }); },
    getCenter: () => { const c = map.getCenter(); return { lat: c.lat, lng: c.lng }; },
    getBounds: () => map.getBounds(),
    getZoom: () => map.getZoom(),
    getCamera: () => { const c = map.getCenter(); return { center: [c.lng, c.lat], zoom: map.getZoom() }; },
    resize: () => { map.resize(); map.setMinZoom(homeZoom()); },
    reframe() {
      const p = base(), c = map.getPadding();
      if (p.left === c.left && p.bottom === c.bottom && !c.top && !c.right) return;
      map.easeTo({ padding: p, duration: dur(450) });
    },
    release(worldwide) {
      const padding = base();
      // Worldwide: settle back to the whole globe and let it turn. Otherwise just drop the handoff framing.
      map.easeTo({ padding, ...(worldwide ? { zoom: Math.min(map.getZoom(), el.clientWidth < 700 ? 1.3 : Math.max(homeZoom(), 2.3)) } : {}), duration: dur(1100) });
      if (worldwide && !reduce) spinning = true; // the moveend handler starts the spin
    },
    ready: () => firstIdle,
    destroy() { landmark.destroy(); clearInterval(sunTimer); window.removeEventListener('opus:theme', onTheme); window.removeEventListener('opus:theme', onTerritoryTheme); window.removeEventListener('opus:motion', onMotionChange); stop(); cancelAnimationFrame(raf); place?.remove(); for (const m of partyMarkers) m.remove(); for (const m of liveMarkers) m.remove(); for (const m of onScreen.values()) m.remove(); map.remove(); },
  };
}
