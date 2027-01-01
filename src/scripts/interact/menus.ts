/**
 * Small menus that open from a "···" or a filter (`<details>` holding a `.menu`): they grow out of the button that opened
 * them, open upwards when there is no room below, close on Escape or a press outside, give the focus back, and answer the
 * arrow keys. Styles: interact.css. Choosing something closes the menu at once, so it is never waited for.
 */
import { sideFor } from '@/lib/interact';
import { dur, motion } from '@/lib/motion';

const boxOf = (d: Element) => d.querySelector<HTMLElement>(':scope > .menu');
const openOnes = () => [...document.querySelectorAll<HTMLDetailsElement>('details[open]')].filter(boxOf);
const items = (m: HTMLElement) => [...m.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')].filter((e) => e.offsetParent);

function place(d: HTMLDetailsElement, m: HTMLElement) {
  m.classList.remove('is-up');
  const b = d.querySelector('summary')!.getBoundingClientRect(), r = m.getBoundingClientRect();
  const bar = document.querySelector<HTMLElement>('#app-rail');
  const foot = bar && innerWidth <= 640 ? Math.max(0, innerHeight - bar.getBoundingClientRect().top) : 0;
  // Inside a list that scrolls on its own, the room is the list's, less whatever stands on its foot.
  let top = 56, bottom = innerHeight - foot;
  for (let e = d.parentElement; e; e = e.parentElement) {
    if (e.scrollHeight <= e.clientHeight || !/auto|scroll/.test(getComputedStyle(e).overflowY) || e === document.documentElement || e === document.body) continue;
    const s = e.getBoundingClientRect(), pinned = [...e.querySelectorAll('[data-sheet-foot]')].map((n) => n.getBoundingClientRect()).filter((n) => n.height);
    top = Math.max(s.top, 0); bottom = Math.min(bottom, s.bottom, ...pinned.map((n) => n.top)); break;
  }
  const up = sideFor({ top: b.top, bottom: b.bottom, h: m.offsetHeight, viewTop: top, viewBottom: bottom }) === 'up';
  m.classList.toggle('is-up', up);
  // The corner nearest the button is where it grows from.
  const x = Math.max(0, Math.min(m.offsetWidth, b.left + b.width / 2 - r.left));
  m.style.transformOrigin = x + 'px ' + (up ? '100%' : '0');
}
function shut(d: HTMLDetailsElement, refocus: boolean) {
  const m = boxOf(d);
  if (!m || !d.open || m.dataset.leaving) return;
  const s = d.querySelector<HTMLElement>('summary');
  if (refocus) s?.focus({ preventScroll: true });
  const done = () => { delete m.dataset.leaving; d.open = false; };
  if (motion() === 'off') return done();
  m.dataset.leaving = '1';
  const a = m.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur(110), easing: 'ease-in', fill: 'forwards' });
  a.onfinish = () => { done(); a.cancel(); };
  a.oncancel = () => { delete m.dataset.leaving; };
}

export function initMenus() {
  document.addEventListener('toggle', (e) => {
    const d = e.target as HTMLDetailsElement, m = d instanceof HTMLDetailsElement ? boxOf(d) : null;
    if (!m) return;
    if (d.open) { openOnes().forEach((o) => { if (o !== d && !o.contains(d)) shut(o, false); }); place(d, m); }
  }, true);
  document.addEventListener('pointerdown', (e) => { for (const d of openOnes()) if (!d.contains(e.target as Node)) shut(d, false); }, true);
  // The button closes it the same way it opened.
  document.addEventListener('click', (e) => {
    const s = (e.target as Element | null)?.closest?.('summary'), d = s?.parentElement;
    if (d instanceof HTMLDetailsElement && d.open && boxOf(d)) { e.preventDefault(); shut(d, false); }
  }, true);
  document.addEventListener('keydown', (e) => {
    const d = openOnes().pop();
    if (!d) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(d, true); return; }
    if (!d.contains(document.activeElement) || (e.target as Element).matches('input, select, textarea')) return;
    const list = items(boxOf(d)!), i = list.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? (i + 1) % list.length : e.key === 'ArrowUp' ? (i < 0 ? list.length - 1 : (i - 1 + list.length) % list.length) : e.key === 'Home' && i > -1 ? 0 : e.key === 'End' && i > -1 ? list.length - 1 : -1;
    if (to > -1 && list[to]) { e.preventDefault(); list[to]!.focus(); }
  }, true);
}
