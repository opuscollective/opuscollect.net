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
import '@/styles/world-cinema.css';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { hasPoint, type Listing } from '@/types/directory';
import { sunAt, sunlight, dayAmount } from '@/lib/sun';
import { GLOBE_LABELS, globeLabelEl } from '@/data/globe-labels';
import { ARRIVE, DOCK_ZOOM, EARTH_ZOOM, LEAN, builtLayers, type BuiltPalette, cityLight, earthOpacity, tilesAround } from '@/lib/world-city';
import { NAME, vectorLayers, type MapPalette } from '@/lib/map-vector';
import { mountGround } from './world-ground';
import { mountLandmark, type LandmarkOpts } from './world-landmark';
import { aggregate, atStreets, levelForZoom, whoIsHere, type Aggregate, type GeoLevel } from '@/lib/world-geo';

const OFM = 'https://tiles.openfreemap.org';

/** Map colours come from the theme tokens (--map-* in styles/tokens.css), so the map follows Light and Dark. */
type Palette = MapPalette & BuiltPalette;
const KEYS = { bg: 'bg', land: 'land', water: 'water', river: 'river', wood: 'wood', grass: 'grass', sand: 'sand', park: 'park', urban: 'urban', building: 'building', road: 'road', roadMid: 'road-mid', roadMajor: 'road-major', rail: 'rail', border: 'border', built: 'built', tower: 'tower', shade: 'shade', label: 'label', labelStrong: 'label-strong', labelWater: 'label-water', halo: 'land' } as const;
function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries(KEYS).map(([k, token]) => [k, cs.getPropertyValue('--map-' + token).trim() || '#808080'])) as unknown as Palette;
}

/**
 * The Earth from space, the same picture as the homepage globe: NASA Blue Marble where the sun is up,
 * city lights where it is night, with the same soft twilight band. Painted once into a canvas in Web Mercator
 * (the night side is a low-resolution mask, scaled up, so the edge stays soft) and repainted every few minutes.
 * The imagery is 4096 px around the Earth, so it is shown only while it is sharp (to zoom ~3) and then hands
 * over to the street map, which is sharp at every zoom.
 */
const EARTH_COORDS: [[number, number], [number, number], [number, number], [number, number]] = [[-180, 85.0511], [180, 85.0511], [180, -85.0511], [-180, -85.0511]];
/** Country outlines, read once a visit: they never change. */
let outlines: Promise<GeoJSON.FeatureCollection> | null = null;
let warm: Promise<Awaited<ReturnType<typeof earthCanvas>> | null> | null = null;
/**
 * Everything the map needs that does not depend on who is on it. The page calls this as soon as it knows there will be a
 * map, so the Earth is on its way while the directory is still being read; the map then finds it here.
 */
export function warmWorldMap(small: boolean) {
  outlines ??= fetch('/data/countries-50m.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then((t: Topology) => feature(t, t.objects.countries as GeometryCollection) as unknown as GeoJSON.FeatureCollection).catch((e) => { outlines = null; throw e; });
  // Phones get the 2048 px Earth: a 4096 px canvas is near the limit some phone browsers allow.
  const earth = (warm ??= earthCanvas(small ? 2048 : 4096).catch((err) => { console.warn('Earth imagery unavailable; showing the plain map.', err); return null; }));
  outlines.catch(() => undefined);
  return { countries: outlines, /** One canvas belongs to one map. */ take: () => { warm = null; return earth; } };
}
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

/** The sheet of imagery ends at 85 degrees, so the ground shows at the poles. From space that ground is the Earth's own
 *  (polar night, or ice under the sun), never the page; it hands over to the street map's water with the imagery. Close in
 *  it is land: the street map draws every sea and river itself, and the country outlines are too coarse for a shore
 *  (half of Manhattan stood in blue). */
const ground = (C: Palette): maplibregl.ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], 3.1, sunlight(88, 0, sunAt(new Date())) > 0 ? '#c8d2d9' : '#06080d', 3.9, C.water, 7, C.water, 8.5, C.land] as maplibregl.ExpressionSpecification;

const isLight = () => { const t = document.documentElement.dataset.theme; return t === 'light' || (t !== 'dark' && matchMedia('(prefers-color-scheme: light)').matches); };

/** Repaints an existing map in the current theme, keeping its data, markers and camera. */
function applyPalette(map: maplibregl.Map, C: Palette) {
  map.setPaintProperty('bg', 'background-color', ground(C)); map.setPaintProperty('land', 'fill-color', C.land);
  for (const l of vectorLayers(C)) if (map.getLayer(l.id)) for (const [k, v] of Object.entries(l.paint ?? {})) if (k.endsWith('color')) map.setPaintProperty(l.id, k as 'fill-color', v);
  for (const l of builtLayers(C, isLight())) if (map.getLayer(l.id)) for (const [k, v] of Object.entries(l.paint ?? {})) if (/color$|opacity$/.test(k)) map.setPaintProperty(l.id, k as 'fill-color', v);
  if (map.getLayer('earth')) map.setPaintProperty('earth', 'raster-opacity', earthOpacity(isLight()));
  map.setLight(cityLight(isLight())); map.setSky(sky(C));
}

function buildStyle(countries: GeoJSON.FeatureCollection): StyleSpecification {
  const C = readPalette();
  return {
    version: 8,
    // A globe from space, flat by the time a city is near: past about zoom 11 MapLibre's globe drops tiles at the edge of the screen.
    projection: { type: ['interpolate', ['linear'], ['zoom'], 8.5, 'vertical-perspective', 10, 'mercator'] },
    // Lights the atmosphere around the globe, so it has the same blue rim as the homepage Earth, and a city's buildings.
    light: cityLight(isLight()),
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sky: sky(C),
    sources: {
      countries: { type: 'geojson', data: countries },
      omt: { type: 'vector', url: `${OFM}/planet`, attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': ground(C) } },
      { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': C.land } },
      // Streets, water, green and names, from zoom 4 down (src/lib/map-vector.ts).
      ...vectorLayers(C),
    ],
  };
}

export interface Camera { center: [number, number]; zoom: number }

export interface WorldMapApi {
  setData(listings: Listing[]): void;
  /** Resolves when the camera has settled on the city (or after a few seconds at most). */
  flyToCity(lat: number, lng: number): Promise<void>;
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
export interface PartyPin { id: string; href: string; title: string; host: string; live: boolean; label: string; lat: number; lng: number }

export interface MapCallbacks {
  onSelect: (id: string) => void;
  /** The camera came to rest. `byHand`: a person moved it (never the slow turn of the globe, or a flight Opus started). */
  onMove: (byHand: boolean) => void;
  /** One city's marker was opened. */
  onCity: (p: { name: string; lat: number; lng: number }) => void;
  /** A marker holding several cities was opened: the map goes closer, the list stays. */
  onGroup?: () => void;
}

export async function mountWorldMap(
  el: HTMLElement,
  initial: Listing[],
  cb: MapCallbacks,
  opts: { padBottom?: number; inset?: () => { left: number; bottom: number }; camera?: Camera | null; pad?: { top: number; bottom: number; left?: number; right?: number }; landmark?: LandmarkOpts } = {},
): Promise<WorldMapApi> {
  // A phone is a phone by its window: in Split the map is a narrow column on a large screen.
  const small = matchMedia('(max-width: 860px)').matches, things = warmWorldMap(small), earthP = things.take(), countries = await things.countries;
  const reduce = motion() !== 'fluid';
  // The Earth fills the part of the map that can be seen (Bogo 2027-01-01: more presence): nearly its shorter side, never
  // past what the imagery shows sharply. 313 px is how wide the globe is drawn at zoom 1 from this latitude.
  const homeZoom = () => {
    const i = opts.inset?.(), w = el.clientWidth - (i?.left ?? 0), h = el.clientHeight - (i?.bottom ?? 0);
    if (w < 120 || h < 120) return 1;
    return Math.max(0.6, Math.min(2.85, 1 + Math.log2((Math.min(w, h) * (el.clientWidth < 700 ? 0.94 : 0.95)) / 313)));
  };
  let home = homeZoom();
  /** The visible part changed: a globe that was whole stays whole, at its new size. */
  const atHome = () => Math.abs(map.getZoom() - home) < 0.06;
  const rehome = () => { const was = atHome(); home = homeZoom(); map.setMinZoom(Math.min(home, map.getZoom())); return was; };

  const map = new maplibregl.Map({
    container: el,
    style: buildStyle(countries),
    center: opts.camera?.center ?? [-40, 28],
    zoom: opts.camera?.zoom ?? home,
    // The opening view is as far out as World goes (Bogo 2026-11-24): the Earth never shrinks to a dot.
    minZoom: Math.min(home, opts.camera?.zoom ?? home),
    maxZoom: 17,
    attributionControl: false,
    renderWorldCopies: false,
    // Past two, a screen shows no more of a map and pays for every pixel of it while it moves.
    pixelRatio: Math.min(devicePixelRatio, 2),
  });
  // On a phone the credits have the left side, so opening or folding them never moves the switch on the right.
  map.addControl(new maplibregl.AttributionControl({ compact: true }), small ? 'bottom-left' : 'bottom-right');
  // On phones the bottom sheet covers the lower edge; centre the globe in the visible area.
  if (opts.padBottom) map.setPadding({ top: 0, left: 0, right: 0, bottom: opts.padBottom });
  // Coming from the homepage: the globe sits exactly where the homepage camera left it (see world-entry.ts).
  if (opts.pad) map.setPadding({ top: opts.pad.top, left: opts.pad.left ?? 0, right: opts.pad.right ?? 0, bottom: (opts.padBottom ?? 0) + opts.pad.bottom });
  const firstIdle = new Promise<void>((res) => map.once('idle', () => res()));
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  let ground: ReturnType<typeof mountGround> | null = null;
  let styled = false;
  const repaint = () => { const C = readPalette(); applyPalette(map, C); ground?.recolor(C); };
  const onTheme = () => { if (styled) repaint(); };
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
  /** At street level whoever is known by their city alone leaves the map (`atStreets`): a mark on a street would read as an address. */
  let docked = map.getZoom() >= DOCK_ZOOM, away: Aggregate[] = [];
  function toGeo(): GeoJSON.FeatureCollection {
    groups.clear();
    const near = docked ? atStreets(data) : null, aggs = near ? near.stays : aggregate(data, level);
    away = near?.away ?? [];
    for (const a of aggs) groups.set(a.key, a);
    return {
      type: 'FeatureCollection',
      features: aggs.map((a) => ({ type: 'Feature', properties: { agg: a.key, ks: a.key + '\n' }, geometry: { type: 'Point', coordinates: [a.lng, a.lat] } })),
    };
  }

  // The style is Opus's own, so the map is ready as soon as it is read: nobody waits for a tile service to see the Earth or the people.
  const [earth] = await Promise.all([earthP, new Promise<void>((res) => map.once('style.load', () => res()))]);
  styled = true;
  ground = mountGround(map, 'omt-water', readPalette);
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
      paint: { 'raster-opacity': earthOpacity(isLight()), 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'omt-water');
  }
  // A city stands up as someone comes close (world-city.ts): shadows on the ground, then the buildings, under the names.
  for (const l of builtLayers(readPalette(), isLight())) map.addLayer(l, 'borders');
  repaint(); // the theme may have changed while the pictures were on their way
  const overEarth = () => el.classList.toggle('is-plain', map.getZoom() >= EARTH_ZOOM);
  map.on('zoom', overEarth); overEarth();
  // The credits open by themselves, then fold to their button on a small screen, where they would stand over the city.
  // They open again when the map's first streets bring their own, so each opening that was not a press folds too.
  const credits = small ? el.querySelector<HTMLDetailsElement>('.maplibregl-ctrl-attrib') : null;
  if (credits) {
    let fold = 0, pressed = false;
    credits.addEventListener('click', () => { pressed = true; clearTimeout(fold); credits.classList.remove('is-said'); });
    const watch = () => { if (!pressed && !fold && credits.classList.contains('maplibregl-compact-show')) credits.classList.add('is-said'), fold = window.setTimeout(() => { fold = 0; if (!pressed) { credits.classList.remove('maplibregl-compact-show', 'is-said'); credits.open = false; } }, 5000); };
    new MutationObserver(watch).observe(credits, { attributes: true, attributeFilter: ['class'] }); watch();
  }
  // 3D leans the map, 2D puts it back: seen from above, north up. Two fingers, or the right button and a drag, do it too.
  const tilt = document.createElement('button'); tilt.type = 'button'; tilt.className = 'wtilt'; tilt.hidden = true;
  const leaning = () => Math.abs(map.getBearing()) > 0.5 || map.getPitch() > 1;
  const view = () => {
    const on = leaning(), t = on ? '2D' : '3D'; tilt.hidden = !on && map.getZoom() <= 9;
    if (tilt.textContent !== t) { tilt.textContent = t; tilt.setAttribute('aria-label', on ? 'Back to north, seen from above' : 'See the city in 3D'); }
  };
  tilt.addEventListener('click', () => {
    stop(); falling = 0;
    map.easeTo({ ...(leaning() ? { pitch: 0, bearing: 0 } : { pitch: LEAN.view(phone()) }), duration: dur(600), essential: true });
  });
  const tiltBox = document.createElement('div'); tiltBox.className = 'maplibregl-ctrl wtilt-box'; tiltBox.append(tilt);
  map.addControl({ onAdd: () => tiltBox, onRemove: () => tiltBox.remove() }, 'bottom-right');
  map.on('rotate', view); map.on('pitch', view); map.on('zoomend', view); view();
  // A device that cannot keep up gives up the costly parts for this visit (standing buildings, extra pixels), never the map.
  // Only frames with every tile in count: loading is not slowness.
  let last = 0, slow = 0, seen = 0, eased = false;
  map.on('movestart', () => { last = 0; });
  map.on('render', () => {
    if (eased || !map.isMoving()) return;
    const now = performance.now(), gap = now - last; last = now;
    if (gap > 400 || !map.areTilesLoaded()) return;
    seen++; if (gap > 34) slow++;
    if (seen < 90) return;
    if (slow > 50) { eased = true; map.setPixelRatio(Math.min(devicePixelRatio, 1.25)); for (const l of builtLayers(readPalette(), isLight())) map.setLayoutProperty(l.id, 'visibility', 'none'); }
    seen = slow = 0;
  });
  /** The streets a flight will land on. A device that asked for less is left alone. */
  const ahead = (lat: number, lng: number) => {
    const n = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
    const t = (map.getSource('omt') as maplibregl.VectorTileSource | undefined)?.tiles?.[0];
    if (!t || n.connection?.saveData || /2g$/.test(n.connection?.effectiveType ?? '')) return;
    for (const k of tilesAround(lat, lng, Math.floor(ARRIVE))) { const [z, x, y] = k.split('/') as [string, string, string]; void fetch(t.replace('{z}', z).replace('{x}', x).replace('{y}', y)).then((r) => r.arrayBuffer()).catch(() => undefined); }
  };
  // Keep the night side where it really is: repaint the Earth every five minutes.
  const sunTimer = earth ? setInterval(() => {
    earth.paint();
    const src = map.getSource('earth') as maplibregl.CanvasSource | undefined;
    if (src) { src.play(); requestAnimationFrame(() => src.pause()); }
  }, 5 * 60_000) : 0;

  // Groups that would overlap on screen merge into one count (summed), then split as you zoom in.
  map.addSource('listings', {
  // A group is three faces and a number, about 95px wide: cities closer than that are one group (the globe's edge brings them closer still).
    type: 'geojson', data: toGeo(), cluster: true, clusterRadius: 100, clusterMaxZoom: 13,
    clusterProperties: { ks: ['concat', ['get', 'ks']] },
  });
  // Invisible layer so querySourceFeatures has something to read; markers are HTML for full styling control.
  map.addLayer({ id: 'listings-hit', type: 'circle', source: 'listings', paint: { 'circle-radius': 0, 'circle-opacity': 0 } });
  // Keeps the map's own names out from under people: an unseen word the size of a group, placed before every other name.
  map.addLayer({ id: 'listings-room', type: 'symbol', source: 'listings', layout: { 'text-field': 'MMMMMM\nMMMMMM\nMMMMMM', 'text-font': ['Noto Sans Regular'], 'text-size': 15, 'text-allow-overlap': true, 'text-line-height': 1.5, 'text-offset': [0, 0.35] }, paint: { 'text-opacity': 0 } });

  // ---- MapMarker: HTML markers for listings, groups and clusters ----
  const markers = new Map<string, maplibregl.Marker>();
  let onScreen = new Map<string, maplibregl.Marker>();
  let active: string | null = null;
  let hover: string | null = null;
  let byId = new Map(data.map((l) => [l.id, l]));
  let placeName = '';
  /** Who each marker on screen stands for, so the chosen or pointed-at person lights up the marker they are in. */
  const held = new Map<string, Set<string>>();
  const attr = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  /**
   * People are the markers (Bogo 2027-01-01): one person is their own picture, several are up to three overlapping pictures
   * and how many they are. A city's people always stand together on the city's own point, at every zoom: nobody is ever
   * given a spot of their own inside it. A place with only studios is a square, so the two never look alike.
   */
  function faces(ids: string[], count: number): string {
    const all = ids.map((id) => byId.get(id)).filter((l): l is Listing => !!l), people = all.filter((l) => l.kind === 'musician');
    const from = people.length ? people : all, pic = (l: Listing) => l.photo ?? (l.kind === 'musician' ? l.art : undefined) ?? '';
    // Only people with a picture stand in a group; when nobody has one yet, one quiet mark speaks for all of them.
    const seen = from.filter((l) => !!pic(l)).sort((a, b) => a.id.localeCompare(b.id)).slice(0, 3), top = seen.length ? seen : from.slice(0, 1);
    return `<span class="wm__f${people.length ? '' : ' wm__f--sq'}">${top.map((l) => `<i${pic(l) ? ` style="background-image:url(&quot;${attr(encodeURI(decodeURI(pic(l))))}&quot;)"` : ' class="is-blank"'}></i>`).join('')}</span>${count > 1 ? `<b>${count.toLocaleString('en-US')}</b>` : ''}`;
  }

  type SrcFeature = ReturnType<typeof map.querySourceFeatures>[number];
  function makeEl(f: SrcFeature, key: string): HTMLElement {
    const p = f.properties as Record<string, unknown>;
    const btn = document.createElement('button');
    btn.type = 'button';
    const at = (f.geometry as GeoJSON.Point).coordinates as [number, number];
    const gs = (p.cluster ? String(p.ks).split('\n') : [String(p.agg)]).map((k) => groups.get(k)).filter((a): a is Aggregate => !!a);
    const ids = gs.flatMap((a) => a.ids);
    held.set(key, new Set(ids));
    btn.className = 'wm wm--g';
    const cities = [...new Map(gs.flatMap((a) => a.cities).map((c) => [c.lat + ',' + c.lng, c])).values()];
    const people = ids.some((id) => byId.get(id)?.kind === 'musician');
    const n = gs.reduce((t, a) => t + (people && !a.people ? 0 : a.count), 0);
    const only = ids.length === 1 && n < 2 ? byId.get(ids[0]!) : undefined, one = gs.length === 1 ? gs[0]! : null, city = cities.length === 1 ? cities[0]! : null;
    btn.innerHTML = faces(ids, n) + (!only && (city || one) ? `<em>${attr(city?.name ?? one!.name)}</em>` : '');
    if (only) {
      btn.dataset.id = only.id;
      btn.setAttribute('aria-label', `${only.name}, ${only.location.city || only.location.region || ''}. Open preview`);
      btn.addEventListener('click', (e) => { e.stopPropagation(); stop(); cb.onSelect(only.id); });
    } else if (city) {
      const c = city;
      btn.dataset.city = c.name;
      btn.setAttribute('aria-label', `${n} in ${c.name}. Open ${c.name}`);
      btn.addEventListener('click', (e) => { e.stopPropagation(); stop(); cb.onCity(c); });
    } else {
      btn.setAttribute('aria-label', `${n} ${one ? `in ${one.name}` : 'around here'}. Move closer`);
      btn.addEventListener('click', (e) => {
        e.stopPropagation(); stop();
        const w = Math.min(...gs.map((a) => a.bounds[0])), s = Math.min(...gs.map((a) => a.bounds[1])), ea = Math.max(...gs.map((a) => a.bounds[2])), no = Math.max(...gs.map((a) => a.bounds[3]));
        // Closer every time, even when the group already fills the view.
        const fit = map.cameraForBounds([[w, s], [ea, no]], { padding: 90, maxZoom: 9 });
        map.flyTo({ center: fit?.center ?? at, zoom: Math.min(16, Math.max(fit?.zoom ?? 0, map.getZoom() + 1)), padding: base(), duration: dur(900), essential: true });
        cb.onGroup?.();
      });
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
      const key = p.cluster ? 'c:' + p.ks : String(p.agg);
      if (next.has(key)) continue;
      // Right after a level change the source can still return the previous level's features for a frame.
      if (!(p.cluster ? String(p.ks).split('\n') : [String(p.agg)]).some((k) => groups.has(k))) continue;
      let m = markers.get(key);
      if (!m) {
        m = new maplibregl.Marker({ element: makeEl(f, key) }).setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number]);
        markers.set(key, m);
      }
      next.set(key, m);
      if (!onScreen.has(key)) m.addTo(map);
    }
    const moved = next.size !== onScreen.size || [...next.keys()].some((k) => !onScreen.has(k));
    for (const [k, m] of onScreen) if (!next.has(k)) m.remove();
    onScreen = next;
    paintStates();
    if (moved && liveList.length) drawLive();
  }

  /** The selected or hovered listing lights up its own marker, or the group that holds it. */
  function paintStates() {
    for (const [k, m] of onScreen) {
      const e = m.getElement();
      const g = held.get(k);
      e.classList.toggle('is-active', !!active && !!g?.has(active));
      e.classList.toggle('is-hover', !!hover && !!g?.has(hover));
      // The city being looked at is already named by its own ring.
      e.classList.toggle('is-here', !!placeName && e.dataset.city === placeName);
    }
  }

  function refreshData() {
    (map.getSource('listings') as GeoJSONSource).setData(toGeo());
    for (const m of onScreen.values()) m.remove();
    onScreen.clear(); markers.clear(); held.clear(); nameOnce();
  }

  /** A city with a mark of Opus's own is named by it; the map does not say the name a second time underneath. */
  let unsaid = '';
  function nameOnce() {
    const list = docked ? [placeName].filter(Boolean) : [...new Set([...groups.values()].flatMap((a) => (a.people || a.count ? a.cities.map((c) => c.name) : [])).concat(placeName || []))].sort(), key = list.join('|');
    if (key === unsaid) return; unsaid = key;
    for (const l of vectorLayers(readPalette())) if ((l.id === 'omt-place' || l.id === 'omt-city-major') && map.getLayer(l.id) && 'filter' in l)
      map.setFilter(l.id, (list.length ? ['all', l.filter, ['!', ['in', NAME, ['literal', list]]]] : l.filter) as maplibregl.FilterSpecification);
  }
  let raf = 0;
  // Throttle (not debounce): during continuous animation a debounce would never fire.
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderMarkers(); }); };
  map.on('render', () => { if (map.isSourceLoaded('listings')) schedule(); });
  map.on('zoom', () => { const l = levelForZoom(map.getZoom()); const d = map.getZoom() >= DOCK_ZOOM; if (l !== level || d !== docked) { level = l; docked = d; refreshData(); dock(); } });
  // Who is in this city, said once at the foot of the map while the map itself is showing streets.
  const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'wm-dock'; chip.hidden = true;
  let chipFor: { name: string; lat: number; lng: number } | null = null;
  chip.addEventListener('click', () => { if (chipFor) { stop(); cb.onCity(chipFor); } });
  el.append(chip);
  function dock() {
    el.classList.toggle('is-docked', docked);
    const c = map.getCenter(), a = away.map((g) => ({ g, d: c.distanceTo(new maplibregl.LngLat(g.lng, g.lat)) })).filter((x) => x.d < 40_000).sort((x, y) => x.d - y.d)[0]?.g;
    chip.hidden = !a; chipFor = a ? { name: a.cities[0]?.name ?? a.name, lat: a.lat, lng: a.lng } : null;
    if (!a) return;
    const who = whoIsHere(a.people, a.ids.filter((id) => byId.get(id)?.kind === 'studio').length), i = base(); chip.hidden = !who; chip.style.setProperty('--dx', i.left / 2 + 'px'); if (!small) chip.style.bottom = i.bottom + 12 + 'px';
    chip.innerHTML = faces(a.ids, 0) + `<span>${attr(chipFor!.name)}</span><em>${who}</em>`;
    chip.setAttribute('aria-label', `${who} in ${chipFor!.name}. Open ${chipFor!.name}`);
  }
  map.on('moveend', () => { if (docked) dock(); });
  let byHand = false;
  // A wheel does not carry its event the way a drag does, so the wheel itself is the sign.
  map.on('wheel', () => { byHand = true; });
  map.on('move', (e) => { if ((e as { originalEvent?: Event }).originalEvent) byHand = true; });
  map.on('moveend', () => { const h = byHand; byHand = false; cb.onMove(h); seat(); });

  // Slow idle spin on the globe until the visitor touches the map (first visit only, never when restoring a view).
  let spinning = !reduce && !opts.camera;
  // On a phone Sessions covers the whole map: a globe nobody can see doesn't turn, so the tab answers at once.
  const covered = () => matchMedia('(max-width: 960px)').matches && !!el.closest('[data-world]')?.hasAttribute('data-sessions');
  const spin = () => {
    if (!spinning || covered() || map.getZoom() > home + 0.3) return;
    const c = map.getCenter();
    map.easeTo({ center: [c.lng + 4, c.lat], duration: 1000, easing: (t) => t });
  };
  map.on('moveend', () => spinning && spin());
  const stop = () => { spinning = false; };
  /**
   * The city's card stands over its city, or under it where there is no room above, and never across a control: while the
   * map moves it steps aside for one, and takes the free side once the map rests.
   */
  let cardAt = 0;
  const cardHits = () => {
    const c = cityCard?.getElement().getBoundingClientRect(); if (!c) return false;
    return [...(el.parentElement?.querySelectorAll<HTMLElement>('.wsa:not([hidden]), .wtilt:not([hidden]), .maplibregl-ctrl-group, .maplibregl-ctrl-attrib') ?? [])].some((o) => {
      const r = o.getBoundingClientRect(); return r.width > 0 && r.left < c.right + 8 && r.right > c.left - 8 && r.top < c.bottom + 8 && r.bottom > c.top - 8;
    });
  };
  function seat() {
    if (!cityCard) return;
    const e = cityCard.getElement(), box = el.getBoundingClientRect(), h = e.offsetHeight, y = map.project(cityCard.getLngLat()).y;
    const put = (under: boolean) => { e.classList.toggle('is-under', under); cityCard!.setOffset([0, under ? h + 62 : -58]); };
    const free = (top: number) => top >= 8 && top + h <= box.height - 8;
    const sides = [false, true].filter((u) => free(u ? y + 62 : y - 58 - h));
    const good = sides.find((u) => { put(u); return !cardHits(); });
    if (good === undefined) put(false);
    e.classList.toggle('is-aside', good === undefined && cardHits());
  }
  map.on('move', () => { if (cityCard && performance.now() - cardAt > 60) { cardAt = performance.now(); if (cardHits()) cityCard.getElement().classList.add('is-aside'); } });
  /** The flight down to a city under way: a newer move of any kind ends its claim. */
  let falling = 0, falls = 0;
  const phone = () => small;
  const soft = (t: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, t)))) / 2;
  /**
   * From space down to a city, in one move: the Earth turns to face the place while still far off, then comes closer, and
   * the lean rises and levels on the way. (flyTo moves and falls together, so most of the way down was over whatever lay
   * between: an empty sea.) It is one ordinary ease, so a touch or a newer move ends it where it is.
   */
  function descend(lat: number, lng: number, zoom: number, ms: number) {
    const c = map.getCenter(), z = map.getZoom(), p = map.getPitch(), lean = LEAN.fall(phone());
    const east = ((lng - c.lng + 540) % 360) - 180;
    let t = 0;
    const way: NonNullable<typeof map.transformCameraUpdate> = () => {
      const fall = soft((t - 0.1) / 0.9), to = z + (zoom - z) * fall;
      // What is left to turn shrinks with the height too, so on screen the place only ever comes closer to the middle.
      const left = (1 - soft(t / 0.75)) * 2 ** (z - to);
      return { center: new maplibregl.LngLat(c.lng + east * (1 - left), lat + (c.lat - lat) * left), zoom: to, pitch: p * (1 - fall) + lean * Math.sin(Math.PI * fall) };
    };
    map.stop(); map.transformCameraUpdate = way;
    map.once('moveend', () => { if (map.transformCameraUpdate === way) map.transformCameraUpdate = null; });
    map.easeTo({ center: [lng, lat], zoom, pitch: 0, bearing: 0, padding: base(), duration: ms, easing: (k) => (t = k), essential: true });
  }
  const onCover = () => { if (!spinning) return; if (covered()) map.stop(); else spin(); };
  window.addEventListener('opus:sessions-shown', onCover);
  const onMotionChange = () => { if (motion() !== 'fluid') stop(); };
  window.addEventListener('opus:motion', onMotionChange);
  // It also holds still as soon as a pointer is over it: nobody should have to press a marker that is moving away.
  el.addEventListener('pointerenter', () => { if (spinning) { stop(); map.stop(); } });
  ['mousedown', 'touchstart', 'wheel', 'dragstart'].forEach((ev) => map.on(ev as 'mousedown', stop));
  spin(); nameOnce();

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
    // A Live pin stands on the people it belongs to, above their pictures, never across them.
    const on = groups.map((g) => {
      let best: maplibregl.Marker | null = null, d = 72;
      for (const m of onScreen.values()) { const q = map.project(m.getLngLat()), w = Math.hypot(q.x - g.x, q.y - g.y); if (w < d) { d = w; best = m; } }
      return best;
    });
    const at = on.map((m) => m?.getLngLat().toString() ?? '');
    // Seen from space the cities stand close together: the dot and the number are enough there.
    const far = map.getZoom() < 3.4;
    const key = (far ? 'far|' : '') + groups.map((g, i) => g.c.id + ':' + g.n + at[i]).join('|');
    if (key === liveKey && liveMarkers.length === groups.length) return;
    liveKey = key;
    for (const m of liveMarkers) m.remove();
    liveMarkers = groups.map(({ c, n }, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'wm-live' + (far ? ' is-far' : '');
      b.setAttribute('aria-label', `${n.toLocaleString()} live ${n === 1 ? 'session' : 'sessions'} ${n === c.n ? 'in' : 'around'} ${c.name}`);
      const dot = document.createElement('i'), word = document.createElement('b'), num = document.createElement('span');
      word.textContent = 'Live'; num.textContent = liveCount(n); b.append(dot, word, num);
      b.addEventListener('click', (e) => { e.stopPropagation(); liveOpen(c.id); });
      return new maplibregl.Marker({ element: b, anchor: 'bottom', offset: [0, on[i] ? -24 : -16] }).setLngLat(on[i]?.getLngLat() ?? [c.lng, c.lat]).addTo(map);
    });
  }
  map.on('zoomend', () => { if (liveList.length) drawLive(); });
  const landmark = mountLandmark(map, { inset: opts.inset, ...opts.landmark });
  return {
    landmark,
    setData(ls) { data = ls; byId = new Map(ls.map((l) => [l.id, l])); refreshData(); dock(); },
    flyToCity(lat, lng) {
      stop();
      // Settled = the move that ends at the city, not an earlier move this fly interrupted.
      const settled = new Promise<void>((res) => {
        const done = () => { map.off('moveend', check); clearTimeout(t); res(); };
        const check = () => { if (map.getZoom() > 9.9) done(); };
        const t = setTimeout(done, 9000);
        map.on('moveend', check);
      });
      // Fluid: one continuous flight, a little longer the further it goes and never long enough to wait for. A touch or a
      // new choice takes over from wherever it is. Reduced: a short move nearby, a cut when it is far (four tenths of a second across an ocean is no calmer). Off: a cut.
      const m = motion(), far = map.getCenter().distanceTo(new maplibregl.LngLat(lng, lat)) / 1000;
      const zoom = ARRIVE, mine = ++falls; falling = mine;
      ahead(lat, lng);
      if (m !== 'fluid') map.easeTo({ center: [lng, lat], padding: base(), zoom, pitch: 0, bearing: 0, duration: m === 'off' || far > 400 ? 0 : 400, essential: true });
      else if (map.getZoom() < 5) descend(lat, lng, zoom, Math.min(3200, 2400 + far / 12));
      else {
        map.flyTo({ center: [lng, lat], padding: base(), zoom, pitch: LEAN.fall(phone()), bearing: 0, duration: Math.min(3200, 1500 + far / 5), curve: 1.5, easing: soft, essential: true });
        // From city to city the map leans on the way and comes level as it lands. Whoever took over meanwhile keeps what they have.
        void settled.then(() => { if (falling === mine && !map.isMoving() && Math.abs(map.getZoom() - zoom) < 0.05) map.easeTo({ pitch: 0, duration: dur(900), easing: (t) => 1 - (1 - t) ** 3, essential: true }); });
      }
      // The city's card waits for the landing: on the way down it would hang over the Earth, half off the screen.
      if (map.isMoving()) { el.classList.add('is-falling'); void settled.then(() => { if (falls === mine) el.classList.remove('is-falling'); }); map.once('moveend', () => { if (falls === mine) el.classList.remove('is-falling'); }); }
      return settled;
    },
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
    setLive(list, onOpen) {
      liveList = [...list].sort((x, y) => y.n - x.n).slice(0, 400);
      liveOpen = onOpen;
      drawLive();
    },
    setPlace(p) {
      place?.remove(); place = null; placeName = p?.name ?? ''; paintStates(); nameOnce();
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
      for (const ev of ['mousedown', 'touchstart', 'dblclick'] as const) box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
      cityCard = new maplibregl.Marker({ element: box, anchor: 'bottom', offset: [0, -58] }).setLngLat([p.lng, p.lat]).addTo(map);
      if (!map.isMoving()) requestAnimationFrame(seat);
    },
    resetView() { stop(); falling = 0; rehome(); map.flyTo({ padding: base(), zoom: home, pitch: 0, bearing: 0, duration: dur(Math.min(2000, 900 + Math.max(0, map.getZoom() - home) * 130)), easing: soft, essential: true }); },
    frameRadius(lat, lng, km) {
      stop();
      const dLat = km / 111, dLng = km / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
      map.fitBounds([[lng - dLng, lat - dLat], [lng + dLng, lat + dLat]], { padding: base(), duration: dur(900), essential: true });
    },
    zoomTo(lat, lng, zoom) { stop(); map.flyTo({ center: [lng, lat], zoom, padding: base(), duration: dur(1100), essential: true }); },
    zoomOut() { stop(); map.easeTo({ zoom: Math.max(home, map.getZoom() - 3), duration: dur(800) }); },
    getCenter: () => { const c = map.getCenter(); return { lat: c.lat, lng: c.lng }; },
    getBounds: () => map.getBounds(),
    getZoom: () => map.getZoom(),
    getCamera: () => { const c = map.getCenter(); return { center: [c.lng, c.lat], zoom: map.getZoom() }; },
    resize: () => { map.resize(); if (rehome() && !map.isMoving()) map.jumpTo({ zoom: home }); },
    reframe() {
      const p = base(), c = map.getPadding();
      if (p.left === c.left && p.bottom === c.bottom && !c.top && !c.right) return;
      const was = rehome();
      map.easeTo({ padding: p, ...(was ? { zoom: home } : {}), duration: dur(450) });
    },
    release(worldwide) {
      const padding = base();
      // Worldwide: settle back to the whole globe and let it turn. Otherwise just drop the handoff framing.
      map.easeTo({ padding, ...(worldwide ? { zoom: home } : {}), duration: dur(1100) });
      if (worldwide && !reduce) spinning = true; // the moveend handler starts the spin
    },
    ready: () => firstIdle,
    destroy() { ground?.destroy(); landmark.destroy(); clearInterval(sunTimer); window.removeEventListener('opus:theme', onTheme); window.removeEventListener('opus:motion', onMotionChange); window.removeEventListener('opus:sessions-shown', onCover); stop(); cancelAnimationFrame(raf); place?.remove(); for (const m of partyMarkers) m.remove(); for (const m of liveMarkers) m.remove(); for (const m of onScreen.values()) m.remove(); map.remove(); },
  };
}
