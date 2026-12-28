/**
 * The Opus motion language, shared helpers: the mode (Motion setting), time, haptics, the spoken confirmation,
 * and what has already been played. Rules: src/lib/motion-language.ts. Nothing here waits: every call returns at once and
 * no animation holds a navigation, a tap or a request.
 */
import { motion } from '@/lib/motion';
import { levelFor, MOMENTS, remember, springEase, type Level, type Mode, type Moment } from '@/lib/motion-language';

/** The playground slows time; the app never does. */
export const clock = { slow: 1, haptics: true };

export function mode(): Mode {
  const m = motion();
  return m === 'fluid' ? 'full' : m;
}

const LINEAR_OK = typeof CSS !== 'undefined' && CSS.supports('transition-timing-function', 'linear(0, 1)');
export const EASE = { arrive: 'cubic-bezier(0.16, 1, 0.3, 1)', leave: 'cubic-bezier(0.4, 0, 1, 1)', inOut: 'cubic-bezier(0.45, 0, 0.2, 1)' };
/** The subtle spring as an easing; a plain overshoot curve where `linear()` is missing. */
export const settle = (bounce = 0.3): string => (LINEAR_OK ? springEase(bounce) : 'cubic-bezier(0.2, 1.2, 0.35, 1)');

export interface AnimOpts { delay?: number; ease?: string; hold?: boolean }
/**
 * Play `from` into the element's own resting style (or between frames). The resting state is always the CSS, so
 * stopping an animation at any moment leaves the screen correct. Compositor properties only: transform, opacity.
 */
export function anim(el: Element | null | undefined, frames: Keyframe[], ms: number, o: AnimOpts = {}): Animation | null {
  if (!el || mode() !== 'full') return null;
  return el.animate(frames, { duration: ms * clock.slow, delay: (o.delay ?? 0) * clock.slow, easing: o.ease ?? EASE.arrive, fill: o.hold ? 'both' : 'backwards' });
}

/** Timers a scene owns, so a replay or a navigation can drop them. */
export class Timeline {
  private ids: number[] = [];
  at(ms: number, fn: () => void): void { this.ids.push(window.setTimeout(fn, ms * clock.slow)); }
  clear(root?: Element | null): void {
    this.ids.forEach(clearTimeout); this.ids = [];
    root?.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  }
}

/** Under Reduced: no travel, the finished state fades in. */
export function fadeIn(el: Element | null): void {
  if (el && mode() === 'reduced') el.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
}

// ---- Haptics, where a browser offers them. Android: the Vibration API. iPhone: Safari has none; from iOS 17.4 a
// switch control ticks when it changes, which works only close to a tap, so a confirmation that arrives after a
// slow request may stay silent there. Never relied on: the motion and the words carry the meaning.
let iosSwitch: HTMLLabelElement | null = null;
export function haptic(kind: 'tick' | 'success' = 'tick'): void {
  if (!clock.haptics || mode() === 'off') return;
  try {
    if (typeof navigator.vibrate === 'function') { navigator.vibrate(kind === 'success' ? [10, 70, 16] : 8); return; }
    if (!/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) return;
    if (!iosSwitch) {
      iosSwitch = document.createElement('label');
      iosSwitch.setAttribute('aria-hidden', 'true');
      iosSwitch.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
      const input = document.createElement('input');
      input.type = 'checkbox'; input.setAttribute('switch', ''); input.tabIndex = -1;
      iosSwitch.append(input);
      document.body.append(iosSwitch);
    }
    iosSwitch.click();
    if (kind === 'success') setTimeout(() => iosSwitch?.click(), 90);
  } catch { /* no haptics here */ }
}

// ---- The words, for people who do not see the motion. One polite live region for the whole page.
let sayEl: HTMLElement | null = null;
export function say(text: string): void {
  if (!sayEl) {
    sayEl = document.createElement('div');
    sayEl.className = 'oc-say'; sayEl.setAttribute('role', 'status'); sayEl.setAttribute('aria-live', 'polite');
  }
  // Behind an open dialog nothing is read out, so it stands in the one on top.
  const home = [...document.querySelectorAll('dialog:modal')].pop() ?? document.body;
  if (sayEl.parentElement !== home) home.append(sayEl);
  sayEl.textContent = '';
  setTimeout(() => { if (sayEl) sayEl.textContent = text; }, 60);
}

// ---- What this member has already been shown, on this device. A refresh never replays a completion.
const KEY = 'opus.motion.v1';
interface Seen { firsts: string[]; played: string[] }
function read(): Seen {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Seen>; return { firsts: Array.isArray(v.firsts) ? v.firsts : [], played: Array.isArray(v.played) ? v.played : [] }; }
  catch { return { firsts: [], played: [] }; }
}
function write(v: Seen): void { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode: plays again, harmless */ } }

/** The level to play now; a milestone is marked as had the moment it is asked for. */
export function levelNow(moment: Moment): Level {
  const v = read(), level = levelFor(moment, new Set(v.firsts));
  if (level === 'milestone') { const id = (MOMENTS[moment] as { first?: string }).first; if (id) { v.firsts.push(id); write(v); } }
  return level;
}
/** True the first time this exact thing completes ("demo-published:<id>"), false ever after. */
export function once(key: string): boolean {
  const v = read(), r = remember(v.played, key);
  if (r.fresh) write({ firsts: v.firsts, played: r.played });
  return r.fresh;
}
export function forget(): void { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } }
