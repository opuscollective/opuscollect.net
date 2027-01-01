/**
 * One object in two places: a small picture becoming the large one, and the way back. The real element stands at its final
 * place from the start and is only drawn from where the other one was, with transform and a clip, so nothing is laid out
 * while it moves and stopping at any moment leaves the page correct. Outside Fluid motion the new place simply shows.
 */
import { dur, motion } from '@/lib/motion';

export const TRAVEL = 'cubic-bezier(0.22, 1, 0.36, 1)', HOME = 'cubic-bezier(0.32, 0.72, 0, 1)';
export interface Spot { x: number; y: number; w: number; h: number; r: number }
/** Where something is on screen, and how round. */
export function spot(el: Element): Spot {
  const b = el.getBoundingClientRect(), r = getComputedStyle(el).borderTopLeftRadius;
  return { x: b.left, y: b.top, w: b.width, h: b.height, r: r.endsWith('%') ? (Math.min(b.width, b.height) * parseFloat(r)) / 100 : parseFloat(r) || 0 };
}
export const onScreen = (s: Spot) => s.w > 0 && s.x + s.w > 0 && s.y + s.h > 0 && s.x < innerWidth && s.y < innerHeight;

/** `at` drawn exactly over `s`: scaled until it covers it, and clipped to its shape, as `object-fit: cover` would. */
export function over(at: Spot, s: Spot): Keyframe {
  const k = Math.max(s.w / at.w, s.h / at.h), ix = Math.max(0, (at.w - s.w / k) / 2), iy = Math.max(0, (at.h - s.h / k) / 2);
  return { transform: `translate(${s.x + s.w / 2 - at.x - at.w / 2}px, ${s.y + s.h / 2 - at.y - at.h / 2}px) scale(${k})`, clipPath: `inset(${iy}px ${ix}px round ${s.r / k}px)`, transformOrigin: '50% 50%' };
}
/** Plays `el` from `s` to where it stands. */
export function arriveFrom(el: HTMLElement, s: Spot, ms = 300): Animation | null {
  const at = spot(el);
  if (motion() !== 'fluid' || !at.w || !s.w) return null;
  return el.animate([over(at, s), { transform: 'none', clipPath: `inset(0px round ${at.r}px)`, transformOrigin: '50% 50%' }], { duration: dur(ms), easing: TRAVEL });
}

/** A full-screen picture that opens out of its thumbnail, follows a finger down, and goes back where it came from. */
export function viewer(d: HTMLDialogElement, img: HTMLElement, thumb: () => HTMLElement | null) {
  let run: Animation[] = [], shutting = false, hidden: HTMLElement | null = null, took = false;
  const show = () => { if (hidden) hidden.style.visibility = ''; hidden = null; };
  const hide = (t: HTMLElement) => { show(); hidden = t; t.style.visibility = 'hidden'; };
  const stop = () => { run.forEach((a) => a.cancel()); run = []; };
  d.addEventListener('close', () => { stop(); show(); shutting = false; img.style.transform = ''; d.style.backgroundColor = ''; });
  const shut = async () => {
    if (!d.open || shutting) return;
    const t = thumb(), s = t && spot(t);
    if (motion() !== 'fluid') { d.close(); return; }
    shutting = true;
    if (run.some((a) => a.playState === 'running')) run.forEach((a) => a.reverse()); // turned round on the way in
    else {
      const was = img.style.transform; img.style.transform = '';
      const at = spot(img), back = getComputedStyle(d).backgroundColor; stop();
      const home = s && onScreen(s) && at.w ? over(at, s) : { opacity: 0, transform: was ? was + ' scale(.92)' : 'scale(.96)' };
      if (t && s && onScreen(s)) hide(t);
      run = [img.animate([{ transform: was || 'none', ...('clipPath' in home ? { clipPath: 'inset(0px round 0px)' } : { opacity: 1 }) }, home], { duration: dur(240), easing: HOME, fill: 'forwards' }), d.animate([{ backgroundColor: back }, { backgroundColor: 'rgb(0 0 0 / 0)' }], { duration: dur(220), easing: 'ease-out', fill: 'forwards' })];
    }
    await Promise.race([Promise.all(run.map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 420))]);
    d.close();
  };
  d.addEventListener('cancel', (e) => { e.preventDefault(); void shut(); });
  // A finger pulling the picture down (or up) takes it along; far or fast enough lets it go, else it returns.
  let g: { x: number; y: number; t: number; dy: number; on: boolean } | null = null;
  // Zoomed in, a finger moves around the picture: that is the browser's.
  const zoom = () => { d.style.touchAction = d.open && (visualViewport?.scale ?? 1) > 1.01 ? 'auto' : ''; };
  const life = new AbortController(); visualViewport?.addEventListener('resize', () => { if (d.isConnected) zoom(); else life.abort(); }, { signal: life.signal });
  d.addEventListener('touchstart', (e) => { took = false; const p = e.touches[0]!; g = e.touches.length === 1 && !shutting && (visualViewport?.scale ?? 1) <= 1.01 ? { x: p.clientX, y: p.clientY, t: e.timeStamp, dy: 0, on: false } : null; }, { passive: true });
  d.addEventListener('touchmove', (e) => {
    if (!g || e.touches.length !== 1) { if (g?.on) img.style.transform = d.style.backgroundColor = ''; g = null; return; }
    const p = e.touches[0]!, dx = p.clientX - g.x; g.dy = p.clientY - g.y;
    if (!g.on) { if (Math.abs(dx) > 10) { g = null; return; } if (Math.abs(g.dy) < 8) return; g.on = took = true; stop(); }
    img.style.transform = `translate(${dx * 0.5}px, ${g.dy}px) scale(${1 - Math.min(0.2, Math.abs(g.dy) / 2200)})`;
    d.style.backgroundColor = `rgb(0 0 0 / ${Math.max(0.35, 0.94 - Math.abs(g.dy) / 520)})`;
  }, { passive: true });
  const up = (e: TouchEvent) => {
    const w = g; g = null; if (!w?.on) return;
    if (e.type === 'touchend' && (Math.abs(w.dy) > 110 || Math.abs(w.dy) / Math.max(1, e.timeStamp - w.t) > 0.6)) { void shut(); return; }
    const from = img.style.transform; img.style.transform = d.style.backgroundColor = '';
    if (motion() === 'fluid') run = [img.animate([{ transform: from }, { transform: 'none' }], { duration: dur(260), easing: TRAVEL })];
  };
  d.addEventListener('touchend', up); d.addEventListener('touchcancel', up);
  return {
    shut,
    /** Whether the last touch pulled the picture: a page of pictures does not also turn on it. */
    get took() { return took; },
    async open() {
      const t = thumb(), s = t ? spot(t) : null;
      d.showModal();
      if (motion() !== 'fluid') return;
      run = [d.animate([{ backgroundColor: 'rgb(0 0 0 / 0)' }, { backgroundColor: getComputedStyle(d).backgroundColor }], { duration: dur(220), easing: 'ease-out' })];
      const pic = img as HTMLImageElement;
      // Its real size is needed first. A picture already on the page is there at once; a slow one simply fades in when it lands.
      if (pic.decode && !(pic.complete && pic.naturalWidth)) { pic.style.opacity = '0'; await Promise.race([pic.decode().catch(() => undefined), new Promise((r) => setTimeout(r, 160))]); pic.style.opacity = ''; }
      if (!d.open || shutting) return;
      const a = t && s && onScreen(s) ? arriveFrom(img, s, 300) : null;
      if (a) { hide(t!); run.push(a); a.finished.then(() => { if (!shutting) show(); }).catch(() => undefined); }
    },
  };
}

let press: { s: Spot; at: number } | null = null;
/** A dialog that grows out of what was pressed to open it (`<dialog class="sheet" data-grow>`), where there is room for one. */
export function growSheet(d: HTMLDialogElement, from = press): void {
  if (!from || motion() !== 'fluid' || performance.now() - from.at > 1500 || matchMedia('(max-width: 760px)').matches) return;
  const at = spot(d), k = Math.max(0.35, Math.min(0.94, from.s.w / at.w));
  d.animate([{ opacity: 0, transform: `translate(${from.s.x + from.s.w / 2 - at.x - at.w / 2}px, ${from.s.y + from.s.h / 2 - at.y - at.h / 2}px) scale(${k})` }, { opacity: 1, offset: 0.35 }, { opacity: 1, transform: 'none' }], { duration: dur(280), easing: TRAVEL });
  for (const c of d.children) c.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], { duration: dur(280) });
}
let wired = false;
export function initGrow(): void {
  if (wired) return; wired = true;
  // The menu the choice stood in, else the control itself.
  addEventListener('click', (e) => { const t = (e.target as Element | null)?.closest?.('button, a'); if (t && e.isTrusted) press = { s: spot(t.closest('.nvg, .rcm') ?? t), at: performance.now() }; }, true);
}
