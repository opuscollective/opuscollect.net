/** The World Clock playground: src/pages/lab/clock.astro. Times are always worked out from the zone, never stored. */
import { feature } from 'topojson-client';
import { PLACES } from '@/data/places';
import { partsIn } from '@/lib/booking-time';
import { clockFor, sharedHours, timeAt, zoneLabel } from '@/lib/clock';
import { esc } from '@/lib/html';
import { roomIcon } from '@/lib/room-icons';
import { dayAmount, sunAt, sunlight } from '@/lib/sun';
import { zoneAt } from '@/lib/tz-any';
import { geoTowns } from '@/scripts/geo-lookup';
import { reorder } from '@/scripts/interact/reorder-marked';

interface City { n: string; lat: number; lng: number; tz: string }
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const KEY = 'opus.clock.v1', MAX = 12, HOUR = 3_600_000;
const hereTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const metros = PLACES.filter((p) => p.kind === 'metro');
const city = (name: string): City | null => { const p = metros.find((m) => m.name === name), tz = p && zoneAt(p); return p && tz ? { n: p.name, lat: p.lat, lng: p.lng, tz } : null; };
// "Here" is the browser's own zone, drawn at that zone's city: nobody is asked where they are.
const home: City = (hereTz === 'America/Chicago' ? city('Birmingham') : null) ?? city(hereTz.split('/').pop()!.replace(/_/g, ' ')) ?? { n: zoneLabel(hereTz), lat: NaN, lng: NaN, tz: hereTz };

const load = (): City[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;
    if (Array.isArray(v)) return v.filter((c): c is City => !!c && typeof c.n === 'string' && Number.isFinite(c.lat) && Number.isFinite(c.lng)).slice(0, MAX).flatMap((c) => { const tz = zoneAt(c); return tz ? [{ n: c.n.slice(0, 80), lat: c.lat, lng: c.lng, tz }] : []; });
  } catch { /* nothing kept */ }
  return ['Los Angeles', 'New York', 'London', 'Tokyo'].flatMap((n) => city(n) ?? []).filter((c) => c.n !== home.n);
};
let saved = load(), shift = 0, shade = true, land: Path2D | null = null, timer = 0;
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private window */ } };
const at = () => Date.now() + shift * 60_000;
const say = (t: string) => { $('[data-say]').textContent = t; };
const panel = $('[data-panel]'), list = $('[data-list]'), here = $('[data-here]'), form = $<HTMLFormElement>('[data-form]'), q = $<HTMLInputElement>('[data-q]'), found = $('[data-found]');
const view = () => panel.dataset.view!;
const point = (c: City) => (Number.isFinite(c.lat) ? c : null);

/* ---- The rows ---- */
function face(tz: string, now: number, night: boolean): string {
  const p = partsIn(now, tz), h = ((p.h % 12) + p.min / 60) * 30, m = p.min * 6;
  const ticks = Array.from({ length: 12 }, (_, i) => `<line x1="50" y1="${i % 3 ? 9 : 8}" x2="50" y2="${i % 3 ? 12 : 15}" transform="rotate(${i * 30} 50 50)"/>`).join('');
  return `<svg class="wk-f${night ? ' is-night' : ''}" viewBox="0 0 100 100" aria-hidden="true"><circle class="wk-f__d" cx="50" cy="50" r="48"/><g class="wk-f__t">${ticks}</g><line class="wk-f__h" x1="50" y1="56" x2="50" y2="27" transform="rotate(${h} 50 50)"/><line class="wk-f__m" x1="50" y1="58" x2="50" y2="14" transform="rotate(${m} 50 50)"/><circle class="wk-f__c" cx="50" cy="50" r="2.6"/></svg>`;
}
const from = () => { const t = at(); return t - (t % HOUR); };
/** Twenty-four hours from this one, as that city lives them: night, the edges of the day, the day. */
function bar(tz: string): string {
  const t0 = from();
  return `<span class="wk-b" aria-hidden="true">${Array.from({ length: 24 }, (_, i) => { const h = partsIn(t0 + i * HOUR, tz).h; return `<i data-h="${h >= 9 && h < 19 ? 'day' : h >= 7 && h < 23 ? 'edge' : 'night'}"${h === 0 ? ' data-mid' : ''}></i>`; }).join('')}</span>`;
}
function inner(c: City, local: boolean, now: number): string {
  const k = clockFor(now, c.tz, hereTz, point(c)), when = local ? 'Local' : k.apart ? k.short + (k.day === 'Today' ? '' : ` · ${k.day}`) : 'Same time';
  const v = view();
  if (v === 'clocks') return `${face(c.tz, now, k.sky === 'moon')}<span class="wk-r__t"><b>${esc(c.n)}</b><small>${when}</small></span><span class="wk-r__c">${k.time}</span>`;
  const [t, ap] = k.time.split(' ');
  return `<span class="wk-r__s" role="img" aria-label="${k.part}">${roomIcon(k.sky)}</span><span class="wk-r__t"><b>${esc(c.n)}</b><small>${when}</small></span><span class="wk-r__c">${t}${ap ? `<em> ${ap}</em>` : ''}</span>${v === 'compare' ? bar(c.tz) : ''}`;
}
/** The whole list, when what is in it changes. */
function build(): void {
  here.innerHTML = '<div class="wk-r wk-r--here"><div class="wk-r__in"></div></div>';
  list.replaceChildren(...saved.map((c, i) => {
    const li = document.createElement('li'); li.className = 'wk-r'; li.dataset.i = String(i);
    li.innerHTML = `<button type="button" class="icon-btn wk-r__x" data-off aria-label="Remove ${esc(c.n)}">${roomIcon('minus')}</button><div class="wk-r__in"></div><span class="wk-r__ud"><button type="button" class="icon-btn" data-move="-1" aria-label="Move ${esc(c.n)} up">${roomIcon('up')}</button><button type="button" class="icon-btn" data-move="1" aria-label="Move ${esc(c.n)} down">${roomIcon('down')}</button></span><button type="button" class="icon-btn wk-r__g" data-grip aria-label="Reorder ${esc(c.n)}. Arrow keys move it.">${roomIcon('drag')}</button>`;
    return li;
  }));
  $('[data-add]').hidden = saved.length >= MAX || !form.hidden;
  paint();
}
/** The time in every row, on the map and under the slider. */
function paint(): void {
  const now = at();
  here.querySelector('.wk-r__in')!.innerHTML = inner(home, true, now);
  [...list.children].forEach((li) => { li.querySelector('.wk-r__in')!.innerHTML = inner(saved[Number((li as HTMLElement).dataset.i)]!, false, now); });
  const sh = $('[data-shared]'); sh.hidden = view() !== 'compare' || !saved.length;
  if (!sh.hidden) {
    const t0 = from(), runs = sharedHours([hereTz, ...saved.map((c) => c.tz)], t0);
    // The same hours cut in two by where the day starts are said once.
    const last = runs[runs.length - 1], said = runs.length > 1 && last![1] - runs[0]![0] === 24 * HOUR ? [[last![0], runs[0]![1]], ...runs.slice(1, -1)] : runs;
    sh.textContent = runs.length ? 'Everyone is up ' + said.map(([a, b]) => `${timeAt(a!, hereTz)} to ${timeAt(b!, hereTz)}`).join(' and ') + ', your time.' : 'No hour when everyone is up. Fewer cities may share one.';
    panel.querySelectorAll('.wk-b').forEach((b) => [...b.children].forEach((i, n) => i.classList.toggle('is-shared', runs.some(([a, z]) => t0 + n * HOUR < z && t0 + (n + 1) * HOUR > a))));
  }
  const today = new Date().toLocaleDateString('en-US', { timeZone: hereTz }) === new Date(now).toLocaleDateString('en-US', { timeZone: hereTz });
  $('[data-at-label]').textContent = shift ? `${today ? 'Today' : new Date(now).toLocaleDateString('en-US', { timeZone: hereTz, weekday: 'long' })}, ${timeAt(now, hereTz)}` : 'Now';
  const range = $<HTMLInputElement>('[data-shift]'); range.setAttribute('aria-valuetext', shift ? `${timeAt(now, hereTz)}, your time` : 'Now'); range.style.setProperty('--p', `${((shift + 720) / 2160) * 100}%`);
  $('[data-now]').hidden = !shift;
  draw(now);
  clearTimeout(timer); timer = window.setTimeout(paint, 60_000 - (Date.now() % 60_000) + 30);
}

/* ---- The map: land once, daylight over it, the cities as real text ---- */
const canvas = $<HTMLCanvasElement>('[data-canvas]'), cx = canvas.getContext('2d')!, pins = $('[data-pins]'), TOP = 80, BOTTOM = -57;
const night = Object.assign(document.createElement('canvas'), { width: 180, height: 69 }), nx = night.getContext('2d')!;
const xy = (lng: number, lat: number): [number, number] => [(lng + 180) / 360, (TOP - lat) / (TOP - BOTTOM)];
async function readLand(): Promise<void> {
  const topo = await (await fetch('/data/countries-110m.json')).json(), f = feature(topo, topo.objects.land) as unknown as { features?: { geometry: { type: string; coordinates: number[][][][] | number[][][] } }[]; geometry?: { type: string; coordinates: number[][][][] } };
  const p = new Path2D();
  for (const g of f.features?.map((x) => x.geometry) ?? [f.geometry!]) for (const poly of (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as number[][][][]) for (const ring of poly) {
    // A coast that crosses the date line is followed past the edge and drawn again on the other side. One that circles
    // the pole (Antarctica) never closes, and stands below the frame anyway.
    let turn = 0, west = 180, east = -180; const line = ring.map(([a, b], i) => { const was = ring[i - 1]?.[0] ?? a!; if (a! - was > 180) turn -= 360; else if (a! - was < -180) turn += 360; const g = a! + turn; west = Math.min(west, g); east = Math.max(east, g); return [g, b!] as const; });
    if (turn) continue;
    for (const by of [0, ...(east > 180 ? [-360] : []), ...(west < -180 ? [360] : [])]) { line.forEach(([a, b], i) => { const [x, y] = xy(a + by, b); if (i) p.lineTo(x, y); else p.moveTo(x, y); }); p.closePath(); }
  }
  land = p; draw(at());
}
function draw(now: number): void {
  const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(2, devicePixelRatio || 1); if (!w) return;
  if (canvas.width !== Math.round(w * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
  const css = getComputedStyle(document.body), v = (n: string) => css.getPropertyValue(n).trim(), sun = sunAt(new Date(now));
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = v('--wk-sea'); cx.fillRect(0, 0, canvas.width, canvas.height);
  if (land) { cx.setTransform(canvas.width, 0, 0, canvas.height, 0, 0); cx.fillStyle = v('--wk-land'); cx.fill(land, 'evenodd'); cx.setTransform(1, 0, 0, 1, 0, 0); }
  if (shade) {
    const im = nx.createImageData(night.width, night.height), dark = Number(v('--wk-night')) * 255;
    for (let y = 0, i = 0; y < night.height; y++) for (let x = 0; x < night.width; x++, i += 4) im.data[i + 3] = dark * (1 - dayAmount(sunlight(TOP - ((y + 0.5) / night.height) * (TOP - BOTTOM), ((x + 0.5) / night.width) * 360 - 180, sun)));
    nx.putImageData(im, 0, 0); cx.imageSmoothingQuality = 'high'; cx.drawImage(night, 0, 0, canvas.width, canvas.height);
    // The line where the sun is on the horizon.
    const tan = Math.tan((Math.abs(sun[1]) < 0.3 ? 0.3 : sun[1]) * Math.PI / 180);
    cx.beginPath(); for (let g = -180; g <= 180; g += 2) { const [x, y] = xy(g, Math.atan(-Math.cos((g - sun[0]) * Math.PI / 180) / tan) * 180 / Math.PI); if (g === -180) cx.moveTo(x * canvas.width, y * canvas.height); else cx.lineTo(x * canvas.width, y * canvas.height); }
    cx.strokeStyle = v('--wk-line'); cx.lineWidth = r; cx.stroke();
  }
  place(now, w, h, sun);
}
/** Each city's name stands beside its dot, on whichever side is free. One that has no room keeps its dot. */
function place(now: number, w: number, h: number, sun: [number, number]): void {
  const all = [home, ...saved].filter(point), taken: [number, number, number, number][] = all.map((c) => { const [x, y] = xy(c.lng, c.lat); return [x * w - 6, y * h - 6, x * w + 6, y * h + 6]; });
  const hit = (b: [number, number, number, number]) => taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
  pins.replaceChildren(...all.map((c, i) => {
    const [px, py] = xy(c.lng, c.lat), x = px * w, y = py * h, e = document.createElement('div'), time = timeAt(now, c.tz), tw = Math.max(c.n.length * 7.6, time.length * 7) + 6;
    const spots: [string, number, number][] = [['r', x + 9, y - 17], ['l', x - 9 - tw, y - 17], ['b', x - tw / 2, y + 9], ['t', x - tw / 2, y - 43]];
    const s = spots.find(([, a, b]) => a > 4 && a + tw < w - 4 && !hit([a, b, a + tw, b + 34]));
    if (s) taken.push([s[1], s[2], s[1] + tw, s[2] + 34]);
    e.className = `wk-p${i ? '' : ' wk-p--here'}`; e.style.transform = `translate(${x}px, ${y}px)`; e.dataset.side = s?.[0] ?? 'none';
    e.classList.toggle('is-night', shade && dayAmount(sunlight(c.lat, c.lng, sun)) < 0.4);
    e.innerHTML = `<i></i>${s ? `<span><b>${esc(c.n)}</b><small>${time}</small></span>` : ''}`; return e;
  }));
}

/* ---- Adding a city ---- */
let hits: City[] = [], on = 0, asked = 0;
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function drawHits(empty: string): void {
  found.innerHTML = hits.length ? hits.map((c, i) => `<li role="option" id="wk-o-${i}" aria-selected="${i === on}" data-i="${i}"><b>${esc(c.n)}</b><small>${esc((c as City & { sub?: string }).sub ?? '')}</small><span>${timeAt(at(), c.tz)}</span></li>`).join('') : empty ? `<li class="wk__none" role="presentation">${esc(empty)}</li>` : '';
  q.setAttribute('aria-expanded', String(!!hits.length)); if (hits.length) q.setAttribute('aria-activedescendant', `wk-o-${on}`); else q.removeAttribute('aria-activedescendant');
}
async function search(): Promise<void> {
  const t = fold(q.value.trim()), n = ++asked; on = 0; hits = [];
  if (t.length < 2) return drawHits('');
  const got: (City & { sub: string })[] = [], put = (p: { name: string; lat: number; lng: number }, sub: string) => { const tz = zoneAt(p); if (tz && got.length < 6 && !got.some((c) => c.n === p.name && Math.abs(c.lat - p.lat) < 0.6)) got.push({ n: p.name, lat: p.lat, lng: p.lng, tz, sub }); };
  metros.filter((p) => fold(p.name).startsWith(t)).slice(0, 6).forEach((p) => put(p, [p.region, p.countryName].filter(Boolean).join(', ')));
  if (got.length < 6) { const names = new Intl.DisplayNames(['en'], { type: 'region' }); const rows = await geoTowns(q.value, 6).catch(() => []); if (n !== asked) return; rows.forEach((r) => put(r, [r.country === 'US' ? r.region : '', names.of(r.country)].filter(Boolean).join(', '))); }
  hits = got; drawHits('No city by that name.');
}
function adding(open: boolean): void { form.hidden = !open; panel.toggleAttribute('data-adding', open); $('[data-add]').hidden = open || saved.length >= MAX; if (open) { q.value = ''; hits = []; drawHits(''); q.focus(); } }
function add(c: City | undefined): void {
  if (!c) return;
  if ([home, ...saved].some((s) => s.n === c.n && Math.abs(s.lat - c.lat) < 0.6)) { say(`${c.n} is already here.`); adding(false); return; }
  saved.push({ n: c.n, lat: c.lat, lng: c.lng, tz: c.tz }); keep(); adding(false); build(); say(`${c.n} added`); $('[data-add]').focus({ preventScroll: true });
  list.lastElementChild?.scrollIntoView({ block: 'nearest' });
}
q.addEventListener('input', () => void search());
q.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); adding(false); $('[data-add]').focus(); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) { e.preventDefault(); on = (on + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; drawHits(''); }
});
form.addEventListener('submit', (e) => { e.preventDefault(); add(hits[on]); });
found.addEventListener('click', (e) => { const li = (e.target as Element).closest<HTMLElement>('[data-i]'); if (li) add(hits[Number(li.dataset.i)]); });
$('[data-add]').addEventListener('click', () => adding(true));

/* ---- The panel ---- */
const edit = $('[data-edit]'), openB = $('[data-open]');
const editing = (y: boolean) => { panel.toggleAttribute('data-editing', y); edit.setAttribute('aria-pressed', String(y)); edit.textContent = y ? 'Done' : 'Edit'; };
edit.addEventListener('click', () => { const y = !panel.hasAttribute('data-editing'); if (y && view() !== 'list') show('list'); editing(y); });
list.addEventListener('click', (e) => {
  const x = (e.target as Element).closest('[data-off]'); if (!x) return;
  const i = Number(x.closest('li')!.dataset.i), [c] = saved.splice(i, 1); keep(); build(); say(`${c!.n} removed`);
  (list.children[Math.min(i, saved.length - 1)]?.querySelector<HTMLElement>('[data-off]') ?? $('[data-add]')).focus();
});
reorder(list, { name: (li) => saved[Number(li.dataset.i)]!.n, say, changed: () => { saved = [...list.children].map((li) => saved[Number((li as HTMLElement).dataset.i)]!); [...list.children].forEach((li, i) => { (li as HTMLElement).dataset.i = String(i); }); keep(); paint(); } });
const tabs = [...document.querySelectorAll<HTMLElement>('[data-v]')];
function show(v: string): void {
  panel.dataset.view = v; tabs.forEach((t) => { const y = t.dataset.v === v; t.setAttribute('aria-selected', String(y)); t.tabIndex = y ? 0 : -1; if (y) $('[data-body]').setAttribute('aria-labelledby', t.id); });
  if (v !== 'list') editing(false);
  const u = new URL(location.href); u.searchParams.set('v', v); history.replaceState(history.state, '', u); paint();
}
tabs.forEach((t, i) => { t.addEventListener('click', () => show(t.dataset.v!)); t.addEventListener('keydown', (e) => { const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!by) return; e.preventDefault(); const n = tabs[(i + by + tabs.length) % tabs.length]!; n.focus(); show(n.dataset.v!); }); });
function open(y: boolean): void { document.body.toggleAttribute('data-shut', !y); panel.inert = !y; openB.setAttribute('aria-expanded', String(y)); if (y) tabs.find((t) => t.tabIndex === 0)?.focus({ preventScroll: true }); else openB.focus({ preventScroll: true }); }
openB.addEventListener('click', () => open(document.body.hasAttribute('data-shut')));
$('[data-close]').addEventListener('click', () => open(false));
panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
$('[data-shade]').addEventListener('click', (e) => { shade = !shade; (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(shade)); draw(at()); });
$<HTMLInputElement>('[data-shift]').addEventListener('input', (e) => { shift = Number((e.target as HTMLInputElement).value); if (Math.abs(shift) < 20) shift = 0; paint(); });
$('[data-now]').addEventListener('click', () => { shift = 0; const r = $<HTMLInputElement>('[data-shift]'); r.value = '0'; r.focus(); paint(); });
$('[data-theme-link]').addEventListener('click', (e) => { const a = e.currentTarget as HTMLAnchorElement, u = new URL(a.href); u.searchParams.set('v', view()); a.href = u.href; });
new ResizeObserver(() => draw(at())).observe(canvas);
document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); });
build(); void readLand();
// A phone opens on where you are, not on the Pacific.
const map = $('[data-map]'); if (map.scrollWidth > map.clientWidth && point(home)) map.scrollLeft = xy(home.lng, home.lat)[0] * map.scrollWidth - map.clientWidth / 2 + 38;
