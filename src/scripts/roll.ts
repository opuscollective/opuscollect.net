/**
 * Rolls a number drawn by `rollHtml` (src/lib/population.ts) from one value to another: only the digits that change move,
 * each down its own column, slowing into place. The number a screen reader hears is the final one from the start.
 * Motion reduced or off: it is simply the new number.
 */
import { num, rollHtml } from '@/lib/population';

export function rollTo(host: HTMLElement, was: number, n: number, ms = 1100) {
  host.innerHTML = rollHtml(n);
  const m = document.documentElement.dataset.motion;
  if (was === n || (m && m !== 'fluid')) return;
  const now = [...num(n)], old = [...num(was)].reverse();
  const cells = [...host.querySelectorAll<HTMLElement>('.roll__d, .roll__c')];
  now.reverse().forEach((c, i) => {
    const el = cells[cells.length - 1 - i]!, o = old[i];
    if (o === c) return;
    if (!/\d/.test(c) || o === undefined || !/\d/.test(o)) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms * .6, easing: 'ease', fill: 'backwards' }); return; }
    // 9 to 0 goes on downwards to the 0 that follows the 9, never back up through all ten.
    const s = el.querySelector<HTMLElement>('.roll__s')!, end = Number(c) < Number(o) ? (c === '0' ? 10 : Number(c)) : Number(c);
    s.animate([{ transform: `translateY(${-Number(o)}em)` }, { transform: `translateY(${-end}em)` }], { duration: ms, easing: 'cubic-bezier(.22, 1, .3, 1)', fill: 'backwards' });
  });
}
