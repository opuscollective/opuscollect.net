/**
 * Resistance past the edge, on touch screens (Bogo 2026-12-24: "When there's resistance, it feels real").
 * The browser's own rubber band is always used where there is one: the page itself, and any list or row that has more to
 * scroll (iPhone always; Chrome on Android on its current versions). This file adds the same feel only where browsers give none:
 *   - a sheet pulled up past its resting place, or a sheet that may not be put away pulled down (`dragSheet`)
 *   - a swipe row whose content already fits, which otherwise feels dead under the finger (`initRubberRows`)
 *   - World's own panels, which move by code (`world-page.ts` calls `rubber`)
 * Only Fluid motion stretches. Reduced and Off keep the plain drag and never overshoot.
 */
import { motion } from '@/lib/motion';

/**
 * How far something moves when it is pulled `by` pixels past its edge: a little over half the finger at first, then less and
 * less, never reaching `limit`. The curve iPhone scroll views use. Keeps the sign of `by`.
 */
export function rubber(by: number, limit: number): number {
  if (!by || limit <= 0) return 0;
  const x = Math.abs(by) * 0.55;
  return Math.sign(by) * (x * limit) / (x + limit);
}
/** The same, honouring the Motion setting: outside Fluid the edge is simply the edge. */
export const stretch = (by: number, limit: number): number => (motion() === 'fluid' ? rubber(by, limit) : 0);

/** The most a sheet or panel lifts. Matches the strip under it that keeps the page from showing (touch.css `.is-lifted`). */
export const SHEET_LIMIT = 96;
/** Settling back: the shared spring, a little longer than a sheet opening so the release can be felt. */
const settleMs = () => (motion() === 'fluid' ? 420 : 0);

/** The shared spring as a value the animation API takes; a plain ease where `linear()` is not known (older Safari). */
function spring(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--m-spring').trim();
  return v && CSS.supports('transition-timing-function', v) ? v : 'cubic-bezier(0.2, 0.9, 0.25, 1)';
}

const EASE = 'cubic-bezier(0.2, 0.75, 0.25, 1)';
const phone = '(max-width: 640px)';
/** A flick closes only after this much travel, so a brushed tap never throws a form away. */
const FLICK = 40;

/** Which way a touch inside a sheet may move the sheet: down when nothing under the finger can scroll up, up when nothing can scroll at all. */
function room(from: Element, d: HTMLElement): { down: boolean; up: boolean } | null {
  let down = true, up = true;
  for (let el: Element | null = from; el; el = el.parentElement) {
    if (el.matches('textarea, select, input[type="range"], [contenteditable="true"], [role="spinbutton"]')) return null;
    const cs = getComputedStyle(el);
    if (cs.touchAction === 'none') return null; // a crop stage, a seek bar: it has its own drag
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(cs.overflowY)) { up = false; if (el.scrollTop > 0) down = false; }
    if (el === d) break;
  }
  return { down, up };
}

const dragged = new WeakSet<HTMLElement>();
/**
 * Phones: a sheet follows the finger. Down puts it away (far enough, or a flick), up stretches and springs back.
 * A sheet with two heights (`data-sheet-tall`) opens at the lower one: up makes it tall, down from there brings it back to the
 * lower one and then away. It is laid out tall for as long as it is held, so only transforms move; its foot
 * (`[data-sheet-foot]`) is lifted by as much, and stays in reach.
 * The move listener sits on the sheet from the start and may cancel the touch, so the sheet and its own list never move at once.
 */
export function dragSheet(d: HTMLDialogElement): void {
  if (dragged.has(d)) return;
  dragged.add(d);
  let g: { x: number; y: number; base: number; at: number; ly: number; lt: number; v: number; on: boolean; can: { down: boolean; up: boolean }; stay: boolean; /** How much lower the lower height stands; 0 for a sheet with one. */ low: number; was: boolean } | null = null;
  const two = () => d.hasAttribute('data-sheet-tall');
  const lift = (at: number, low: number) => { if (low) d.querySelectorAll<HTMLElement>('[data-sheet-foot]').forEach((f) => { f.style.transform = at > 0 ? `translate3d(0, ${-Math.min(at, low)}px, 0)` : ''; }); };
  if (two()) d.addEventListener('close', () => { d.classList.remove('is-tall'); lift(0, 1); });
  // Played as an animation, not a transition: a sheet still holds its opening animation, and browsers start no transition on
  // a property an animation holds, so the old spring back was a cut.
  let run: Animation | null = null;
  const glide = (to: string, ms: number, easing: string, done: () => void) => {
    const from = getComputedStyle(d).transform;
    run?.cancel();
    d.style.transform = to;
    if (!ms) { run = null; done(); return; }
    const a = run = d.animate([{ transform: from }, { transform: to || 'none' }], { duration: ms, easing });
    a.onfinish = () => { if (run === a) { run = null; done(); } };
  };
  d.addEventListener('touchstart', (e) => {
    g = null;
    // A sheet opened from inside this one (the time picker over a form) is a child of it: that touch is the child's alone.
    if ((e.target as Element).closest('dialog') !== d) return;
    if (e.touches.length !== 1 || !matchMedia(phone).matches || d.classList.contains('is-closing')) return;
    const p = e.touches[0]!;
    if (p.clientY < d.getBoundingClientRect().top) return; // the scrim belongs to the dialog too
    const can = room(e.target as Element, d);
    if (can && two() && !d.classList.contains('is-tall')) can.up = true; // up makes it tall before its list moves
    if (can && (can.down || can.up)) g = { x: p.clientX, y: p.clientY, base: 0, at: 0, ly: p.clientY, lt: e.timeStamp, v: 0, on: false, can, stay: d.hasAttribute('data-sheet-stay'), low: 0, was: d.classList.contains('is-tall') };
  }, { passive: true });
  d.addEventListener('touchmove', (e) => {
    if (!g) return;
    if (e.touches.length !== 1) { end(); return; }
    const p = e.touches[0]!, dy = p.clientY - g.y;
    if (!g.on) {
      const dx = Math.abs(p.clientX - g.x);
      if (Math.max(dx, Math.abs(dy)) < 6) return;
      // Sideways, or a direction the list under the finger can still scroll: not ours.
      if (dx > Math.abs(dy) || !(dy > 0 ? g.can.down : g.can.up)) { g = null; return; }
      g.on = true; g.y = p.clientY; // start from here, so taking hold never jumps
      const m = new DOMMatrix(getComputedStyle(d).transform).m42; // not zero when it is caught while settling
      g.base = m < 0 ? -(-m * SHEET_LIMIT) / (SHEET_LIMIT + m) / 0.55 : m; // the pull that would have put it there
      run?.cancel(); run = null;
      if (two()) {
        const tall = d.classList.contains('is-tall'), h = d.offsetHeight;
        d.classList.toggle('is-tall', !tall); const other = d.offsetHeight; d.classList.add('is-tall');
        g.low = Math.abs(h - other); if (!tall) g.base = m + g.low;
        g.at = g.base; d.style.transform = g.base ? `translate3d(0, ${g.base}px, 0)` : ''; lift(g.base, g.low);
      } else d.style.transform = m ? `translate3d(0, ${m}px, 0)` : '';
      d.classList.add('is-lifted');
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (e.cancelable) e.preventDefault();
    const by = g.base + dy;
    // Smoothed over the last few moves: the very last one before letting go is often a slow one.
    g.v = g.v * 0.4 + 0.6 * (p.clientY - g.ly) / Math.max(1, e.timeStamp - g.lt); g.ly = p.clientY; g.lt = e.timeStamp;
    g.at = by < 0 || g.stay ? stretch(by, SHEET_LIMIT) : by;
    d.style.transform = `translate3d(0, ${g.at}px, 0)`; lift(g.at, g.low);
  }, { passive: false });
  const end = (e?: TouchEvent) => {
    if (!g) return;
    const { on, stay, lt, low, was } = g, at = g.at - (was ? 0 : low), v = e && e.timeStamp - lt > 80 ? 0 : g.v; // held still before letting go: not a flick
    const g0 = g.at; g = null;
    if (!on) return;
    if (!stay && (!low || !was || at > low + FLICK) && e?.type === 'touchend' && (at > 90 || (at > FLICK && v > 0.4))) {
      // close() sees the sheet is already away and skips its own leaving animation.
      glide('translate3d(0, 100%, 0)', motion() === 'off' ? 0 : 200, 'cubic-bezier(0.2, 0.75, 0.25, 1)', () => { d.close(); d.style.transform = ''; d.classList.remove('is-lifted'); });
      return;
    }
    if (low) {
      // Which of its two heights it was let go nearest to, or thrown towards.
      const y = Math.max(0, g0), tall = Math.abs(v) > 0.4 && Math.abs(y - (was ? 0 : low)) > 12 ? v < 0 : y < low / 2, ms = motion() === 'fluid' ? 320 : 0;
      d.querySelectorAll<HTMLElement>('[data-sheet-foot]').forEach((f) => { const from = getComputedStyle(f).transform, to = tall ? 'none' : `translate3d(0, ${-low}px, 0)`; f.style.transform = tall ? '' : to; if (ms) f.animate([{ transform: from }, { transform: to }], { duration: ms, easing: EASE }); });
      glide(tall ? '' : `translate3d(0, ${low}px, 0)`, ms, EASE, () => { if (!tall) { d.classList.remove('is-tall'); d.style.transform = ''; lift(0, low); } d.classList.remove('is-lifted'); });
      return;
    }
    glide('', settleMs(), spring(), () => d.classList.remove('is-lifted'));
  };
  d.addEventListener('touchend', end, { passive: true });
  d.addEventListener('touchcancel', end, { passive: true });
}

/** The people and card rows. Tabs are left out: a short set of tabs is not something you swipe. */
const ROWS = '.shelf, .prow, .on__list, .wg__row, .hls--row, .hj-strip, [data-rubber-row]';

/** Rows that fit on the screen give under a sideways finger and spring back. Rows with more to show are the browser's. */
export function initRubberRows(): void {
  let g: { row: HTMLElement; x: number; y: number; base: number; on: boolean } | null = null;
  const settling = new WeakMap<HTMLElement, number>();
  document.addEventListener('touchstart', (e) => {
    g = null;
    if (e.touches.length !== 1 || motion() !== 'fluid') return;
    const row = (e.target as Element | null)?.closest?.<HTMLElement>(ROWS);
    if (!row || row.scrollWidth > row.clientWidth + 1 || !/auto|scroll/.test(getComputedStyle(row).overflowX)) return;
    g = { row, x: e.touches[0]!.clientX, y: e.touches[0]!.clientY, base: 0, on: false };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!g) return;
    if (e.touches.length !== 1) { end(); return; }
    const p = e.touches[0]!, dx = p.clientX - g.x;
    if (!g.on) {
      const dy = Math.abs(p.clientY - g.y);
      if (Math.max(dy, Math.abs(dx)) < 8) return;
      if (dy >= Math.abs(dx)) { g = null; return; } // the page is being scrolled
      clearTimeout(settling.get(g.row));
      g.on = true; g.x = p.clientX;
      g.base = parseFloat(getComputedStyle(g.row).translate) || 0;
      g.row.style.transition = 'none';
      return;
    }
    g.row.style.translate = (g.base + rubber(dx, g.row.clientWidth)).toFixed(1) + 'px';
  }, { passive: true });
  const end = () => {
    if (!g) return;
    const { row, on } = g; g = null;
    if (!on) return;
    row.style.transition = `translate ${settleMs()}ms var(--m-spring)`;
    row.style.translate = '0px';
    settling.set(row, window.setTimeout(() => { row.style.transition = row.style.translate = ''; }, settleMs() + 20));
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', end, { passive: true });
}
