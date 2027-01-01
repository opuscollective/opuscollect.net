/**
 * World's satellite ground (rules: src/lib/world-looks.ts; how the pictures are made: scripts/gen-earth/).
 *
 * Every look is in one style. Changing look, theme or place only repaints, so nothing is ever emptied and drawn again.
 * From space to a street: the Earth's own picture (day, night and clouds), then Opus's Sentinel-2 pictures, then the
 * official aerial photographs where a country publishes them, else the street map with its buildings. A missing piece shows
 * the piece above it, enlarged, for at most three levels; past that it is clear and the street map shows through.
 */
import maplibregl, { type LayerSpecification } from 'maplibre-gl';
import { AERIALS, AERIAL_FROM, BASE, FINEST, aerialAt, arrival, handover, hasTile, isImagery, aerialGrade, lookPaint, picturePaint, reliefPaint, tileAt, type EarthIndex, type LookState } from '@/lib/world-looks';
import type { MapPalette } from '@/lib/map-vector';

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
  if (hasTile(ix, z, x, y)) { const b = await file(z, x, y, signal); if (b) return createImageBitmap(b); }
  if (z <= BASE) return flat(OCEAN);
  for (let d = 1; d <= 3 && z - d >= BASE; d++) {
    const px = x >> d, py = y >> d, n = 2 ** d, s = 512 / n;
    if (!hasTile(ix, z - d, px, py)) { if (z - d === BASE) return flat(OCEAN); continue; }
    const b = await file(z - d, px, py);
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
const DEM_CREDIT = '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain: Mapzen, USGS and others</a>';

export interface EarthApi {
  set(s: LookState): void; get(): LookState;
  recolor(): void;
  /** What is under the middle of the map changed. */
  look(): void;
  /** A flight is under way to here: the pictures are the destination's the whole way down, never the street map in between. */
  aim(lat: number, lng: number): void;
  pose(): { zoom: number; pitch: number };
  /** True while the ground on screen is a picture. */
  pictured(): boolean;
}

export async function mountEarth(map: maplibregl.Map, palette: () => MapPalette, first: LookState): Promise<EarthApi> {
  protocol();
  const ix = await earthIndex(), phone = map.getContainer().clientWidth < 700;
  const light = () => document.documentElement.dataset.theme === 'light' || (document.documentElement.dataset.theme !== 'dark' && matchMedia('(prefers-color-scheme: light)').matches);
  let s = first, H: number | null = 24, air: string | undefined, eased = false;
  let goal: { lat: number; lng: number } | null = null;
  const down = new Set<string>(), before = 'omt-building';
  const layer = (l: Record<string, unknown>, b = before) => map.addLayer(l as unknown as LayerSpecification, b);

  map.addSource('opus-earth', { type: 'raster', tiles: ['opus-earth://{z}/{x}/{y}'], tileSize: 512, minzoom: 2, maxzoom: FINEST, attribution: SAT_CREDIT });
  layer({ id: 'pic', type: 'raster', source: 'opus-earth', minzoom: 2.4, paint: { 'raster-fade-duration': 220 }, layout: { visibility: 'none' } });
  for (const a of AERIALS) {
    map.addSource('air-' + a.id, { type: 'raster', tiles: [a.tiles], tileSize: 256, minzoom: AERIAL_FROM, maxzoom: a.max, bounds: a.bounds, attribution: a.credit });
    layer({ id: 'air-' + a.id, type: 'raster', source: 'air-' + a.id, minzoom: AERIAL_FROM - 0.2, paint: { 'raster-fade-duration': 260 }, layout: { visibility: 'none' } });
  }
  // Elevation is the heaviest thing on the map (about 100 KB a tile), so mountains are lit from zoom 8's and stretched; only 3D ground asks for more.
  map.addSource('dem', { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 512, minzoom: 4, maxzoom: first.look === 'cinema' ? 12 : 8, attribution: DEM_CREDIT });
  layer({ id: 'relief', type: 'hillshade', source: 'dem', minzoom: 4.4, paint: { 'hillshade-illumination-direction': 315 }, layout: { visibility: 'none' } });
  layer({ id: 'omt-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13.6, layout: { visibility: 'none' },
    paint: { 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13.8, 0, 15, ['coalesce', ['get', 'render_height'], 6]], 'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 13.8, 0, 15, ['coalesce', ['get', 'render_min_height'], 0]], 'fill-extrusion-vertical-gradient': true } }, 'borders');

  const put = (id: string, paint: Record<string, unknown>) => { if (map.getLayer(id)) for (const [k, v] of Object.entries(paint)) map.setPaintProperty(id, k as 'line-color', v as never); };
  const on = (id: string, yes: boolean) => { if (map.getLayer(id) && (map.getLayoutProperty(id, 'visibility') !== 'none') !== yes) map.setLayoutProperty(id, 'visibility', yes ? 'visible' : 'none'); };

  function draw() {
    const C = palette(), L = light(), pics = isImagery(s.look);
    for (const [id, paint] of Object.entries(lookPaint(C, s, pics ? H : null))) put(id, paint);
    put('pic', picturePaint(s, L, H, [2.6, 3.5])); on('pic', pics);
    // The Earth from space stays under the pictures until they have fully arrived; the street map takes over from it sooner.
    put('earth', { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 0, 1, ...(pics ? [3.7, 1, 4.2, 0] : [3.1, 1, 3.9, 0])] });
    for (const a of AERIALS) { const use = pics && air === a.id; if (use) put('air-' + a.id, { ...picturePaint(s, L, null, [AERIAL_FROM - 0.1, AERIAL_FROM + 0.9]), ...aerialGrade(s, L, a) }); on('air-' + a.id, use); }
    put('relief', reliefPaint(s, L)); on('relief', (s.look === 'opus' || s.look === 'cinema') && !eased);
    // Buildings stand up when the map leans, on the street map; the comparison's fullest look also stands them on photographs.
    const full = s.look === 'cinema', stand = (s.tilt && s.look !== 'satellite') || full, from = pics && H !== null ? Math.max(13.8, H + 0.3) : full ? 13.8 : pics ? 99 : 14;
    put('omt-3d', { 'fill-extrusion-color': L ? '#eceae4' : full && H === null ? '#3a4254' : '#2b303a', 'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], from, 0, from + 0.9, full && H === null ? 0.5 : 0.92] });
    map.setLight({ anchor: 'viewport', position: [1.3, 210, 28], color: '#ffffff', intensity: L ? 0.12 : 0.42 });
    on('omt-3d', stand && from < 30);
    map.setTerrain(full && !eased ? { source: 'dem', exaggeration: 1.5 } : null);
    if (s.tilt && (pics || s.look === 'standard')) { map.dragRotate.enable(); map.touchZoomRotate.enableRotation(); map.touchPitch.enable(); map.keyboard.enableRotation(); }
    else { map.dragRotate.disable(); map.touchZoomRotate.disableRotation(); map.touchPitch.disable(); map.keyboard.disableRotation(); }
  }
  /** The rules of the place in the middle of the map: how far its pictures go, and who continues them. */
  function look(force = false) {
    const c = goal ?? map.getCenter(), h = handover(ix, c.lat, c.lng, down), a = aerialAt(ix, c.lat, c.lng, down)?.id;
    if (!force && h === H && a === air) return;
    H = h; air = a; draw();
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
  look(true);
  // A device that cannot keep up gives up the costly parts for this visit (3D ground, standing buildings, extra pixels), never the map.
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
    set(next) { s = next; draw(); }, get: () => s,
    recolor: draw, look: () => look(),
    aim(lat, lng) { if (!map.isMoving()) return; goal = { lat, lng }; look(); },
    pose: () => arrival(s, phone),
    pictured: () => map.getZoom() < 3.5 || (isImagery(s.look) && (H === null || map.getZoom() < H + 0.5)),
  };
}
