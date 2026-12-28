/** What every demonstration on the Motion Playground's stage is given: the settings, and a few ways to move that obey them. */
import { PRESETS, curveOf, type Lab } from '@/lib/motion-lab';
import { TIMINGS, springCurve } from '@/lib/motion-system';

export type Play = () => void | Promise<void>;
export interface Shown { /** Runs the demonstration by itself, from its beginning. */ play?: Play }
export type Demo = (root: HTMLElement, k: Kit) => Shown | void;

const SPRINGY = typeof CSS !== 'undefined' && CSS.supports('transition-timing-function', 'linear(0, 1)');
export class Kit {
  lab: Lab = { ...PRESETS.d.v };
  /** This demonstration alone, switched off to see the app without it. */
  effect = true;
  slow = 1;
  private stop = new AbortController();
  private timers = new Set<number>();
  /** 'fluid' moves, 'reduced' fades, 'off' is simply there. */
  get mode() { return !this.lab.on || !this.effect ? 'off' : this.lab.reduced ? 'reduced' : 'fluid'; }
  get signal() { return this.stop.signal; }
  get ease() { return curveOf(this.lab); }
  get spring() { return SPRINGY && this.lab.bounce > 0 ? springCurve(this.lab.bounce) : this.ease; }
  get far() { return this.mode === 'fluid' ? this.lab.distance * this.lab.amount : 0; }
  get blur() { return this.mode === 'fluid' ? this.lab.blur * this.lab.amount : 0; }
  gap(i: number) { return this.mode === 'fluid' ? i * this.lab.stagger * this.lab.amount * this.lab.speed : 0; }
  ms(name: string) { return (TIMINGS.find((t) => t.name === '--m-' + name)?.ms ?? 200) * this.lab.speed; }
  /** Animates into the state the page already has. Reduced keeps only what fades; off does nothing. */
  go(el: Element | null | undefined, frames: Keyframe[], ms: number, o: { ease?: string; delay?: number; fill?: FillMode } = {}): Animation | null {
    if (!el || this.mode === 'off') return null;
    let f = frames;
    if (this.mode === 'reduced') { if (!frames.some((x) => 'opacity' in x)) return null; f = frames.map((x) => ({ opacity: x.opacity ?? 1 })); ms *= 0.5; }
    const a = el.animate(f, { duration: ms, easing: o.ease ?? this.ease, delay: this.mode === 'fluid' ? o.delay ?? 0 : 0, fill: o.fill ?? 'backwards' });
    a.playbackRate = this.slow;
    return a;
  }
  /** Runs `change`, then glides each item from where it was. The same item is the same `key`. */
  flip(items: () => HTMLElement[], change: () => void, ms = this.ms('reflow'), key: (e: HTMLElement) => unknown = (e) => e) {
    const was = new Map(items().map((e) => [key(e), e.getBoundingClientRect()]));
    items().forEach((e) => e.getAnimations().forEach((a) => a.cancel()));
    change();
    items().forEach((e, i) => {
      const a = was.get(key(e)), b = e.getBoundingClientRect();
      if (!a) { this.go(e, [{ opacity: 0, transform: `translateY(${this.far}px)` }, { opacity: 1, transform: 'none' }], ms, { delay: this.gap(i) }); return; }
      const x = a.left - b.left, y = a.top - b.top;
      if (Math.abs(x) + Math.abs(y) > 0.5) this.go(e, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], ms, { ease: this.spring });
    });
  }
  /** `el` grows out of a place on the page: only transform and corner move, and stopping midway is safe. */
  from(el: HTMLElement, r: DOMRect, ms = this.ms('share'), radius?: [string, string]) {
    const b = el.getBoundingClientRect(), z = r.width / (b.width || 1);
    el.style.transformOrigin = '0 0';
    return this.go(el, [{ transform: `translate(${r.left - b.left}px, ${r.top - b.top}px) scale(${z})`, ...(radius && { borderRadius: radius[0] }) }, { transform: 'none', ...(radius && { borderRadius: radius[1] }) }], ms, { ease: this.spring });
  }
  arrive(els: Iterable<Element | null>, ms = this.ms('menu')) { let i = 0; for (const e of els) this.go(e, [{ opacity: 0, transform: `translateY(${this.far}px)` }, { opacity: 1, transform: 'none' }], ms, { delay: this.gap(i++) }); }
  /** A pause in a demonstration, at the chosen speed. Rejects quietly when the demonstration is left. */
  wait(ms: number) { return new Promise<void>((ok) => { const t = window.setTimeout(() => { this.timers.delete(t); if (!this.signal.aborted) ok(); }, ms / this.slow); this.timers.add(t); }); }
  /** Everything a demonstration started is ended, for a reset or a change of demonstration. */
  end() { this.stop.abort(); this.stop = new AbortController(); this.timers.forEach(clearTimeout); this.timers.clear(); }
  say(text: string) { const e = document.querySelector('[data-stage-say]'); if (e) { e.textContent = ''; requestAnimationFrame(() => { e.textContent = text; }); } }
}
export const $ = <T extends HTMLElement = HTMLElement>(r: ParentNode, s: string) => r.querySelector<T>(s)!;
export const $$ = <T extends HTMLElement = HTMLElement>(r: ParentNode, s: string) => [...r.querySelectorAll<T>(s)];
export const icon = (d: string, o = '') => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${o}>${d}</svg>`;
export const I = {
  more: icon('<circle cx="5.5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18.500" cy="12" r="1.200" fill="currentColor"/>'),
  heart: icon('<path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20Z"/>'),
  play: icon('<path d="M8.500 5.500v13l10.500-6.500z" fill="currentColor"/>'), pause: icon('<path d="M8 5.500v13M16 5.500v13" stroke-width="3.500" stroke-linecap="butt"/>'),
  grip: icon('<path d="M5 9h14M5 15h14"/>'), up: icon('<path d="m6 14 6-6 6 6"/>'), down: icon('<path d="m6 10 6 6 6-6"/>'), close: icon('<path d="M6 6l12 12M18 6 6 18"/>'), back: icon('<path d="m14.500 5-7 7 7 7"/>'), check: icon('<path d="m5 12.500 4.500 4.500L19 7.500"/>'), sun: icon('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/>'),
};
/** A press, wired once and ended with the demonstration. */
export const press = (k: Kit, el: HTMLElement | null, f: (e: MouseEvent) => void) => el?.addEventListener('click', f, { signal: k.signal });
