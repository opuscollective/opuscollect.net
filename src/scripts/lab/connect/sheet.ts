/**
 * One surface from a portrait to a whole profile (/lab/connect). `t` is how far in you are: 0 Home, 1 the quick sheet,
 * 2 the preview, 3 the profile. A spring moves `t`, a finger can hold it at any moment, and everything on the surface is
 * worked out from it, so there is never a second sheet and nothing waits for an animation to end. Transform and opacity only.
 * From 961px the same surface is a card beside the portrait, a larger card, then the page; there it changes size once and
 * the change is shown with a clip.
 */
import { motion } from '@/lib/motion';
import { rubber } from '@/scripts/rubber';
import { lockScroll, unlockScroll } from '@/scripts/ui';

export type Level = 0 | 1 | 2 | 3;
const COVER_Q = 148, COVER_P = 226, FACE = 92, FACE_Q = 84;
const mix = (a: number, b: number, k: number) => a + (b - a) * k, part = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

export class Surface {
  t = 0; level: Level = 0; private v = 0; private raf = 0; private hq = 380; private hqTo = 380; private h = innerHeight; private from: HTMLElement | null = null; private slotQ = { x: 0, y: 0 }; private slotP = { x: 20, y: 0 };
  readonly scroller: HTMLElement; private face: HTMLElement; private art: HTMLElement; private q: HTMLElement; private p: HTMLElement; private head: HTMLElement;
  constructor(readonly el: HTMLElement, private scrim: HTMLElement, private page: HTMLElement[], private changed: (l: Level, was: Level) => void) {
    const $ = (s: string) => el.querySelector<HTMLElement>(s)!;
    this.scroller = $('[data-cn-scroll]'); this.face = $('[data-cn-face]'); this.art = $('[data-cn-art]'); this.q = $('[data-cn-q]'); this.p = $('[data-cn-p]'); this.head = $('[data-cn-head]');
    scrim.addEventListener('click', () => this.go(0));
    this.scroller.addEventListener('scroll', () => this.top(), { passive: true });
    addEventListener('resize', () => { if (this.level) { this.h = innerHeight; if (this.desk) this.place(false); else { this.measure(); this.paint(); } } });
    this.touch();
  }
  get desk() { return innerWidth > 960; }
  private measure() {
    this.h = innerHeight; const w = this.el.clientWidth;
    this.slotQ = { x: w / 2 - FACE_Q / 2, y: COVER_Q - FACE_Q / 2 - 4 }; this.slotP = { x: this.desk && this.level === 3 ? Math.max(20, (w - 760) / 2 + 20) : 20, y: (this.desk && this.level === 3 ? 300 : COVER_P) - FACE + 28 };
    this.hqTo = this.q.offsetHeight; if (!this.level || !this.t) this.hq = this.hqTo;
  }
  /** Where the top edge stands for a given `t`. */
  private y(t: number): number { const s = [this.h + 24, this.h - this.hq, Math.max(52, this.h * 0.08), 0], i = Math.min(2, Math.floor(t)); return t <= 0 ? s[0]! : t >= 3 ? 0 : mix(s[i]!, s[i + 1]!, t - i); }
  private tOf(y: number): number { for (let i = 0; i < 3; i++) { const a = this.y(i), b = this.y(i + 1); if (y <= a && y >= b) return i + (a - y) / (a - b || 1); } return y > this.y(0) ? 0 : 3; }
  private extra = 0;
  paint() {
    const { t } = this, s = this.el.style, full = part(t, 2, 3);
    s.transform = `translate3d(0,${(this.y(t) + this.extra).toFixed(2)}px,0)`;
    s.setProperty('--r', mix(28, 0, part(t, 2.5, 3)).toFixed(1) + 'px');
    this.scrim.style.opacity = String(t <= 1 ? t * 0.62 : mix(0.62, 0.8, part(t, 1, 2)));
    const k = part(t, 1, 2), e = k * k * (3 - 2 * k);
    this.q.style.opacity = String(1 - part(t, 1.05, 1.5)); this.q.style.transform = `translateY(${-24 * k}px)`; this.q.style.visibility = t > 1.5 ? 'hidden' : '';
    this.p.style.opacity = String(part(t, 1.3, 1.85)); this.p.style.transform = `translateY(${28 * (1 - e)}px)`; this.p.style.visibility = t < 1.3 ? 'hidden' : '';
    this.art.style.transform = `translateY(${-(COVER_P - COVER_Q) * (1 - e)}px)`;
    const sc = mix(FACE_Q / FACE, 1, e); this.face.style.transform = `translate3d(${mix(this.slotQ.x, this.slotP.x, e)}px,${mix(this.slotQ.y, this.slotP.y, e)}px,0) scale(${sc})`;
    this.head.style.opacity = String(part(full, 0.5, 1)); this.head.style.pointerEvents = full > 0.9 ? 'auto' : 'none';
    document.documentElement.classList.toggle('cn-full', t > 2.55); this.el.classList.toggle('is-past', t > 1.5); this.el.classList.toggle('is-whole', t > 2.9);
  }
  private top() { this.el.classList.toggle('is-read', this.scroller.scrollTop > 210); }
  private run() {
    if (this.raf) return; let last = performance.now();
    const step = (now: number) => {
      let dt = Math.min(0.034, (now - last) / 1000); last = now;
      for (; dt > 0; dt -= 0.008) { const d = Math.min(0.008, dt); this.v += (-310 * (this.t - this.level) - 31 * this.v) * d; this.t += this.v * d; this.hq += (this.hqTo - this.hq) * Math.min(1, d * 18); }
      this.extra *= 0.8;
      if (Math.abs(this.t - this.level) < 0.0015 && Math.abs(this.v) < 0.02 && Math.abs(this.hqTo - this.hq) < 0.5 && Math.abs(this.extra) < 0.3) { this.t = this.level; this.v = 0; this.hq = this.hqTo; this.extra = 0; this.raf = 0; this.paint(); this.rest(); return; }
      this.paint(); this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  private rest() { if (!this.level) { this.el.hidden = this.scrim.hidden = true; this.el.classList.remove('is-open'); this.scroller.scrollTop = 0; } }
  /** Open, grow, shrink or close. `from` is what was pressed: it is where the card stands on a computer and where focus returns. */
  go(to: Level, from?: HTMLElement | null) {
    const was = this.level; if (from) this.from = from;
    if (!was && to) { this.el.hidden = this.scrim.hidden = false; this.el.classList.add('is-open'); lockScroll(); this.page.forEach((p) => { p.inert = true; }); }
    if (to < 3) this.scroller.scrollTo({ top: 0 });
    this.level = to; this.el.dataset.level = String(to); this.el.setAttribute('aria-labelledby', to > 1 ? 'cn-ph' : 'cn-h');
    if (this.desk) this.place(true, was); else { this.measure(); if (motion() !== 'fluid') { this.t = to; this.hq = this.hqTo; this.paint(); this.rest(); if (to && !was) this.el.animate([{ opacity: 0 }, { opacity: 1 }], 140); } else this.run(); }
    if (was && !to) { unlockScroll(); this.page.forEach((p) => { p.inert = false; }); document.documentElement.classList.remove('cn-full'); this.from?.isConnected && this.from.focus({ preventScroll: true }); }
    if (to && !was) this.el.focus({ preventScroll: true });
    if (to !== was) this.changed(to, was);
  }
  /** What is on it changed while it was open: the height follows, nothing else moves. */
  refit() { if (!this.level) return; if (this.desk) { this.place(false); return; } this.measure(); this.run(); }

  /* ---------- a computer: a card beside the face, a larger one, the page ---------- */
  private place(move: boolean, was: Level = this.level) {
    const s = this.el.style, old = was ? this.el.getBoundingClientRect() : null, oldFace = was ? this.face.getBoundingClientRect() : null;
    cancelAnimationFrame(this.raf); this.raf = 0;
    if (!this.level) { const a = this.el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.98)' }], { duration: motion() === 'fluid' ? 130 : 1 }); this.scrim.style.opacity = '0'; a.onfinish = () => { if (!this.level) { this.t = 0; this.rest(); s.cssText = ''; } }; return; }
    const rail = document.querySelector('#app-rail')?.getBoundingClientRect().right ?? 0, w = this.level === 1 ? 344 : this.level === 2 ? 440 : innerWidth - rail;
    s.cssText = ''; s.width = w + 'px'; this.measure();
    const H = this.level === 1 ? this.q.offsetHeight : this.level === 2 ? Math.min(innerHeight - 48, 720) : innerHeight, at = this.from?.isConnected ? this.from.getBoundingClientRect() : null;
    const x = this.level === 3 ? rail : at ? Math.max(rail + 16, Math.min(innerWidth - w - 16, at.left + at.width / 2 - 60)) : (innerWidth + rail - w) / 2;
    const y = this.level === 3 ? 0 : Math.max(24, Math.min(innerHeight - H - 24, at ? (this.level === 1 ? at.bottom + 8 : at.top - 8) : (innerHeight - H) / 2));
    this.scrim.style.left = this.level === 3 ? rail + 'px' : ''; s.left = x + 'px'; s.top = y + 'px'; s.height = H + 'px'; this.h = H; this.t = this.level; this.hq = H;
    this.paint(); s.transform = 'none'; s.setProperty('--r', this.level === 3 ? '0px' : '24px'); this.scrim.style.opacity = this.level === 1 ? '0' : this.level === 2 ? '.4' : '1';
    if (!move || motion() !== 'fluid') return;
    const o = { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' }, now = this.el.getBoundingClientRect();
    if (!old) { this.el.style.transformOrigin = '60px -8px'; this.el.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { ...o, duration: 200 }); return; }
    const c = (r: DOMRect) => `inset(${Math.max(0, r.top - now.top)}px ${Math.max(0, now.right - r.right)}px ${Math.max(0, now.bottom - r.bottom)}px ${Math.max(0, r.left - now.left)}px round 24px)`;
    this.el.animate([{ clipPath: c(old) }, { clipPath: `inset(0 round ${this.level === 3 ? 0 : 24}px)` }], o);
    const f = this.face.getBoundingClientRect(), base = this.face.style.transform; if (oldFace) this.face.animate([{ transform: `translate(${oldFace.left - f.left}px,${oldFace.top - f.top}px) ${base}` }, { transform: base }], o);
    (this.level > 1 ? this.p : this.q).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: was < 2 || this.level < 2 ? 80 : 0, fill: 'backwards' });
  }

  /* ---------- a finger ---------- */
  private touch() {
    let y0 = 0, x0 = 0, t0 = 0, on = false, held = false, trail: [number, number][] = [], start = 0;
    const end = () => {
      if (!on) return; on = false; if (!held) return; held = false; this.el.classList.remove('is-held');
      const a = trail[0]!, b = trail[trail.length - 1]!, speed = b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0, aim = this.tOf(this.y(this.t) + speed * 170);
      // A flick goes one step; a slow drag goes where it was left. Nothing skips past the preview by accident.
      let to = Math.round(aim) as Level; if (Math.abs(speed) > 0.35) { const by = Math.abs(this.t - start) > 1.5 ? 2 : 1; to = Math.min(3, Math.max(0, start + (speed > 0 ? -by : by))) as Level; }
      const room = this.y(Math.floor(this.t)) - this.y(Math.min(3, Math.floor(this.t) + 1)) || 300; this.v = Math.max(-9, Math.min(9, (-speed * 1000) / Math.abs(room)));
      if (to === this.level) this.run(); else this.go(to);
    };
    this.el.addEventListener('touchstart', (e) => { if (this.desk || e.touches.length > 1 || this.el.dataset.room != null) return; on = true; held = false; y0 = e.touches[0]!.clientY; x0 = e.touches[0]!.clientX; t0 = this.y(this.t); start = this.level; trail = [[y0, e.timeStamp]]; }, { passive: true });
    this.el.addEventListener('touchmove', (e) => {
      if (!on) return; const y = e.touches[0]!.clientY, dy = y - y0;
      if (!held) { if (Math.abs(dy) < 7 && Math.abs(e.touches[0]!.clientX - x0) < 7) return; if (this.level === 3 && (dy < 0 || this.scroller.scrollTop > 0) || Math.abs(e.touches[0]!.clientX - x0) > Math.abs(dy)) { on = false; return; } held = true; y0 = y; cancelAnimationFrame(this.raf); this.raf = 0; t0 = this.y(this.t); this.el.classList.add('is-held'); }
      if (e.cancelable) e.preventDefault(); trail.push([y, e.timeStamp]); while (trail.length > 2 && e.timeStamp - trail[0]![1] > 90) trail.shift();
      const to = t0 + (y - y0); this.extra = to < 0 ? -rubber(-to, 40) : 0; this.t = this.tOf(Math.max(0, to)); this.paint();
    }, { passive: false });
    this.el.addEventListener('touchend', end); this.el.addEventListener('touchcancel', end);
    this.el.addEventListener('click', (e) => { if (this.el.classList.contains('is-held')) { e.preventDefault(); e.stopPropagation(); } }, true);
  }
}
