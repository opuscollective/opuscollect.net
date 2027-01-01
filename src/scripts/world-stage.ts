/**
 * One planet for the whole of joining Opus: it rises behind "Who are you?", turns to the city that is chosen, comes close
 * when the city grows by one, and pulls back to all of it for the welcome. The same Earth as sign-in, so arriving from
 * there is one picture carrying on.
 *
 * `fly(view)` can be called at any moment and always starts from what is on the screen, so nothing has to finish first.
 * Motion reduced or off: the planet simply stands in the new place. No WebGL, or data saving: the still picture stays and
 * `fly` does nothing; no screen depends on it. Nothing here asks the server anything.
 */
import { planet, type View } from '@/scripts/planet';
import { SCENES } from '@/lib/auth-earth';
import { nearTurn, project, type Pose } from '@/lib/globe-math';

/** Where the planet stands on the screen: its middle and its radius, in CSS pixels. */
export interface Shot { x: number; y: number; r: number; pose: Pose; sun?: readonly number[]; look?: readonly number[]; /** Turns slowly once there. */ turn?: boolean }
export interface Pin { lat: number; lng: number; el: HTMLElement }

const AIR = 0.34, TURN = 2 * Math.PI / 480_000;
const ease = (t: number) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class WorldStage {
  private paint: ((v: View) => void) | null = null;
  private now: Shot | null = null; private from: Shot | null = null; private to: Shot | null = null;
  private t0 = 0; private ms = 0; private raf = 0; private last = 0; private began = performance.now(); private turned = 0;
  private pins: Pin[] = [];
  /** What this device can keep up with: 1 is everything, each slow spell takes a third off, and `held` stops the idle turning. */
  private fine = 1; private slow = 0; private tick = 0; private held = false;
  constructor(private canvas: HTMLCanvasElement) {}
  private get still() { const m = document.documentElement.dataset.motion; return !!m && m !== 'fluid'; }

  async start(): Promise<boolean> {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return false;
    try { this.paint = await planet(this.canvas); } catch { this.paint = null; }
    if (!this.paint) return false;
    this.canvas.addEventListener('webglcontextlost', () => { this.paint = null; cancelAnimationFrame(this.raf); this.canvas.classList.remove('is-on'); this.pins.forEach((p) => { p.el.style.opacity = '0'; }); });
    document.addEventListener('visibilitychange', () => this.play());
    new MutationObserver(() => this.draw(performance.now())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-motion'] });
    this.draw(performance.now()); this.canvas.classList.add('is-on'); this.play();
    return true;
  }
  /** Goes there from wherever it is. `ms` 0 stands there at once (a resize). */
  fly(to: Shot, ms = 1600) {
    const t = performance.now(), here = this.at(t);
    if (!here) { this.now = this.to = to; this.from = null; }
    else { this.from = here; this.to = { ...to, pose: [nearTurn(here.pose[0], to.pose[0]), to.pose[1], to.pose[2]] }; }
    this.t0 = t; this.ms = this.still ? 0 : ms; this.turned = t + this.ms;
    this.draw(t); this.play();
  }
  /** Marks that ride on the planet and go out of sight behind it. */
  show(pins: Pin[]) { this.pins = pins; this.draw(performance.now()); this.play(); }

  private at(t: number): Shot | null {
    const b = this.to; if (!b) return null;
    const a = this.from, k = a && this.ms ? ease(Math.min(1, (t - this.t0) / this.ms)) : 1;
    const S = SCENES.low, sun = (s: Shot) => s.sun ?? S.sun, look = (s: Shot) => s.look ?? S.look;
    const c: Shot = k >= 1 || !a ? { ...b, sun: sun(b), look: look(b) } : {
      // The radius is travelled by ratio, so coming close is one steady movement instead of a rush at the end.
      x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), r: a.r * (b.r / a.r) ** k, turn: b.turn,
      pose: [mix(a.pose[0], b.pose[0], k), mix(a.pose[1], b.pose[1], k), mix(a.pose[2], b.pose[2], k)],
      sun: sun(a).map((v, i) => mix(v, sun(b)[i]!, k)), look: look(a).map((v, i) => mix(v, look(b)[i]!, k)),
    };
    if (b.turn && !this.still && t > this.turned) c.pose = [c.pose[0] + (t - this.turned) * TURN, c.pose[1], c.pose[2]];
    return c;
  }
  private draw(t: number) {
    const s = this.now = this.at(t);
    if (!s || !this.paint) return;
    const W = innerWidth, H = this.canvas.parentElement!.clientHeight || innerHeight;
    // Only the part of the screen with planet or air in it is drawn, and never more pixels than a small chip can turn at speed.
    const y0 = Math.max(0, Math.floor(s.y - s.r * (1 + AIR))), y1 = Math.min(H, Math.ceil(s.y + s.r * (1 + AIR))), h = y1 - y0;
    const c = this.canvas;
    if (h <= 0) { c.style.height = '0'; return; }
    const moving = t - this.t0 < this.ms, most = (W > 900 ? (moving ? 1_500_000 : 2_600_000) : 1_000_000) * (this.held && !moving ? 1 : this.fine);
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(most / (W * h)));
    const w = Math.round(W * dpr), hh = Math.round(h * dpr);
    if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
    Object.assign(c.style, { top: y0 + 'px', width: W + 'px', height: h + 'px' });
    this.paint({ box: [(W / 2 - s.x) / s.r, (s.y - (y0 + h / 2)) / s.r, W / 2 / s.r, h / 2 / s.r], px: 1 / (s.r * dpr), pose: s.pose, sun: s.sun!, look: s.look!, drift: (t - this.began) / 5_400_000, light: document.documentElement.dataset.theme === 'light' });
    for (const p of this.pins) {
      const q = project(p.lat, p.lng, s.pose);
      p.el.style.transform = `translate(${s.x + q.x * s.r}px, ${s.y - q.y * s.r}px)`;
      p.el.style.opacity = String(Math.max(0, Math.min(1, (q.z - .06) * 6)));
    }
  }
  private play() {
    cancelAnimationFrame(this.raf); this.raf = 0;
    if (document.hidden || !this.paint || this.still) return;
    const loop = (t: number) => {
      const moving = t - this.t0 < this.ms + 40, gap = t - this.tick; this.tick = t;
      // Six slow frames in a row: the picture gives way, never the person's typing. (A longer pause was a hidden tab.)
      this.slow = gap > 42 && gap < 4000 ? this.slow + 1 : Math.max(0, this.slow - 1);
      if (this.slow >= 6) { this.slow = 0; if (this.fine > .2) this.fine *= .55; else this.held = true; }
      if (this.held && !moving) { this.draw(t); return; } // stands still, drawn whole, until it is sent somewhere
      if (moving || t - this.last >= 36) { this.last = t; this.draw(t); }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
}
