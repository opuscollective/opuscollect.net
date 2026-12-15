/**
 * The Line: Opus's one recurring stroke. It is always the same line: it is drawn, it becomes another shape (a check,
 * a waveform, an arc between two places, a ring), and light crosses it once when something is finished.
 * A shape is 96 points, so any shape can become any other. Styles: `.ln` in src/styles/motion.css.
 */
import { springAt } from '@/lib/motion-language';
import { clock, mode } from './core';

const NS = 'http://www.w3.org/2000/svg';
export const N = 96;
export type Pts = Float32Array;
type XY = readonly [number, number];

/** N points spread evenly along a polyline. */
export function along(keys: readonly XY[], n = N): Pts {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < keys.length; i++) { const d = Math.hypot(keys[i]![0] - keys[i - 1]![0], keys[i]![1] - keys[i - 1]![1]); seg.push(d); total += d; }
  const out = new Float32Array(n * 2);
  let k = 0, acc = 0;
  for (let i = 0; i < n; i++) {
    const at = (i / (n - 1)) * total;
    while (k < seg.length - 1 && acc + seg[k]! < at) { acc += seg[k]!; k++; }
    const t = seg[k] ? Math.min(1, (at - acc) / seg[k]!) : 0, a = keys[k]!, b = keys[k + 1] ?? a;
    out[i * 2] = a[0] + (b[0] - a[0]) * t; out[i * 2 + 1] = a[1] + (b[1] - a[1]) * t;
  }
  return out;
}

/** The shapes the Line takes. All in the pixels of its own box. */
export const shape = {
  flat: (x1: number, x2: number, y: number): Pts => along([[x1, y], [x2, y]]),
  /** A check that fits a square of side `s` centred on (cx, cy). */
  check: (cx: number, cy: number, s: number): Pts => along([[cx - s * 0.44, cy + s * 0.04], [cx - s * 0.13, cy + s * 0.34], [cx + s * 0.46, cy - s * 0.34]]),
  /** An arc from one point to another, bowing upward by `bow` (a flight path, a connection). */
  arc: (x1: number, y1: number, x2: number, y2: number, bow: number): Pts => {
    const keys: XY[] = [];
    for (let i = 0; i <= 48; i++) { const t = i / 48, u = 1 - t; keys.push([u * u * x1 + 2 * u * t * ((x1 + x2) / 2) + t * t * x2, u * u * y1 + 2 * u * t * ((y1 + y2) / 2 - bow * 2) + t * t * y2]); }
    return along(keys);
  },
  /** A closed ring, starting at nine o'clock and going over the top, so a flat line rolls up into it. */
  ring: (cx: number, cy: number, r: number): Pts => {
    const out = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { const a = Math.PI + (i / (N - 1)) * Math.PI * 2; out[i * 2] = cx + Math.cos(a) * r; out[i * 2 + 1] = cy + Math.sin(a) * r; }
    return out;
  },
  /** A waveform across x1..x2 from peaks (0..1), as one continuous stroke. */
  wave: (x1: number, x2: number, y: number, amp: number, peaks: readonly number[]): Pts => {
    const out = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), p = peaks[Math.min(peaks.length - 1, Math.floor(t * peaks.length))] ?? 0, edge = Math.min(1, t * 9, (1 - t) * 9);
      out[i * 2] = x1 + (x2 - x1) * t; out[i * 2 + 1] = y + (i % 2 ? -1 : 1) * p * amp * edge;
    }
    return out;
  },
};

export interface LineMove { ms?: number; bounce?: number; a?: number; b?: number; delay?: number }

export class Line {
  readonly el: SVGSVGElement;
  private paths: SVGPathElement[] = [];
  private pts: Pts = new Float32Array(N * 2);
  private a = 0; private b = 0;
  private raf = 0; private timer = 0;
  private refit: (() => Pts) | null = null;
  w = 0; h = 0;

  constructor(readonly host: HTMLElement) {
    this.el = document.createElementNS(NS, 'svg');
    this.el.setAttribute('class', 'ln'); this.el.setAttribute('aria-hidden', 'true');
    for (const c of ['halo', 'track', 'ink', 'hi']) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('class', 'ln__' + c); p.setAttribute('pathLength', '1');
      this.el.append(p); this.paths.push(p);
    }
    host.append(this.el);
    this.fit();
    // The box changed (rotation, resize): the shape is worked out again from where things are now.
    if ('ResizeObserver' in window) new ResizeObserver(() => { const w = this.w; this.fit(); if (this.refit && w && w !== this.w && !this.raf) this.set(this.refit(), this.a, this.b); }).observe(host);
  }

  /** Measure the box. Call before working out a shape. */
  fit(): this {
    this.w = this.host.clientWidth; this.h = this.host.clientHeight;
    this.el.setAttribute('viewBox', '0 0 ' + (this.w || 1) + ' ' + (this.h || 1));
    return this;
  }
  /** A point inside the Line's box for the centre of another element (an avatar, a slot). */
  centre(of: Element): { x: number; y: number; r: number } {
    const b = this.host.getBoundingClientRect(), r = of.getBoundingClientRect();
    return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2, r: r.width / 2 };
  }

  private paint(): void {
    let d = 'M';
    for (let i = 0; i < N; i++) d += (i ? 'L' : '') + this.pts[i * 2]!.toFixed(1) + ' ' + this.pts[i * 2 + 1]!.toFixed(1);
    const len = Math.max(0, this.b - this.a), ink = this.paths[2]!, halo = this.paths[0]!;
    for (const p of this.paths) p.setAttribute('d', d);
    for (const p of [ink, halo]) { p.style.strokeDasharray = len + ' 2'; p.style.strokeDashoffset = String(-this.a); p.style.visibility = len < 0.004 ? 'hidden' : ''; }
  }

  /** Put the Line somewhere at once. `shape` may be a function, kept so the Line can re-measure after a resize. */
  set(pts: Pts | (() => Pts), a = 0, b = 1): this {
    this.stop();
    if (typeof pts === 'function') { this.refit = pts; pts = pts(); } else this.refit = null;
    this.pts = pts.slice(); this.a = a; this.b = b; this.paint();
    return this;
  }

  /** Become another shape and/or draw to a new extent. Resolves when it has settled (at once when motion is off). */
  to(pts: Pts | (() => Pts) | null, o: LineMove = {}): Promise<void> {
    this.stop();
    const fn = typeof pts === 'function' ? pts : null;
    const target = fn ? fn() : (pts as Pts | null) ?? this.pts;
    if (pts) this.refit = fn;
    const from = this.pts.slice(), a0 = this.a, b0 = this.b, a1 = o.a ?? this.a, b1 = o.b ?? this.b;
    const ms = (o.ms ?? 760) * clock.slow, bounce = o.bounce ?? 0.3;
    if (mode() !== 'full' || ms <= 0) { this.pts = target.slice(); this.a = a1; this.b = b1; this.paint(); return Promise.resolve(); }
    return new Promise((done) => {
      const run = () => {
        const t0 = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - t0) / ms), s = pts ? springAt(t, bounce) : 1 - Math.pow(1 - t, 3), e = 1 - Math.pow(1 - t, 3);
          if (pts) for (let i = 0; i < N * 2; i++) this.pts[i] = from[i]! + (target[i]! - from[i]!) * s;
          this.a = a0 + (a1 - a0) * e; this.b = b0 + (b1 - b0) * e;
          this.paint();
          if (t < 1) this.raf = requestAnimationFrame(step); else { this.raf = 0; done(); }
        };
        this.raf = requestAnimationFrame(step);
      };
      if (o.delay) this.timer = window.setTimeout(run, o.delay * clock.slow); else run();
    });
  }

  /** Light crosses the Line once, along what is drawn. */
  sheen(ms = 900, delay = 0): void {
    if (mode() !== 'full') return;
    const hi = this.paths[3]!, len = 0.14;
    hi.style.strokeDasharray = len + ' 3';
    hi.animate([{ strokeDashoffset: len - this.a, opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.75 }, { strokeDashoffset: -this.b, opacity: 0 }], { duration: ms * clock.slow, delay: delay * clock.slow, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' });
  }

  /** Flags the stylesheet reads: `track` (show the whole path faintly), `open` (a request: dashed), `now` (Live red), `ok`. */
  flag(name: 'track' | 'open' | 'now' | 'ok', on: boolean): this { this.el.toggleAttribute('data-' + name, on); return this; }

  stop(): void {
    cancelAnimationFrame(this.raf); clearTimeout(this.timer); this.raf = 0;
    this.paths[3]!.getAnimations().forEach((x) => x.cancel());
  }
  clear(): this { this.stop(); this.refit = null; this.a = 0; this.b = 0; this.paint(); for (const f of ['track', 'open', 'now', 'ok'] as const) this.flag(f, false); return this; }
}
