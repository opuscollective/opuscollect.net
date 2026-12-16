/**
 * The Opus waveform (PROPOSAL, playground /lab/player). One canvas, three treatments of the same measured audio:
 *   precision   the thinnest crisp vertical strokes (whole device pixels), loudness as a brighter core inside each stroke
 *   continuous  the envelope as two unbroken hairlines, a sound's signature
 *   line        one hairline from edge to edge that opens into the waveform where there is sound and closes again
 * The shape is rendered once into an off-screen mask and tinted; a frame only composites, so playback costs three
 * drawImage calls. Nothing bounces: the shape never moves with the music, only light does.
 */
import { columns, strokePlan, type Peaks } from '@/lib/sound';

export type WaveStyle = 'precision' | 'continuous' | 'line';
const EMPTY: Peaks = { n: 0, hi: new Float32Array(0), lo: new Float32Array(0), rms: new Float32Array(0) };
const ease = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

export class Wave {
  style: WaveStyle = 'precision';
  /** 0..1 through the sound. */
  progress = 0;
  /** 0..1 where the pointer is, or null. */
  hover: number | null = null;
  /** 0 a flat line, 1 the full waveform (the reveal runs between). */
  reveal = 1;
  /** 0..1, how bright the light behind the playhead is (follows loudness while playing, falls to 0 at rest). */
  glow = 0;
  /** Strokes of space between strokes, Precision only: 2 is fine, 1 is the densest. */
  gap = 2;
  /** One pass of light from the start to the playhead, 0..1, or -1 when not running. */
  sheen = -1;

  private peaks: Peaks = EMPTY;
  private ctx: CanvasRenderingContext2D;
  private mask = document.createElement('canvas');
  private layers: Record<'base' | 'lit' | 'hot', HTMLCanvasElement> = { base: document.createElement('canvas'), lit: document.createElement('canvas'), hot: document.createElement('canvas') };
  private ink = { base: 'rgba(255,255,255,.3)', lit: '#fff', hot: '#fff' };
  private w = 0; private h = 0; private dpr = 1; private dirty = true; private drawn = -1;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  setPeaks(p: Peaks | null): void { this.peaks = p ?? EMPTY; this.dirty = true; }
  setStyle(s: WaveStyle): void { if (s !== this.style) { this.style = s; this.dirty = true; } }
  setGap(g: number): void { if (g !== this.gap) { this.gap = g; this.dirty = true; } }

  /** Read the size and the inks (CSS: --wv-base, --wv-lit, --wv-hot on the canvas). Call on resize and theme change. */
  measure(): boolean {
    const r = this.canvas.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    const cs = getComputedStyle(this.canvas), pick = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
    const ink = { base: pick('--wv-base', this.ink.base), lit: pick('--wv-lit', this.ink.lit), hot: pick('--wv-hot', this.ink.hot) };
    if (!w || !h) return false;
    const pl = parseFloat(cs.getPropertyValue('--wv-pad-l')), pr = parseFloat(cs.getPropertyValue('--wv-pad-r'));
    const pads: [number, number] | null = Number.isFinite(pl) || Number.isFinite(pr) ? [pl || 0, pr || 0] : null;
    if ((pads?.[0] ?? -1) !== (this.pads?.[0] ?? -1) || (pads?.[1] ?? -1) !== (this.pads?.[1] ?? -1)) { this.pads = pads; this.dirty = true; }
    if (w !== this.w || h !== this.h || dpr !== this.dpr || ink.base !== this.ink.base || ink.lit !== this.ink.lit || ink.hot !== this.ink.hot) {
      this.w = w; this.h = h; this.dpr = dpr; this.ink = ink;
      this.canvas.width = w; this.canvas.height = h;
      this.dirty = true;
    }
    return true;
  }

  /** The Line keeps a stretch of plain line before and after the sound (CSS: --wv-pad-l, --wv-pad-r, else 4.5%). */
  private pads: [number, number] | null = null;
  private get inL(): number { return this.style !== 'line' ? 0 : this.pads ? Math.round(this.pads[0] * this.dpr) : Math.round(this.w * 0.045); }
  private get inR(): number { return this.style !== 'line' ? 0 : this.pads ? Math.round(this.pads[1] * this.dpr) : Math.round(this.w * 0.045); }
  private get span(): number { return Math.max(1, this.w - this.inL - this.inR); }
  /** Pointer position (CSS px from the canvas's left) to 0..1 of the sound. */
  at(cssX: number): number { return Math.max(0, Math.min(1, (cssX * this.dpr - this.inL) / this.span)); }
  /** 0..1 of the sound to CSS px, for the floating time. */
  xOf(p: number): number { return (this.inL + this.span * p) / this.dpr; }

  private shape(): void {
    const { w, h, dpr } = this, m = this.mask, mid = Math.round(h / 2), half = h / 2 - dpr;
    m.width = w; m.height = h;
    const c = m.getContext('2d')!, a = this.inL, span = this.span, r = this.reveal;
    // The reveal travels left to right: each column opens a little after the one before it.
    const open = (u: number) => (r >= 1 ? 1 : ease(r * 1.7 - u * 0.7));
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#fff'; c.strokeStyle = '#fff';

    if (this.style === 'precision') {
      const plan = strokePlan(dpr, w / dpr, this.gap), cols = columns(this.peaks, plan.count), sw = plan.stroke;
      for (let i = 0; i < plan.count; i++) {
        const u = i / plan.count, k = open(u), x = i * plan.pitch;
        const up = Math.max(sw / 2, cols.hi[i]! * half * k), dn = Math.max(sw / 2, cols.lo[i]! * half * k), core = cols.rms[i]! * half * k;
        // Contrast comes from the ink, never from width: the reach of each stroke is 0.72 of the core's ink.
        c.globalAlpha = 0.72; c.fillRect(x, Math.round(mid - up), sw, Math.max(sw, Math.round(up + dn)));
        if (core > sw) { c.globalAlpha = 1; c.fillRect(x, Math.round(mid - core), sw, Math.round(core * 2)); }
      }
    } else if (this.style === 'continuous') {
      const step = Math.max(2, Math.round(dpr * 1.5)), n = Math.max(2, Math.floor(w / step)), cols = columns(this.peaks, n);
      const y = (v: Float32Array, i: number, sign: number) => {
        // Three-point smoothing, so the contour reads as one gesture; the peaks themselves are untouched.
        const s = (v[Math.max(0, i - 1)]! + v[i]! * 2 + v[Math.min(n - 1, i + 1)]!) / 4;
        return mid + sign * s * half * open(i / n);
      };
      const trace = (v: Float32Array, sign: number, move: boolean) => {
        for (let i = 0; i < n; i++) {
          const x = (i / (n - 1)) * w, yy = y(v, i, sign);
          if (!i) { if (move) c.moveTo(x, yy); else c.lineTo(x, yy); continue; }
          const px = ((i - 1) / (n - 1)) * w, py = y(v, i - 1, sign);
          c.quadraticCurveTo(px, py, (px + x) / 2, (py + yy) / 2);
          if (i === n - 1) c.lineTo(x, yy);
        }
      };
      c.beginPath(); trace(cols.hi, -1, true);
      for (let i = n - 1; i >= 0; i--) c.lineTo((i / (n - 1)) * w, y(cols.lo, i, 1));
      c.closePath(); c.globalAlpha = 0.1; c.fill();
      c.globalAlpha = 0.45; c.fillRect(0, mid - Math.max(1, Math.round(dpr / 2)) / 2, w, Math.max(1, Math.round(dpr / 2)));
      c.globalAlpha = 1; c.lineWidth = Math.max(1, dpr * 0.75); c.lineJoin = 'round';
      c.beginPath(); trace(cols.hi, -1, true); c.stroke();
      c.beginPath(); trace(cols.lo, 1, true); c.stroke();
    } else {
      // The Line: one stroke, never lifted. It swings between each moment's highest and lowest sample, so where the
      // audio is silent it is simply the line, and where it is dense it becomes filigree.
      const step = Math.max(1, Math.round(dpr)), n = Math.max(2, Math.floor(span / step)), cols = columns(this.peaks, n);
      c.lineWidth = Math.max(1, Math.round(dpr / 2)); c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, mid); c.lineTo(a, mid);
      for (let i = 0; i < n; i++) {
        const k = open(i / n), x = a + (i / (n - 1)) * span;
        c.lineTo(x, i % 2 ? mid + cols.lo[i]! * half * k : mid - cols.hi[i]! * half * k);
      }
      c.lineTo(a + span, mid); c.lineTo(w, mid);
      c.globalAlpha = 1; c.stroke();
    }

    for (const key of ['base', 'lit', 'hot'] as const) {
      const l = this.layers[key]; l.width = w; l.height = h;
      const lc = l.getContext('2d')!;
      lc.drawImage(m, 0, 0);
      lc.globalCompositeOperation = 'source-in'; lc.fillStyle = this.ink[key]; lc.fillRect(0, 0, w, h);
    }
    this.dirty = false;
  }

  /** Mark the shape stale (the reveal changed). */
  touch(): void { this.dirty = true; }

  draw(): void {
    if (!this.w && !this.measure()) return;
    if (this.dirty || this.drawn !== this.reveal) { this.shape(); this.drawn = this.reveal; }
    const { ctx, w, h, dpr } = this, a = this.inL, px = Math.round(a + this.span * this.progress);
    ctx.clearRect(0, 0, w, h);
    const started = this.progress > 0 || this.glow > 0.01;
    const cut = started ? px : 0;
    if (cut > 0) ctx.drawImage(this.layers.lit, 0, 0, cut, h, 0, 0, cut, h);
    if (cut < w) ctx.drawImage(this.layers.base, cut, 0, w - cut, h, cut, 0, w - cut, h);

    // Light: the played audio nearest the playhead is the brightest, and it follows the loudness of the moment.
    const band = (centre: number, reach: number, strength: number) => {
      const slices = 10, sw = Math.max(1, Math.round(reach / slices));
      for (let i = 0; i < slices; i++) {
        const x = centre - (i + 1) * sw, x0 = Math.max(0, x), ww = Math.min(sw, x + sw - x0);
        if (ww <= 0) continue;
        ctx.globalAlpha = strength * Math.pow(1 - i / slices, 1.6);
        ctx.drawImage(this.layers.hot, x0, 0, ww, h, x0, 0, ww, h);
      }
      ctx.globalAlpha = 1;
    };
    if (started && this.glow > 0.01) band(px, 110 * dpr, 0.35 + this.glow * 0.65);
    if (this.sheen >= 0 && this.sheen <= 1 && px > 0) band(Math.round(px * this.sheen), 70 * dpr, 0.9 * Math.sin(this.sheen * Math.PI));

    if (started) {
      // The playhead: one device-pixel-true hairline with a soft halo.
      const lw = Math.max(1, Math.round(dpr / 2)), halo = ctx.createLinearGradient(px - 7 * dpr, 0, px + 7 * dpr, 0);
      halo.addColorStop(0, 'transparent'); halo.addColorStop(0.5, this.ink.hot); halo.addColorStop(1, 'transparent');
      ctx.globalAlpha = 0.1 + this.glow * 0.2; ctx.fillStyle = halo; ctx.fillRect(px - 7 * dpr, 0, 14 * dpr, h);
      ctx.globalAlpha = 1; ctx.fillStyle = this.ink.hot; ctx.fillRect(px - Math.floor(lw / 2), 0, lw, h);
    }
    if (this.hover !== null) {
      const hx = Math.round(a + this.span * this.hover), lw = Math.max(1, Math.round(dpr / 2));
      ctx.globalAlpha = 0.45; ctx.fillStyle = this.ink.lit; ctx.fillRect(hx, 0, lw, h); ctx.globalAlpha = 1;
    }
  }
}
