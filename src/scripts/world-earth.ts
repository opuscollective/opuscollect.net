/**
 * World's satellite ground (rules: src/lib/world-looks.ts; how the pictures are made: scripts/gen-earth/).
 *
 * Both maps are one style, so turning Satellite on or off only repaints: the camera, the people, the panel and the chosen
 * city are never touched. Nothing of it is asked for until someone turns it on; then the map on screen stays until the
 * pictures of that very view are here, and one fades into the other.
 * From space to a street: the Earth's own picture, then Opus's Sentinel-2 pictures, then the official aerial photographs
 * where a country publishes them, else the street map. A missing piece shows the piece above it, enlarged, for at most
 * three levels; past that it is clear and the street map shows through.
 */
import maplibregl, { type LayerSpecification } from 'maplibre-gl';
import { AERIALS, BASE, FINEST, aerialAt, earthOpacity, handover, hasTile, mapPaint, pictureOpacity, tileAt, type EarthIndex, type LandAt } from '@/lib/world-looks';
import type { MapPalette } from '@/lib/map-vector';
import { dur } from '@/lib/motion';

const HOME = '/data/earth/', OCEAN = 'rgb(12,29,50)', KEEP = 48;
let index: Promise<EarthIndex> | null = null;
export const earthIndex = (): Promise<EarthIndex> => (index ??= fetch(HOME + 'index.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() as Promise<EarthIndex>; }).catch((e) => { index = null; throw e; }));

/** One 2 px AVIF: whether this browser can read the pictures. */
let avif: Promise<boolean> | null = null;
export const readsEarth = (): Promise<boolean> => (avif ??= earthIndex().then(() => fetch(HOME + '2/0/1.avif')).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((b) => { b.close(); return true; }).catch(() => false));
/** A device that asked for less: data saver, little memory, or a slow line. */
export const lightDevice = (): boolean => {
  const n = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
  return !!n.connection?.saveData || /(^|-)2g$/.test(n.connection?.effectiveType ?? '') || (n.deviceMemory ?? 8) <= 2;
};

// The files of the pieces most recently used, so a piece can be cut from the one above it without asking again.
const files = new Map<string, Promise<Blob | null>>();
function file(z: number, x: number, y: number, signal?: AbortSignal): Promise<Blob | null> {
  const k = `${z}/${x}/${y}`, have = files.get(k);
  if (have) { files.delete(k); files.set(k, have); return have; }
  const p = fetch(HOME + k + '.avif', { signal }).then((r) => (r.ok ? r.blob() : null));
  files.set(k, p); p.catch(() => files.delete(k));
  while (files.size > KEEP) files.delete(files.keys().next().value!);
  return p;
}
const flat = (color: string | null) => { const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d')!; if (color) { g.fillStyle = color; g.fillRect(0, 0, 8, 8); } return createImageBitmap(c); };
async function piece(z: number, x: number, y: number, signal: AbortSignal): Promise<ImageBitmap> {
  const ix = await earthIndex();
  if (hasTile(ix, z, x, y)) { const b = await file(z, x, y, signal).catch((e) => { if (signal.aborted) throw e; return file(z, x, y, signal); }); if (b) return createImageBitmap(b); }
  if (z <= BASE) return flat(OCEAN);
  for (let d = 1; d <= 3 && z - d >= BASE; d++) {
    const px = x >> d, py = y >> d, n = 2 ** d, s = 512 / n;
    if (!hasTile(ix, z - d, px, py)) { if (z - d === BASE) return flat(OCEAN); continue; }
    // The request it shares may have been dropped by the piece that made it: then this one asks for itself.
    const b = await file(z - d, px, py).catch(() => file(z - d, px, py));
    if (b) return createImageBitmap(b, (x - px * n) * s, (y - py * n) * s, s, s, { resizeWidth: 512, resizeHeight: 512, resizeQuality: 'high' });
  }
  return flat(null);
}
let wired = false;
function protocol() {
  if (wired) return; wired = true;
  maplibregl.addProtocol('opus-earth', async (p, abort) => {
    const [z, x, y] = p.url.slice('opus-earth://'.length).split('/').map(Number) as [number, number, number];
    return { data: await piece(z, x, y, abort.signal) };
  });
}
/** The pictures a flight will land on, asked for as it leaves. They are Opus's own files, so this is ours to do. */
export async function fetchAhead(lat: number, lng: number) {
  const ix = await earthIndex().catch(() => null); if (!ix) return;
  for (const z of [12, 11, 9]) { const [x, y] = tileAt(lat, lng, z); for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) if (hasTile(ix, z, x + dx, y + dy)) void file(z, x + dx, y + dy).catch(() => null); }
}

const SAT_CREDIT = 'Contains modified <a href="https://esa-worldcover.org/en/data-access" target="_blank" rel="noopener">Copernicus Sentinel data (2021), ESA WorldCover</a>';

/** `off`; `loading`: turned on, its pictures on the way; `on`; `none`: on, but this place has no pictures this close, so the street map is shown. */
export type SatelliteState = 'off' | 'loading' | 'on' | 'none';
export interface EarthApi {
  set(on: boolean): void;
  /** What the person chose, whatever is on screen yet. */
  wanted(): boolean;
  state(): SatelliteState;
  onState(cb: (s: SatelliteState) => void): void;
  recolor(): void;
  /** A flight is under way to here: the pictures are the destination's the whole way down, never the street map in between. */
  aim(lat: number, lng: number): void;
  /** True while the ground on screen is a picture. */
  pictured(): boolean;
}

/** Which country a point is in, from the outlines the map already holds. */
export function landOf(countries: GeoJSON.FeatureCollection): LandAt {
  const names = new Set(AERIALS.map((a) => a.land)), box = new WeakMap<object, [number, number, number, number]>();
  const list = countries.features.map((f) => ({ name: String(f.properties?.name ?? ''), polys: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [] }));
  list.sort((a, b) => Number(names.has(b.name)) - Number(names.has(a.name)));
  const hit = (ring: GeoJSON.Position[], x: number, y: number) => {
    let b = box.get(ring); if (!b) { b = [180, 90, -180, -90]; for (const [px, py] of ring as [number, number][]) { if (px < b[0]) b[0] = px; if (py < b[1]) b[1] = py; if (px > b[2]) b[2] = px; if (py > b[3]) b[3] = py; } box.set(ring, b); }
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
    let inn = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i] as [number, number], [xj, yj] = ring[j] as [number, number]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inn = !inn; }
    return inn;
  };
  return (lat, lng) => list.find((c) => c.polys.some((p) => hit(p[0]!, lng, lat) && !p.slice(1).some((h) => hit(h, lng, lat))))?.name ?? null;
}

export function mountEarth(map: maplibregl.Map, palette: () => MapPalette, land: LandAt): EarthApi {
  const light = () => document.documentElement.dataset.theme === 'light' || (document.documentElement.dataset.theme !== 'dark' && matchMedia('(prefers-color-scheme: light)').matches);
  const FADE = 420, before = 'omt-building';
  let ix: EarthIndex | null = null, want = false, shown = false, turn = 0, eased = false, gone = false;
  let H: number | null = null, air: { id: string; from: number } | undefined, goal: { lat: number; lng: number } | null = null;
  let state: SatelliteState = 'off', tell: (s: SatelliteState) => void = () => undefined, offT = 0;
  const down = new Set<string>();

  // Buildings stand up when someone leans the map, on the street map only.
  map.addLayer({ id: 'omt-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13.6,
    paint: { 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13.8, 0, 15, ['coalesce', ['get', 'render_height'], 6]], 'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 13.8, 0, 15, ['coalesce', ['get', 'render_min_height'], 0]], 'fill-extrusion-vertical-gradient': true } } as LayerSpecification, 'borders');

  const put = (id: string, paint: Record<string, unknown>) => { if (map.getLayer(id)) for (const [k, v] of Object.entries(paint)) map.setPaintProperty(id, k as 'line-color', v as never); };
  const on = (id: string, yes: boolean) => { if (map.getLayer(id) && (map.getLayoutProperty(id, 'visibility') !== 'none') !== yes) map.setLayoutProperty(id, 'visibility', yes ? 'visible' : 'none'); };
  const fade = () => ({ duration: dur(FADE), delay: 0 });

  function mountPictures() {
    if (map.getSource('opus-earth')) return;
    protocol();
    const add = (id: string, source: string, minzoom: number) => map.addLayer({ id, type: 'raster', source, minzoom, paint: { 'raster-fade-duration': 220, 'raster-opacity': 0 }, layout: { visibility: 'none' } }, before);
    map.addSource('opus-earth', { type: 'raster', tiles: ['opus-earth://{z}/{x}/{y}'], tileSize: 512, minzoom: 2, maxzoom: FINEST, attribution: SAT_CREDIT });
    add('pic', 'opus-earth', 2.4);
    for (const a of AERIALS) { map.addSource('air-' + a.id, { type: 'raster', tiles: [a.tiles], tileSize: 256, minzoom: BASE + 1, maxzoom: a.max, bounds: a.bounds, attribution: a.credit }); add('air-' + a.id, 'air-' + a.id, FINEST - 0.2); }
  }
  /** Which pictures this view needs. They are asked for as soon as their layer is on, however faint it still is. */
  function need() {
    clearTimeout(offT);
    on('pic', want);
    for (const a of AERIALS) { const use = want && air?.id === a.id; if (use) map.setLayerZoomRange('air-' + a.id, air!.from - 0.2, 24); on('air-' + a.id, use); }
  }
  function draw() {
    const C = palette(), L = light(), h = shown ? H : null;
    for (const [id, paint] of Object.entries(mapPaint(C, shown, h))) put(id, paint);
    put('earth', { 'raster-opacity-transition': fade(), 'raster-opacity': earthOpacity(shown, L) });
    put('pic', { 'raster-opacity-transition': fade(), 'raster-opacity': pictureOpacity(shown, h, [2.6, 3.5]) });
    for (const a of AERIALS) put('air-' + a.id, { 'raster-opacity-transition': fade(), 'raster-opacity': pictureOpacity(shown && air?.id === a.id, null, [(air?.from ?? FINEST) - 0.1, (air?.from ?? FINEST) + 0.9]) });
    const from = !shown ? 14 : h === null ? 99 : Math.max(13.8, h + 0.3);
    put('omt-3d', { 'fill-extrusion-color': L ? '#eceae4' : '#2b2d31', 'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], from, 0, from + 0.9, 0.92] });
    map.setLight({ anchor: 'viewport', position: [1.3, 210, 28], color: '#ffffff', intensity: L ? 0.12 : 0.42 });
    on('omt-3d', !eased && from < 30);
    say();
  }
  function say() {
    const s: SatelliteState = !want ? 'off' : !shown ? 'loading' : H !== null && map.getZoom() > H + 0.3 ? 'none' : 'on';
    if (s !== state) { state = s; tell(s); }
  }
  /** The rules of the place in the middle of the map: how far its pictures go, and who continues them. */
  function look(force = false) {
    if (!ix || !want) return;
    const c = goal ?? map.getCenter(), o = { down, land, was: air?.id }, a = aerialAt(ix, c.lat, c.lng, o), h = a ? null : handover(ix, c.lat, c.lng, o);
    if (!force && h === H && a?.aerial.id === air?.id && a?.from === air?.from) return say();
    H = h; air = a && { id: a.aerial.id, from: a.from }; need(); if (shown) draw();
  }
  /** Everything this view needs has come (or could not: then the street map shows through there). */
  const ready = () => ['opus-earth', ...(air && map.getZoom() > air.from - 0.2 ? ['air-' + air.id] : [])].every((id) => map.isSourceLoaded(id));
  const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

  async function set(next: boolean) {
    if (next === want) return;
    want = next; const mine = ++turn, old = () => mine !== turn || gone;
    if (!next) {
      shown = false; draw();
      // Once faded, the pictures are let go: nothing more of them is asked for.
      offT = window.setTimeout(() => { if (!want && !gone) need(); }, dur(FADE) + 60);
      return;
    }
    say();
    const ok = await readsEarth(); if (old()) return;
    if (!ok) { want = false; say(); tell('off'); return; }
    ix = await earthIndex(); if (old()) return;
    mountPictures(); look(true);
    await frame(); await frame();
    // From space the Earth is already the picture. Closer, wait for this view; a flight may move on meanwhile, so ask each time.
    while (!old() && !ready()) await new Promise((r) => setTimeout(r, 70));
    if (old()) return;
    shown = true; draw();
  }

  let at = 0;
  map.on('move', () => { if (performance.now() - at > 140) { at = performance.now(); look(); } });
  map.on('moveend', () => { goal = null; look(); });
  // An aerial service that does not answer is left alone for this visit, and the street map takes its place.
  const failed = new Map<string, number>();
  map.on('error', (e) => {
    const id = (e as { sourceId?: string }).sourceId ?? '';
    if (!id.startsWith('air-')) return;
    const n = (failed.get(id) ?? 0) + 1; failed.set(id, n);
    if (n >= 4 && !down.has(id.slice(4))) { down.add(id.slice(4)); look(); }
  });
  map.on('remove', () => { gone = true; clearTimeout(offT); });
  draw();
  // A device that cannot keep up gives up the costly parts for this visit (standing buildings, extra pixels), never the map.
  // Only a move by hand or a flight counts, and only once its first tiles are in: loading is not slowness.
  let last = 0, slow = 0, seen = 0;
  map.on('movestart', () => { last = 0; });
  map.on('render', () => {
    if (eased || !map.isMoving()) return;
    const now = performance.now(), gap = now - last; last = now;
    if (gap > 400 || !map.areTilesLoaded()) return;
    seen++; if (gap > 34) slow++;
    if (seen < 90) return;
    if (slow > 50) { eased = true; map.setPixelRatio(Math.min(devicePixelRatio, 1.25)); draw(); }
    seen = slow = 0;
  });
  return {
    set: (v) => void set(v), wanted: () => want, state: () => state, onState: (cb) => { tell = cb; },
    recolor: draw,
    aim(lat, lng) { if (!map.isMoving()) return; goal = { lat, lng }; look(); },
    pictured: () => map.getZoom() < 3.5 || (shown && (H === null || map.getZoom() < H + 0.5)),
  };
}
