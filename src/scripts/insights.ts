/**
 * Opus Insights in the browser: the chart, and switching metric and range without a reload.
 * No chart library: one SVG, drawn from exactly the numbers the server counted. A bucket that was not measured is a
 * gap (never a zero), a zero is a zero (never smoothed over), and curves cannot swing above or below their own points.
 */
import { fmt, pctText, signed, type Delta, type Point } from '@/lib/insights-core';
import { deltaHtml, esc, headHtml, moreHtml, type HeadLike } from '@/lib/insights-view';

interface ChartData {
  metric: string; label: string; what: string; noun: string; mode: 'total' | 'period'; distinct: boolean; unit: string; range: string; words: string;
  points: Point[]; value: number | null; before: number | null; delta: Delta | null; deltaWords: string; since: number | null; available: boolean; why: string;
}
const NS = 'http://www.w3.org/2000/svg';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || ['off', 'reduced'].includes(document.documentElement.dataset.motion ?? '');
const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};

/** A round number at or above `v` for the top of the axis: 1, 2, 4, 5, 10, 20, 40, 50, 100... */
function niceTop(v: number): number {
  if (v <= 4) return Math.max(1, Math.ceil(v));
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 4, 5, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}
const axisNum = (n: number) => (n >= 1_000_000 ? (n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0) + 'M' : n >= 10_000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(n % 1000 ? 1 : 0) + 'k' : String(n));

/** A curve through the points that never overshoots them (monotone cubic), so a flat stretch stays flat. */
function curve(pts: [number, number][]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return 'M' + pts[0]![0] + ' ' + pts[0]![1];
  const n = pts.length, dx: number[] = [], m: number[] = [], t: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1]![0] - pts[i]![0]); m.push((pts[i + 1]![1] - pts[i]![1]) / dx[i]!); }
  t[0] = m[0]!; t[n - 1] = m[n - 2]!;
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1]! * m[i]! <= 0 ? 0 : (m[i - 1]! + m[i]!) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i]! / m[i]!, b = t[i + 1]! / m[i]!, s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]!; t[i + 1] = k * b * m[i]!; }
  }
  let d = 'M' + pts[0]![0].toFixed(1) + ' ' + pts[0]![1].toFixed(1);
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!, h = dx[i]! / 3;
    d += 'C' + (x0 + h).toFixed(1) + ' ' + (y0 + t[i]! * h).toFixed(1) + ' ' + (x1 - h).toFixed(1) + ' ' + (y1 - t[i + 1]! * h).toFixed(1) + ' ' + x1.toFixed(1) + ' ' + y1.toFixed(1);
  }
  return d;
}

let uid = 0;
class Chart {
  el: HTMLElement; data!: ChartData; shown: (number | null)[] = []; frame = 0; at = -1; tip: HTMLElement; plot: HTMLElement; id = ++uid;
  constructor(el: HTMLElement, data: ChartData) {
    this.el = el;
    this.plot = el.querySelector<HTMLElement>('[data-plot]')!;
    this.tip = document.createElement('div');
    this.tip.className = 'ins-tip'; this.tip.hidden = true;
    this.plot.after(this.tip);
    this.plot.tabIndex = 0;
    const move = (e: PointerEvent) => { const r = this.plot.getBoundingClientRect(); this.point(this.index(e.clientX - r.left)); };
    this.plot.addEventListener('pointermove', move);
    this.plot.addEventListener('pointerdown', move);
    this.plot.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.point(-1); });
    this.plot.addEventListener('blur', () => this.point(-1));
    this.plot.addEventListener('keydown', (e) => {
      const n = this.data.points.length;
      if (e.key === 'ArrowRight') this.point(Math.min(n - 1, this.at < 0 ? n - 1 : this.at + 1));
      else if (e.key === 'ArrowLeft') this.point(Math.max(0, this.at < 0 ? n - 1 : this.at - 1));
      else if (e.key === 'Home') this.point(0); else if (e.key === 'End') this.point(n - 1); else if (e.key === 'Escape') this.point(-1); else return;
      e.preventDefault();
    });
    let w = 0;
    new ResizeObserver(() => { const now = this.plot.clientWidth; if (now !== w) { w = now; this.draw(this.shown); } }).observe(this.plot);
    this.set(data, false);
  }
  set(data: ChartData, animate = true) {
    const from = this.shown, to = data.points.map((p) => p.v);
    this.data = data; this.at = -1; this.tip.hidden = true;
    cancelAnimationFrame(this.frame);
    this.table();
    if (!animate || still() || from.length !== to.length) { this.draw(to); if (animate && !still()) { this.plot.classList.remove('is-in'); void this.plot.offsetWidth; this.plot.classList.add('is-in'); } return; }
    const t0 = performance.now(), dur = 420;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3;
      this.draw(to.map((v, i) => (v === null ? null : (from[i] ?? 0) + (v - (from[i] ?? 0)) * e)), k < 1);
      if (k < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  geo() {
    const W = Math.max(200, this.plot.clientWidth), H = Math.max(140, this.plot.clientHeight);
    const pad = { l: 2, r: 40, t: 14, b: 26 };
    const n = this.data.points.length, bars = this.bars();
    const iw = W - pad.l - pad.r, step = bars ? iw / n : iw / Math.max(1, n - 1);
    const x = (i: number) => pad.l + (bars ? step * (i + 0.5) : step * i);
    return { W, H, pad, n, bars, step, x, ih: H - pad.t - pad.b };
  }
  bars() { return this.data.mode === 'period' && this.data.points.length <= 92; }
  index(px: number) { const g = this.geo(); return Math.max(0, Math.min(g.n - 1, g.bars ? Math.floor((px - g.pad.l) / g.step) : Math.round((px - g.pad.l) / g.step))); }
  draw(vals: (number | null)[], moving = false) {
    this.shown = vals;
    const d = this.data, g = this.geo(), { W, H, pad, n, ih } = g;
    const prev = d.points.map((p) => p.p);
    const top = niceTop(Math.max(1, ...d.points.map((p) => p.v ?? 0), ...prev.map((v) => v ?? 0)));
    const y = (v: number) => pad.t + ih - (v / top) * ih;
    const root = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, 'aria-hidden': 'true' });
    const defs = svg('defs');
    const grad = svg('linearGradient', { id: 'ins-g' + this.id, x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.append(svg('stop', { offset: '0', 'stop-color': 'currentColor', 'stop-opacity': 0.2 }), svg('stop', { offset: '1', 'stop-color': 'currentColor', 'stop-opacity': 0 }));
    const hatch = svg('pattern', { id: 'ins-h' + this.id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    hatch.append(svg('line', { x1: 0, y1: 0, x2: 0, y2: 6, class: 'ins-c__hatch' }));
    defs.append(grad, hatch); root.append(defs);
    // Axis: zero, the top, and one or two whole numbers between. Counts are whole, so the lines are too.
    const ticks = top <= 4 ? Array.from({ length: top + 1 }, (_, i) => i) : [0, top / 4, top / 2, (3 * top) / 4, top].filter((v) => Number.isInteger(v));
    for (const v of ticks) {
      root.append(svg('line', { x1: pad.l, x2: W - pad.r + 4, y1: y(v), y2: y(v), class: v === 0 ? 'ins-c__base' : 'ins-c__grid' }));
      const tx = svg('text', { x: W, y: y(v) + 4, class: 'ins-c__y', 'text-anchor': 'end' }); tx.textContent = axisNum(v); root.append(tx);
    }
    // The part of the window from before measuring began: marked, never drawn as zero.
    const firstKnown = vals.findIndex((v) => v !== null);
    if (firstKnown > 0 || firstKnown === -1) {
      const x1 = firstKnown === -1 ? W - pad.r : g.bars ? pad.l + g.step * firstKnown : g.x(firstKnown);
      root.append(svg('rect', { x: pad.l, y: pad.t, width: Math.max(0, x1 - pad.l), height: ih, fill: 'url(#ins-h' + this.id + ')' }));
      const tx = svg('text', { x: pad.l + 8, y: pad.t + 16, class: 'ins-c__note' }); tx.textContent = 'Not measured yet'; root.append(tx);
    }
    const runs = (xs: (number | null)[]) => { const out: [number, number][][] = []; let cur: [number, number][] = []; xs.forEach((v, i) => { if (v === null) { if (cur.length) out.push(cur); cur = []; } else cur.push([g.x(i), y(v)]); }); if (cur.length) out.push(cur); return out; };
    if (prev.some((v) => v !== null)) for (const r of runs(prev)) root.append(svg('path', { d: g.bars ? 'M' + r.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') : curve(r), class: 'ins-c__prev' }));
    if (g.bars) {
      const bw = Math.max(2, Math.min(34, g.step * 0.62));
      vals.forEach((v, i) => {
        if (v === null) return;
        const h = (v / top) * ih, last = d.points[i]?.partial;
        root.append(v > 0
          ? svg('rect', { x: g.x(i) - bw / 2, y: y(v), width: bw, height: Math.max(1.5, h), rx: Math.min(3, bw / 2), class: 'ins-c__bar' + (last ? ' is-partial' : '') + (i === this.at ? ' is-on' : '') })
          : svg('rect', { x: g.x(i) - bw / 2, y: y(0) - 1.5, width: bw, height: 1.5, class: 'ins-c__zero' }));
      });
    } else {
      for (const r of runs(vals)) {
        if (r.length > 1) root.append(svg('path', { d: curve(r) + 'L' + r[r.length - 1]![0].toFixed(1) + ' ' + y(0) + 'L' + r[0]![0].toFixed(1) + ' ' + y(0) + 'Z', fill: 'url(#ins-g' + this.id + ')', class: 'ins-c__area' }));
        root.append(svg('path', { d: curve(r), class: 'ins-c__line' }));
        if (r.length === 1 || n <= 12) for (const p of r) root.append(svg('circle', { cx: p[0], cy: p[1], r: 2.5, class: 'ins-c__dot' }));
      }
      const li = vals.length - 1;
      if (li >= 0 && vals[li] !== null && this.at < 0) root.append(svg('circle', { cx: g.x(li), cy: y(vals[li]!), r: 4, class: 'ins-c__end' }));
    }
    // A handful of dates along the bottom, the first and the last always.
    const want = Math.max(2, Math.min(n, Math.floor(W / 96)));
    const picks = new Set<number>(Array.from({ length: want }, (_, i) => Math.round((i * (n - 1)) / Math.max(1, want - 1))));
    for (const i of picks) {
      const tx = svg('text', { x: Math.max(pad.l, Math.min(W - pad.r, g.x(i))), y: H - 6, class: 'ins-c__x', 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' });
      tx.textContent = d.points[i]?.label ?? ''; root.append(tx);
    }
    if (this.at >= 0 && !moving) {
      const v = vals[this.at];
      root.append(svg('line', { x1: g.x(this.at), x2: g.x(this.at), y1: pad.t, y2: pad.t + ih, class: 'ins-c__cross' }));
      if (v !== null && v !== undefined && !g.bars) root.append(svg('circle', { cx: g.x(this.at), cy: y(v), r: 5, class: 'ins-c__on' }));
    }
    this.plot.replaceChildren(root);
  }
  point(i: number) {
    if (i === this.at) return;
    this.at = i;
    this.draw(this.shown);
    if (i < 0) { this.tip.hidden = true; return; }
    const d = this.data, p = d.points[i]!, g = this.geo();
    const what = d.mode === 'total' ? d.noun : d.noun;
    this.tip.innerHTML = '<b>' + esc(p.full) + (p.partial ? ' <i>so far</i>' : '') + '</b>'
      + (p.v === null ? '<span>Not measured yet</span>' : '<span><strong>' + esc(fmt(p.v)) + '</strong> ' + esc(what) + '</span>')
      + (p.p !== null ? '<span class="ins-tip__p">' + esc(fmt(p.p)) + ' the period before</span>' : '');
    this.tip.hidden = false;
    const tw = this.tip.offsetWidth, x = this.plot.offsetLeft + g.x(i);
    this.tip.style.left = Math.max(0, Math.min(this.plot.offsetLeft + g.W - tw, x - tw / 2)) + 'px';
  }
  /** The same numbers as a table for screen readers. */
  table() {
    const d = this.data;
    let t = this.el.querySelector<HTMLTableElement>('table.sr-only');
    if (!t) { t = document.createElement('table'); t.className = 'sr-only'; this.el.append(t); }
    t.innerHTML = '<caption>' + esc(d.label + ', ' + d.words) + '</caption><tbody>' + d.points.map((p) => '<tr><th scope="row">' + esc(p.full) + '</th><td>' + (p.v === null ? 'not measured' : esc(fmt(p.v))) + '</td></tr>').join('') + '</tbody>';
  }
}

/** A number counting to its new value, only when it has actually changed. */
function countTo(el: HTMLElement, to: number | null, html: string) {
  const from = el.dataset.n === '' || el.dataset.n === undefined ? null : Number(el.dataset.n);
  el.dataset.n = to === null ? '' : String(to);
  if (to === null || from === null || from === to || still()) { el.innerHTML = html; return; }
  const t0 = performance.now(), dur = 480;
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3;
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step); else el.innerHTML = html;
  };
  requestAnimationFrame(step);
}

const root = document.querySelector<HTMLElement>('[data-ins]');
if (root) {
  const charts = new Map<HTMLElement, Chart>();
  root.querySelectorAll<HTMLElement>('[data-ins-chart]').forEach((el) => {
    try { charts.set(el, new Chart(el, JSON.parse(el.querySelector('script[type="application/json"]')!.textContent || '{}'))); } catch (e) { console.error(e); }
  });

  // Refresh adds fresh=1 for one read; it never stays in the address.
  const here = new URL(location.href);
  if (here.searchParams.has('fresh')) { here.searchParams.delete('fresh'); history.replaceState(history.state, '', here); }

  const stamp = root.querySelector<HTMLElement>('[data-updated]');
  const tick = () => {
    if (!stamp) return;
    const at = Number(stamp.dataset.updated), m = Math.floor((Date.now() - at) / 60_000);
    stamp.querySelector('[data-ago]')!.textContent = m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' hr ago';
  };
  tick(); setInterval(tick, 30_000);

  // Overview: metric and range change in place.
  const main = root.querySelector<HTMLElement>('[data-ins-main]');
  if (main) {
    const chartEl = main.querySelector<HTMLElement>('[data-ins-chart]')!, chart = charts.get(chartEl)!;
    const state = { metric: main.dataset.metric!, range: main.dataset.range!, from: main.dataset.from ?? '', to: main.dataset.to ?? '', team: main.dataset.team !== '0' };
    const query = (extra: Record<string, string> = {}) => {
      const q = new URLSearchParams();
      if (state.range !== '28d') q.set('range', state.range);
      if (state.range === 'custom') { q.set('from', state.from); q.set('to', state.to); }
      if (state.metric !== 'creatives') q.set('metric', state.metric);
      if (!state.team) q.set('team', '0');
      for (const [k, v] of Object.entries(extra)) q.set(k, v);
      return q;
    };
    const paintChart = (d: ChartData) => {
      main.querySelector('[data-c-label]')!.textContent = d.label;
      main.querySelector('[data-c-what]')!.textContent = d.available ? d.what : d.why;
      countTo(main.querySelector<HTMLElement>('[data-c-value]')!, d.value, d.value === null ? '<span class="ins-na">Not measured</span>' : esc(fmt(d.value)));
      main.querySelector('[data-c-delta]')!.innerHTML = deltaHtml(d.delta);
      main.querySelector('[data-c-words]')!.textContent = d.mode === 'total' ? d.deltaWords : (d.distinct ? 'in ' : 'in ') + d.words + (d.deltaWords ? ', ' + d.deltaWords : '');
      main.querySelector<HTMLElement>('[data-c-legend]')!.hidden = !d.points.some((p) => p.p !== null);
      chart.set(d);
      main.querySelectorAll<HTMLElement>('[data-metric]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.metric === d.metric)));
    };
    let asked = 0;
    const load = async (what: 'chart' | 'all') => {
      const mine = ++asked;
      main.dataset.busy = '';
      try {
        const q = query(what === 'chart' ? { chart: '1' } : {});
        const r = await fetch('/api/insights?' + q.toString(), { headers: { accept: 'application/json' } });
        if (!r.ok) throw new Error(String(r.status));
        const d = await r.json();
        if (mine !== asked) return;
        if (what === 'chart') paintChart(d as ChartData);
        else {
          const o = d as { heads: HeadLike[]; more: HeadLike[]; chart: ChartData; updatedAt: number; words: string };
          const heads = main.querySelector<HTMLElement>('[data-heads]')!, more = main.querySelector<HTMLElement>('[data-more]')!;
          const swap = (box: HTMLElement, list: HeadLike[], html: (h: HeadLike, on: boolean) => string, cls: string) => {
            for (const h of list) {
              const old = box.querySelector<HTMLElement>('[data-head="' + h.key + '"]');
              const tmp = document.createElement('div'); tmp.innerHTML = html(h, h.metric === state.metric);
              const next = tmp.firstElementChild as HTMLElement;
              const oldN = old?.querySelector<HTMLElement>('.' + cls), nextN = next.querySelector<HTMLElement>('.' + cls)!;
              if (old && oldN) { const final = nextN.innerHTML; nextN.dataset.n = oldN.dataset.n ?? ''; nextN.innerHTML = oldN.innerHTML; old.replaceWith(next); countTo(nextN, h.value, final); } else box.append(next);
            }
          };
          swap(heads, o.heads, headHtml, 'ins-head__n'); swap(more, o.more, (h) => moreHtml(h), 'ins-more__n');
          paintChart(o.chart);
          if (stamp) { stamp.dataset.updated = String(o.updatedAt); tick(); }
          main.querySelectorAll<HTMLElement>('[data-words]').forEach((el) => (el.textContent = o.words));
        }
        const q2 = query(); const s = q2.toString();
        history.replaceState(history.state, '', location.pathname + (s ? '?' + s : ''));
        root.querySelectorAll<HTMLAnchorElement>('a[data-keep]').forEach((a) => { const u = new URL(a.href); if (state.range !== '28d') u.searchParams.set('range', state.range); else u.searchParams.delete('range'); if (state.range === 'custom') { u.searchParams.set('from', state.from); u.searchParams.set('to', state.to); } else { u.searchParams.delete('from'); u.searchParams.delete('to'); } a.href = u.pathname + u.search; });
      } catch {
        window.opusToast?.('Couldn’t load that. Try again.', { error: true });
      } finally { if (mine === asked) delete main.dataset.busy; }
    };
    main.addEventListener('click', (e) => {
      const m = (e.target as HTMLElement).closest<HTMLElement>('[data-metric]');
      if (m && m.dataset.metric !== state.metric) { state.metric = m.dataset.metric!; void load('chart'); if (m.closest('[data-heads], [data-more]') && chartEl.getBoundingClientRect().top > innerHeight * 0.7) chartEl.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' }); return; }
    });
    root.querySelectorAll<HTMLAnchorElement>('a[data-range]').forEach((a) => a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      state.range = a.dataset.range!;
      root.querySelectorAll<HTMLElement>('a[data-range]').forEach((x) => x.setAttribute('aria-current', String(x === a)));
      root.querySelector<HTMLElement>('[data-custom-on]')?.removeAttribute('aria-current');
      void load('all');
    }));
  }

  // Custom range: a small panel under the range row.
  const customBtn = root.querySelector<HTMLElement>('[data-custom-toggle]'), custom = root.querySelector<HTMLElement>('[data-custom]');
  customBtn?.addEventListener('click', () => { if (custom) { custom.hidden = !custom.hidden; customBtn.setAttribute('aria-expanded', String(!custom.hidden)); if (!custom.hidden) custom.querySelector<HTMLInputElement>('input')?.focus(); } });

  // A milestone passed since this browser last looked is marked once, quietly.
  try {
    const KEY = 'opus.insights.reached';
    const seen = JSON.parse(localStorage.getItem(KEY) || 'null') as Record<string, number> | null;
    const now: Record<string, number> = {};
    let said = false;
    root.querySelectorAll<HTMLElement>('[data-milestone]').forEach((el) => {
      const k = el.dataset.milestone!, reached = Number(el.dataset.reached || 0);
      now[k] = reached;
      if (seen && reached > (seen[k] ?? 0)) {
        el.classList.add('is-new');
        if (!said) { said = true; window.opusToast?.(fmt(reached) + ' ' + (el.dataset.noun ?? '') + '.'); }
      }
    });
    if (Object.keys(now).length) localStorage.setItem(KEY, JSON.stringify({ ...(seen ?? {}), ...now }));
  } catch { /* private mode: no celebration, nothing lost */ }
}

declare global { interface Window { opusToast?: (t: string, o?: { error?: boolean }) => void } }
export { pctText, signed };
