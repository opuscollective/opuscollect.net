/**
 * The Opus waveform (PROPOSAL, playground /lab/player). One canvas, three treatments of the same measured audio:
 *   precision   the thinnest crisp vertical strokes (whole device pixels), loudness as a brighter core inside each stroke
 *   continuous  the envelope as two unbroken hairlines, a sound's signature
 *   line        one hairline from edge to edge that opens into the waveform where there is sound and closes again
 * and the playback bar (`bar`, the default since Bogo 2026-12-16: "a thin, elegant playback bar rather than relying on
 * prominent waveforms"): a fine rounded track, what has played lit in the ink with the artwork's colour faintly behind
 * the playhead; under a pointer or a finger it thickens a little and a small silver handle appears.
 * The shape is rendered once into an off-screen mask and tinted; a frame only composites, so playback costs three
 * drawImage calls. Nothing bounces: the shape never moves with the music, only light does.
 */
import { columns, strokePlan, type Peaks } from '@/lib/sound';

/** The waveform treatments, then the four progress indicators (Bogo 2026-12-16: thread = "The Line", liquid = "Liquid
 *  Silver", pulse = "The Pulse", horizon = "Horizon"). An indicator is drawn fresh each frame; it is a few strokes. */
export type WaveStyle = 'bar' | 'precision' | 'continuous' | 'line' | 'thread' | 'liquid' | 'pulse' | 'horizon';
const INDICATORS = new Set<WaveStyle>(['bar', 'thread', 'liquid', 'pulse', 'horizon']);
const EMPTY: Peaks = { n: 0, hi: new Float32Array(0), lo: new Float32Array(0), rms: new Float32Array(0) };
const ease = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

export class Wave {
  style: WaveStyle = 'bar';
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
  /** 0..1, how much the sound is moving right now (1 playing, settling to 0 when it stops). Indicators only. */
  live = 0;
  /** The sound's length in seconds (The Pulse shows the moment being heard, so it needs to know how long a moment is). */
  seconds = 0;
  /** Two of the artwork's colours as "r g b", for the restrained light an indicator may carry. */
  tint: [string, string] = ['214 218 226', '170 174 184'];
  /** A finger or a pressed mouse is on it (the bar thickens and shows its handle). */
  held = false;
  /** False when motion is reduced or off: the bar's handle is simply there, it does not grow. */
  animate = true;
  private fat = 0;
  /** True while an indicator still has something of its own in motion (a spring coming to rest). */
  busy = false;
  private bx = -1; private bv = 0; private lastT = 0; private wobAt = -1; private wasFast = false; private flow = 0;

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
  private get inL(): number { return INDICATORS.has(this.style) ? Math.round((this.style === 'bar' ? 6 : 9) * this.dpr) : this.style !== 'line' ? 0 : this.pads ? Math.round(this.pads[0] * this.dpr) : Math.round(this.w * 0.045); }
  private get inR(): number { return INDICATORS.has(this.style) ? Math.round((this.style === 'bar' ? 6 : 9) * this.dpr) : this.style !== 'line' ? 0 : this.pads ? Math.round(this.pads[1] * this.dpr) : Math.round(this.w * 0.045); }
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

  draw(now = performance.now()): void {
    if (!this.w && !this.measure()) return;
    if (INDICATORS.has(this.style)) { this.indicator(now); return; }
    this.busy = false;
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

  // ---- The four indicators. Progress, seeking and the times are the card's and are exact whatever is drawn here.

  private indicator(now: number): void {
    const { ctx, w, h, dpr } = this, a = this.inL, span = this.span, mid = Math.round(h / 2);
    const dt = this.lastT ? Math.min(0.05, Math.max(0.001, (now - this.lastT) / 1000)) : 0.016; this.lastT = now;
    const open = ease(this.reveal), end = a + span * open, px = a + span * this.progress;
    const started = this.reveal > 0 && (this.progress > 0 || this.live > 0.01);
    const hair = Math.max(1, Math.round(dpr / 2)), lit = Math.max(1, Math.round(dpr));
    const rgb = (c: string, al: number) => 'rgb(' + c + ' / ' + al + ')';
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    this.flow += dt * this.live;
    this.busy = false;

    if (this.style === 'bar') {
      // The playback bar. At rest: a 3px track, the played part lit. Touched: 5px and a silver handle.
      const want = this.hover !== null || this.held ? 1 : 0;
      if (!this.animate || Math.abs(want - this.fat) < 0.02) this.fat = want; else { this.fat += (want - this.fat) * Math.min(1, dt * 18); this.busy = true; }
      const th = Math.max(2, Math.round((3 + 2 * this.fat) * dpr)), y0 = mid - th / 2, r = th / 2;
      const run = (x0: number, x1: number) => { ctx.beginPath(); ctx.roundRect(x0, y0, Math.max(th, x1 - x0), th, r); };
      run(a - r, end + r); ctx.fillStyle = this.ink.base; ctx.globalAlpha = 0.42; ctx.fill(); ctx.globalAlpha = 1;
      if (this.hover !== null && !this.held && this.hover > this.progress) { run(a - r, a + span * this.hover); ctx.fillStyle = this.ink.base; ctx.globalAlpha = 0.3; ctx.fill(); ctx.globalAlpha = 1; }
      if (started && px > a) {
        ctx.save(); run(a - r, end + r); ctx.clip();
        ctx.fillStyle = this.ink.lit; ctx.fillRect(a - r, y0, px - a + r, th);
        // The artwork's colour in the stretch just played, stronger with the loudness of the moment.
        if (this.glow > 0.01) {
          const reach = 140 * dpr, g = ctx.createLinearGradient(px - reach, 0, px, 0);
          g.addColorStop(0, rgb(this.tint[0], 0)); g.addColorStop(1, rgb(this.tint[0], 0.35 + this.glow * 0.45));
          ctx.fillStyle = g; ctx.fillRect(Math.max(a - r, px - reach), y0, Math.min(reach, px - a + r), th);
        }
        ctx.restore();
      }
      if (this.fat > 0.02 && this.reveal > 0) {
        const kr = 6 * dpr * this.fat, kx = Math.max(a, Math.min(a + span, px));
        ctx.save(); ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'; ctx.shadowBlur = 4 * dpr; ctx.shadowOffsetY = dpr;
        const kg = ctx.createLinearGradient(0, mid - kr, 0, mid + kr);
        kg.addColorStop(0, '#ffffff'); kg.addColorStop(0.5, '#dfe1e5'); kg.addColorStop(1, '#b4b7bd');
        ctx.beginPath(); ctx.arc(kx, mid, kr, 0, Math.PI * 2); ctx.fillStyle = kg; ctx.fill(); ctx.restore();
        ctx.beginPath(); ctx.arc(kx, mid, kr, 0, Math.PI * 2); ctx.lineWidth = Math.max(1, dpr * 0.5); ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)'; ctx.stroke();
      }
      return;
    }
    if (this.style === 'thread') {
      // 01 The Line: a hairline. What has played is lit; what remains is barely there; the playhead is a silver tick.
      ctx.fillStyle = this.ink.base; ctx.globalAlpha = 0.55; ctx.fillRect(a, mid - hair / 2, end - a, hair);
      ctx.globalAlpha = 1;
      if (started) {
        // The artwork's colour, faintly, in the stretch just played.
        const reach = 150 * dpr, g = ctx.createLinearGradient(px - reach, 0, px, 0);
        g.addColorStop(0, rgb(this.tint[0], 0)); g.addColorStop(1, rgb(this.tint[0], 0.2 + this.glow * 0.3));
        ctx.fillStyle = g; ctx.fillRect(Math.max(a, px - reach), mid - 3 * dpr, Math.min(reach, px - a), 6 * dpr);
        ctx.fillStyle = this.ink.lit; ctx.fillRect(a, mid - lit / 2, px - a, lit);
      }
      this.tick(px, mid, started ? 1 : 0.55);
    } else if (this.style === 'liquid') {
      // 02 Liquid Silver: a fine tube of metal. Its leading drop follows on a spring, stretches with speed and settles.
      if (this.bx < 0) this.bx = px;
      const k = 260, c = 24;
      this.bv += (k * (px - this.bx) - c * this.bv) * dt; this.bx += this.bv * dt;
      if (Math.abs(px - this.bx) < 0.3 && Math.abs(this.bv) < 2) { this.bx = px; this.bv = 0; } else this.busy = true;
      const speed = Math.min(1, Math.abs(this.bv) / dpr / 700);
      if (speed > 0.25) this.wasFast = true; else if (this.wasFast && speed < 0.06) { this.wasFast = false; this.wobAt = now; }
      const wt = this.wobAt < 0 ? 9 : (now - this.wobAt) / 1000, wob = wt < 0.9 ? Math.exp(-6 * wt) * Math.sin(wt * 30) * 0.16 : 0;
      if (wt < 0.9) this.busy = true;
      const bx = Math.max(a, Math.min(a + span, this.bx)), th = Math.max(2, Math.round(3.5 * dpr)), y0 = mid - th / 2;
      const bar = (x0: number, x1: number) => { ctx.beginPath(); ctx.roundRect(x0, y0, Math.max(th, x1 - x0), th, th / 2); };
      ctx.globalAlpha = 0.3; ctx.fillStyle = this.ink.base; bar(a - th / 2, end + th / 2); ctx.fill(); ctx.globalAlpha = 1;
      if (this.reveal > 0) {
        const chrome = ctx.createLinearGradient(0, y0, 0, y0 + th);
        chrome.addColorStop(0, '#ffffff'); chrome.addColorStop(0.38, '#dfe2e6'); chrome.addColorStop(0.62, '#8b8f97'); chrome.addColorStop(1, '#c9ccd2');
        bar(a - th / 2, bx); ctx.fillStyle = chrome; ctx.fill();
        ctx.lineWidth = Math.max(1, dpr * 0.5); ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)'; ctx.stroke();
        // Light sliding along the metal, only while the sound moves.
        const len = bx - a;
        if (len > 24 * dpr) for (let i = 0; i < 2; i++) {
          const u = (this.flow * (0.05 + i * 0.027) + i * 0.47) % 1, x = a + u * len, r = 16 * dpr, fade = Math.sin(u * Math.PI);
          const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
          g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,' + (0.85 * fade).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g; ctx.fillRect(Math.max(a, x - r), y0, Math.min(2 * r, a + len - (x - r)), Math.max(1, th * 0.45));
        }
        // The drop.
        const R = 5.5 * dpr, rx = R * (1 + speed * 0.9 + wob), ry = R * (1 - speed * 0.28 - wob * 0.6);
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.38)'; ctx.shadowBlur = 5 * dpr; ctx.shadowOffsetY = 1.2 * dpr;
        ctx.beginPath(); ctx.ellipse(bx, mid, rx, ry, 0, 0, Math.PI * 2);
        const drop = ctx.createRadialGradient(bx - rx * 0.3, mid - ry * 0.45, 0, bx, mid, Math.max(rx, ry) * 1.05);
        drop.addColorStop(0, '#ffffff'); drop.addColorStop(0.35, '#e4e6ea'); drop.addColorStop(0.75, '#9a9ea6'); drop.addColorStop(1, '#70747c');
        ctx.fillStyle = drop; ctx.fill();
        ctx.restore();
        ctx.beginPath(); ctx.ellipse(bx, mid, rx, ry, 0, 0, Math.PI * 2); ctx.lineWidth = Math.max(1, dpr * 0.5); ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)'; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(bx - rx * 0.28, mid - ry * 0.42, rx * 0.3, ry * 0.2, -0.5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'; ctx.fill();
      }
    } else if (this.style === 'pulse') {
      // 03 The Pulse: a still line. Only the moment being heard moves: the measured audio around now, a few points wide.
      const R = 26 * dpr, amp = (Math.min(h / 2 - 2 * dpr, 14 * dpr) * this.live) / this.loudest(), p = this.peaks, has = p.n > 0 && amp > 0.4;
      const x0 = Math.max(a, px - R), x1 = Math.min(end, px + R);
      ctx.fillStyle = this.ink.base; ctx.globalAlpha = 0.8;
      if (has) { if (x1 < end) ctx.fillRect(x1, mid - hair / 2, end - x1, hair); if (px < a + 0.5) ctx.fillRect(a, mid - hair / 2, 0, hair); }
      else ctx.fillRect(Math.max(a, started ? px : a), mid - hair / 2, end - Math.max(a, started ? px : a), hair);
      ctx.globalAlpha = 1;
      if (started) { ctx.fillStyle = this.ink.lit; ctx.fillRect(a, mid - lit / 2, (has ? x0 : px) - a, lit); }
      if (has) {
        const at = this.progress * p.n, each = (2 * R) / 22, base = Math.floor(at), off = at - base;
        const trace = (from: number, to: number, style: string, alpha: number, lw: number) => {
          ctx.beginPath();
          let first = true;
          for (let i = -12; i <= 12; i++) {
            const x = px + (i - off) * each;
            if (x < from - each || x > to + each) continue;
            const u = (x - px) / R, env = Math.abs(u) >= 1 ? 0 : (1 - u * u) * (1 - u * u), j = base + i;
            const v = j < 0 || j >= p.n ? 0 : ((j & 1) ? p.lo[j]! : -p.hi[j]!);
            const y = mid + v * amp * env, cx = Math.max(from, Math.min(to, x));
            if (first) { ctx.moveTo(cx, x < from || x > to ? mid : y); first = false; } else ctx.lineTo(cx, x < from || x > to ? mid : y);
          }
          ctx.globalAlpha = alpha; ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.stroke(); ctx.globalAlpha = 1;
        };
        trace(x0, px, this.ink.lit, 1, lit);
        trace(px, x1, this.ink.base, 0.9, hair);
      }
      // At rest the moment is one point.
      const r = (3 - this.live * 1.4) * dpr;
      ctx.beginPath(); ctx.arc(px, mid, r, 0, Math.PI * 2); ctx.fillStyle = this.ink.hot; ctx.globalAlpha = started ? 1 : 0.6; ctx.fill(); ctx.globalAlpha = 1;
    } else {
      // 04 Horizon: the lit edge of a planet. A shallow arc, a thin atmosphere over what has played, light travelling along it.
      const sag = Math.min(h * 0.3, 9 * dpr), cx = a + span / 2, half = span / 2;
      const yOf = (x: number) => { const u = (x - cx) / half; return mid + sag / 2 - sag * (1 - u * u); };
      const arc = (from: number, to: number) => { ctx.beginPath(); const n = Math.max(2, Math.ceil((to - from) / (6 * dpr))); for (let i = 0; i <= n; i++) { const x = from + ((to - from) * i) / n; if (i) ctx.lineTo(x, yOf(x)); else ctx.moveTo(x, yOf(x)); } };
      arc(a, Math.max(a + 1, end)); ctx.strokeStyle = this.ink.base; ctx.globalAlpha = 0.8; ctx.lineWidth = hair; ctx.stroke(); ctx.globalAlpha = 1;
      if (started && px > a + 1) {
        const air = 11 * dpr, top = mid - sag / 2 - air;
        ctx.save();
        arc(a, px); ctx.lineTo(px, top); ctx.lineTo(a, top); ctx.closePath(); ctx.clip();
        // The atmosphere is densest at the playhead and thins behind it.
        const along = ctx.createLinearGradient(Math.max(a, px - 260 * dpr), 0, px, 0);
        along.addColorStop(0, rgb(this.tint[0], 0.05)); along.addColorStop(1, rgb(this.tint[0], 0.26 + this.glow * 0.2));
        ctx.fillStyle = along; ctx.fillRect(a, top, px - a, air + sag);
        const up = ctx.createLinearGradient(0, top, 0, top + air + sag);
        up.addColorStop(0, '#000'); up.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = up; ctx.fillRect(a, top, px - a, air + sag);
        ctx.restore();
        arc(a, px); ctx.strokeStyle = this.ink.lit; ctx.lineWidth = lit; ctx.stroke();
        if (this.live > 0.02) {
          // One soft light crossing the lit arc, slowly.
          const u = (this.flow * 0.16) % 1, x = a + u * (px - a), r = 46 * dpr, g = ctx.createLinearGradient(x - r, 0, x + r, 0), al = 0.75 * Math.sin(u * Math.PI) * this.live;
          g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, this.ink.hot); g.addColorStop(1, 'rgba(255,255,255,0)');
          arc(Math.max(a, x - r), Math.min(px, x + r)); ctx.strokeStyle = g; ctx.globalAlpha = al; ctx.lineWidth = lit + hair; ctx.stroke(); ctx.globalAlpha = 1;
        }
      }
      // The playhead is first light: a point, a short flare along the edge.
      const y = yOf(px), fl = 16 * dpr, f = ctx.createLinearGradient(px - fl, 0, px + fl, 0);
      f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(0.5, this.ink.hot); f.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = started ? 0.9 : 0.5; ctx.fillStyle = f; ctx.fillRect(px - fl, y - lit / 2 - hair / 2, fl * 2, lit + hair);
      const halo = ctx.createRadialGradient(px, y, 0, px, y, 8 * dpr);
      halo.addColorStop(0, rgb(this.tint[0], 0.55)); halo.addColorStop(1, rgb(this.tint[0], 0));
      ctx.fillStyle = halo; ctx.fillRect(px - 8 * dpr, y - 8 * dpr, 16 * dpr, 16 * dpr);
      ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(px, y, 2.4 * dpr, 0, Math.PI * 2); ctx.fillStyle = this.ink.hot; ctx.fill();
    }

    if (this.hover !== null) {
      const hx = Math.round(a + span * this.hover);
      ctx.globalAlpha = 0.45; ctx.fillStyle = this.ink.lit; ctx.fillRect(hx, mid - 6 * dpr, hair, 12 * dpr); ctx.globalAlpha = 1;
    }
  }

  /** The sound's own loudest moment (so The Pulse uses its height for this sound, quiet or loud). */
  private top = 0; private topOf: unknown = null;
  private loudest(): number {
    const p = this.peaks;
    if (this.topOf !== p) { let t = 0; for (let i = 0; i < p.n; i++) { if (p.hi[i]! > t) t = p.hi[i]!; if (p.lo[i]! > t) t = p.lo[i]!; } this.top = t; this.topOf = p; }
    return Math.max(0.05, this.top);
  }

  /** The Line's playhead: a small tick of silver, the same metal as the play control. */
  private tick(x: number, mid: number, alpha: number): void {
    const { ctx, dpr } = this, tw = Math.max(2, Math.round(3 * dpr)), th = Math.round(15 * dpr), x0 = Math.round(x - tw / 2), y0 = mid - Math.round(th / 2);
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'; ctx.shadowBlur = 3 * dpr; ctx.shadowOffsetY = dpr;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + th);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#d6d9de'); g.addColorStop(1, '#a3a7af');
    ctx.beginPath(); ctx.roundRect(x0, y0, tw, th, tw / 2); ctx.fillStyle = g; ctx.fill();
    ctx.restore();
    ctx.globalAlpha = alpha; ctx.beginPath(); ctx.roundRect(x0, y0, tw, th, tw / 2); ctx.lineWidth = Math.max(1, dpr * 0.5); ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)'; ctx.stroke(); ctx.globalAlpha = 1;
  }
}
