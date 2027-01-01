/**
 * World's own ground under the street map: coast, water, built-up land, main roads, rivers and town names, from small files
 * Opus serves itself (scripts/gen-ground.py). It is drawn only where the street map has nothing on screen shortly after the
 * map comes to rest (a slow connection, or the tile service not answering), and steps back as soon as the streets arrive.
 * So a city is never an empty map. Nothing is asked for when the streets load in time.
 */
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import { dur } from '@/lib/motion';

const CELL = 5, Q = 500, FROM = 4.6, WAIT = 700, KEEP = 24, MAX_NAMES = 26;
type Cell = { o?: number[][][]; u?: number[][][]; a?: number[][]; b?: number[][]; c?: number[][]; r?: number[][]; t?: [string, number, number, number][] };
interface Town { name: string; lng: number; lat: number; pop: number }
export interface GroundPalette { land: string; water: string; building: string; road: string; roadMajor: string }

const LAYERS = ['ground-land', 'ground-urban', 'ground-water', 'ground-river', 'ground-road-c', 'ground-road-b', 'ground-road-a'] as const;
const STREETS = ['omt-water', 'omt-road-major', 'omt-road-minor', 'omt-place', 'omt-city-major'];
/** Towns shown at a distance, by how many live there (in thousands): the same idea as any atlas. */
const least = (z: number) => (z < 5.5 ? 400 : z < 6.5 ? 120 : z < 7.5 ? 50 : z < 8.5 ? 20 : z < 9.5 ? 8 : 3);

export function mountGround(map: maplibregl.Map, before: string, palette: () => GroundPalette) {
  const cells = new Map<string, { features: GeoJSON.Feature[]; towns: Town[] }>();
  let index: Promise<Set<string>> | null = null, shown = false, timer = 0, gone = false;
  const names = new Map<string, maplibregl.Marker>();

  function add() {
    if (map.getSource('ground')) return;
    map.addSource('ground', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0.2, attribution: 'Natural Earth' });
    const C = palette(), is = (k: string): maplibregl.FilterSpecification => ['==', ['get', 'k'], k];
    const fill = (id: string, k: string, color: string) => map.addLayer({ id, type: 'fill', source: 'ground', minzoom: FROM, filter: is(k), paint: { 'fill-color': color, 'fill-antialias': false, 'fill-opacity': 0, 'fill-opacity-transition': { duration: dur(260) } } }, before);
    const line = (id: string, k: string, color: string, from: number, w: [number, number, number]) => map.addLayer({ id, type: 'line', source: 'ground', minzoom: from, filter: is(k), layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, w[0], 10, w[1], 15, w[2]], 'line-opacity': 0, 'line-opacity-transition': { duration: dur(260) } } }, before);
    fill('ground-land', 'g', C.land); fill('ground-urban', 'u', C.building); fill('ground-water', 'o', C.water);
    line('ground-river', 'r', C.water, FROM, [0.6, 2, 5]);
    line('ground-road-c', 'c', C.road, 7.4, [0.3, 0.9, 2.5]); line('ground-road-b', 'b', C.road, 5.6, [0.4, 1.4, 3.5]); line('ground-road-a', 'a', C.roadMajor, FROM, [0.5, 2, 5]);
  }

  const flat = (pts: number[], x0: number, y0: number) => {
    const out: [number, number][] = []; let x = 0, y = 0;
    for (let i = 0; i < pts.length; i += 2) { x += pts[i]!; y += pts[i + 1]!; out.push([x0 + x / Q, y0 + y / Q]); }
    return out;
  };
  async function load(key: string) {
    const c = (await fetch('/data/ground/' + key + '.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)) as Cell | null;
    if (!c || gone) return;
    const [cx, cy] = key.split('_').map(Number) as [number, number], x0 = cx * CELL, y0 = cy * CELL;
    const f = (k: string, geometry: GeoJSON.Geometry): GeoJSON.Feature => ({ type: 'Feature', properties: { k }, geometry });
    const features = [f('g', { type: 'Polygon', coordinates: [[[x0, y0], [x0 + CELL, y0], [x0 + CELL, y0 + CELL], [x0, y0 + CELL], [x0, y0]]] })];
    for (const k of ['o', 'u'] as const) for (const p of c[k] ?? []) features.push(f(k, { type: 'Polygon', coordinates: p.map((r) => flat(r, x0, y0)) }));
    for (const k of ['a', 'b', 'c', 'r'] as const) if (c[k]?.length) features.push(f(k, { type: 'MultiLineString', coordinates: c[k]!.map((l) => flat(l, x0, y0)) }));
    cells.set(key, { features, towns: (c.t ?? []).map(([name, x, y, pop]) => ({ name, lng: x0 + x / Q, lat: y0 + y / Q, pop })) });
  }

  const streets = () => map.queryRenderedFeatures({ layers: STREETS.filter((id) => map.getLayer(id)) }).length > 0;
  function show(on: boolean) {
    if (on === shown) return;
    shown = on;
    for (const id of LAYERS) if (map.getLayer(id)) map.setPaintProperty(id, id.startsWith('ground-r') ? 'line-opacity' : 'fill-opacity', on ? 1 : 0);
    if (!on) { for (const m of names.values()) m.remove(); names.clear(); }
  }

  /** The names of the towns in view, the largest first, each only where there is room. People's own markers always win. */
  function place() {
    if (!shown) return;
    const box = map.getContainer().getBoundingClientRect(), z = map.getZoom(), min = least(z), b = map.getBounds();
    const taken = [...map.getContainer().querySelectorAll<HTMLElement>('.maplibregl-marker:not(.wm-town):not(.gl-label):not(.lm), .wm-place span, .lm__m')].map((e) => e.getBoundingClientRect())
      .map((r) => ({ l: r.left - box.left - 6, r: r.right - box.left + 6, t: r.top - box.top - 4, b: r.bottom - box.top + 4 }));
    const all = [...cells.values()].flatMap((c) => c.towns).filter((t) => t.pop >= min && b.contains([t.lng, t.lat])).sort((p, q) => q.pop - p.pop), want = new Set<string>();
    for (const t of all) {
      if (want.size >= MAX_NAMES) break;
      const p = map.project([t.lng, t.lat]), w = t.name.length * 3.7 + 6, r = { l: p.x - w, r: p.x + w, t: p.y - 10, b: p.y + 10 };
      if (taken.some((o) => r.l < o.r && r.r > o.l && r.t < o.b && r.b > o.t)) continue;
      const key = t.name + t.lng; want.add(key); taken.push({ l: r.l - 14, r: r.r + 14, t: r.t - 10, b: r.b + 10 });
      if (names.has(key)) continue;
      const e = document.createElement('span'); e.className = 'wm-town' + (t.pop >= 150 ? ' wm-town--lg' : ''); e.textContent = t.name;
      names.set(key, new maplibregl.Marker({ element: e }).setLngLat([t.lng, t.lat]).addTo(map));
      e.removeAttribute('role'); e.removeAttribute('aria-label'); e.removeAttribute('tabindex'); e.setAttribute('aria-hidden', 'true');
    }
    for (const [k, m] of names) if (!want.has(k)) { m.remove(); names.delete(k); }
  }

  async function look() {
    if (gone || map.getZoom() < FROM) return show(false);
    if (streets()) return show(false);
    const have = await (index ??= fetch('/data/ground/index.json').then((r) => r.json()).then((l: string[]) => new Set(l)).catch(() => { index = null; return new Set<string>(); }));
    const b = map.getBounds(), keys: string[] = [];
    for (let x = Math.floor(b.getWest() / CELL); x <= Math.floor(b.getEast() / CELL); x++) for (let y = Math.floor(b.getSouth() / CELL); y <= Math.floor(b.getNorth() / CELL); y++) {
      const k = (((x + 36) % 72 + 72) % 72 - 36) + '_' + y; if (have.has(k)) keys.push(k);
    }
    if (keys.length > KEEP) return;
    const fresh = keys.filter((k) => !cells.has(k));
    await Promise.all(fresh.map(load));
    if (gone || map.getZoom() < FROM || streets()) return show(false);
    if (fresh.length || !shown) {
      for (const k of cells.keys()) { if (cells.size <= KEEP) break; if (!keys.includes(k)) cells.delete(k); }
      add();
      (map.getSource('ground') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [...cells.values()].flatMap((c) => c.features) });
    }
    show(true); place();
  }
  const soon = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => void look(), ms); };
  // Already drawn: follow the map at once. Not drawn: the streets get their chance first.
  map.on('moveend', () => { if (shown) place(); soon(shown ? 60 : WAIT); });
  map.on('sourcedata', (e) => { if (shown && e.sourceId === 'omt' && e.tile) soon(200); });
  let at = 0;
  map.on('move', () => { if (shown && performance.now() - at > 250) { at = performance.now(); place(); } });
  soon(WAIT);
  return {
    recolor(C: GroundPalette) {
      const p: [string, string, string][] = [['ground-land', 'fill-color', C.land], ['ground-urban', 'fill-color', C.building], ['ground-water', 'fill-color', C.water], ['ground-river', 'line-color', C.water],
        ['ground-road-a', 'line-color', C.roadMajor], ['ground-road-b', 'line-color', C.road], ['ground-road-c', 'line-color', C.road]];
      for (const [id, prop, v] of p) if (map.getLayer(id)) map.setPaintProperty(id, prop, v);
    },
    place,
    destroy() { gone = true; clearTimeout(timer); for (const m of names.values()) m.remove(); names.clear(); },
  };
}
