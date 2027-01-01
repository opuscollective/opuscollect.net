/**
 * A person's picture, carried from where it was pressed to the top of their profile, and back. Only the picture that is
 * really on both pages travels; the page never waits for it. Wired once with the shell (ui.ts).
 */
import { dur, motion } from '@/lib/motion';
import { arriveFrom, onScreen, spot, type Spot } from './object';

const FACE = '.ptr__pic, .person__pic, .on-p__pic, .ms-pic, .fp__av, .wt__pic, img';
const PORTRAIT = '.pf-hd__av:not(.st-blank:not([data-i]))'; // initials travel like a photograph does; the bare mark does not
const faceIn = (a: Element) => { const f = a.matches(FACE) ? a : a.querySelector(FACE); return f instanceof HTMLElement && !f.matches('.st-blank:not([data-i]), .skel') ? f : null; };
/** Two pictures of one shape can be one picture on its way: a person is a circle on both pages. */
const alike = (a: Spot, b: Spot) => Math.abs(a.w / a.h - b.w / b.h) < 0.05;

let went: { path: string; el: HTMLElement; s: Spot; at: number } | null = null; // a face that was pressed
let left: { path: string; s: Spot; near: Spot | null } | null = null; // a profile being left
let came: { path: string; s: Spot } | null = null;

let wired = false;
export function initPerson(): void {
  if (wired) return; wired = true;
  addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="/"]'); went = null;
    if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    // The name beside a picture is the same person: look in the link, then in the row it stands in.
    const f = faceIn(a) ?? [...(a.closest('.ptr, .person, .fp, .rowi, li')?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])].filter((x) => x.pathname === a.pathname).map(faceIn).find(Boolean);
    if (f) went = { path: a.pathname, el: f, s: spot(f), at: performance.now() };
  }, true);
  addEventListener('opus:going', () => {
    if (went) { if (went.el.isConnected && went.el.offsetParent) went.s = spot(went.el); if (performance.now() - went.at > 6000) went = null; }
    const p = document.querySelector<HTMLElement>(PORTRAIT);
    left = p ? { path: p.closest<HTMLElement>('[data-handle]')?.dataset.handle ?? '', s: spot(p), near: came?.s ?? null } : null;
  });
  addEventListener('opus:put', (e) => {
    const how = (e as CustomEvent<{ how: string }>).detail.how, to = went, from = left; went = left = null;
    if (motion() !== 'fluid') return;
    // After the page has been scrolled to its place, in the same frame.
    queueMicrotask(() => {
      const p = document.querySelector<HTMLElement>(PORTRAIT);
      if (how === 'push' && to && p && to.path === location.pathname && onScreen(to.s)) {
        came = { path: to.path, s: to.s };
        const main = document.getElementById('main')!; main.classList.remove('is-in');
        if (!alike(to.s, spot(p))) return;
        arriveFrom(p, to.s, 320);
        // Everything else on the page is new: it arrives around the picture.
        for (const x of document.querySelectorAll<HTMLElement>('.pf-hd > :not(.pf-hd__av), .pf-bn, .pft, .pn')) if (!x.contains(p)) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur(220), easing: 'ease-out' });
      } else if (how === 'pop' && from && came && onScreen(from.s)) {
        const all = [...document.querySelectorAll<HTMLAnchorElement>(`a[href="${CSS.escape(came.path).replace(/\\\//g, '/')}"]`)].map(faceIn).filter((f): f is HTMLElement => !!f && !!f.offsetParent && onScreen(spot(f)));
        const far = (f: Element) => { const s = spot(f); return from.near ? Math.hypot(s.x - from.near.x, s.y - from.near.y) : 0; };
        const f = all.sort((a, b) => far(a) - far(b))[0];
        if (f && alike(from.s, spot(f))) { f.style.zIndex = '2'; const a = arriveFrom(f, from.s, 280); if (a) a.finished.catch(() => undefined).then(() => { f.style.zIndex = ''; }); else f.style.zIndex = ''; }
        came = null;
      }
    });
  });
}
