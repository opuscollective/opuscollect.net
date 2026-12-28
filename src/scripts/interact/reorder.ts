/**
 * A list a member puts in order: hold the grip and move the row, press the arrow keys on it, or press it once for Up and Down
 * buttons. Every way does the same thing and says where the row now stands. Rows are the list's own children.
 *   reorder(list, { name: (row) => 'Night drive', moved: () => save() })
 */
import { dur, motion } from '@/lib/motion';
import { say } from '@/scripts/motion/core';
import { flip } from './leave';

const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const GRIP = svg('<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="2.6"/>'), UP = svg('<path d="m6 14 6-6 6 6"/>'), DOWN = svg('<path d="m6 10 6 6 6-6"/>');
let n = 0;
export function reorder(list: HTMLElement, o: { name(row: HTMLElement): string; moved(): void }): { add(row: HTMLElement, to?: HTMLElement): void } {
  const help = document.createElement('span'); help.id = 'ro-' + ++n; help.hidden = true; help.textContent = 'Use the up and down arrow keys, or press for buttons.'; list.after(help);
  const rows = () => [...list.children] as HTMLElement[];
  const paint = () => rows().forEach((r, i, all) => { const [u, d] = r.querySelectorAll<HTMLButtonElement>('.ro__b'); if (u && d) { u.disabled = !i; d.disabled = i === all.length - 1; } });
  const done = (r: HTMLElement) => { paint(); o.moved(); say(`${o.name(r) || 'Row'}, ${rows().indexOf(r) + 1} of ${rows().length}`); };
  const move = (r: HTMLElement, by: number) => {
    const all = rows(), i = all.indexOf(r), to = all[i + by]; if (!to) return;
    const had = document.activeElement as HTMLElement | null;
    flip(rows, () => { if (by > 0) to.after(r); else to.before(r); }, { ms: 200 });
    done(r);
    if (had && r.contains(had)) ((had as HTMLButtonElement).disabled ? r.querySelector<HTMLElement>('.ro__g')! : had).focus({ preventScroll: true });
    r.scrollIntoView({ block: 'nearest' });
  };
  /** One row at a time shows its buttons. */
  const only = (r: HTMLElement | null) => rows().forEach((x) => { x.classList.toggle('is-ud', x === r); x.querySelector('.ro__g')?.setAttribute('aria-expanded', String(x === r)); });
  let dragged = false;
  const pull = (e: PointerEvent, g: HTMLElement, r: HTMLElement) => {
    const all = rows(), tops = all.map((x) => x.getBoundingClientRect().top + scrollY), from = all.indexOf(r), h = r.offsetHeight, step = h + (all.length > 1 ? tops[1]! - tops[0]! - all[0]!.offsetHeight : 0);
    const mid = tops.map((t, i) => t + all[i]!.offsetHeight / 2), y0 = e.pageY; let to = from, at = e.clientY, raf = 0; dragged = false;
    g.setPointerCapture(e.pointerId);
    const draw = () => {
      raf = requestAnimationFrame(draw);
      // Near the top or bottom of the window the page comes along, so a long list can be crossed in one go.
      const pull = at < 90 ? at - 90 : at > innerHeight - 90 ? at - innerHeight + 90 : 0; if (pull) scrollBy({ top: pull / 6, behavior: 'instant' });
      const dy = Math.max(tops[0]! - tops[from]! - 10, Math.min(tops[all.length - 1]! - tops[from]! + 10, at + scrollY - y0)), here = mid[from]! + dy;
      r.style.transform = `translateY(${dy}px)`;
      const k = mid.reduce((b, m, i) => (Math.abs(m - here) < Math.abs(mid[b]! - here) ? i : b), from);
      if (k !== to) { to = k; all.forEach((x, i) => { if (x !== r) x.style.transform = i > from && i <= to ? `translateY(${-step}px)` : i < from && i >= to ? `translateY(${step}px)` : ''; }); }
    };
    const mv = (ev: PointerEvent) => { at = ev.clientY; if (!dragged && Math.abs(ev.pageY - y0) > 4) { dragged = true; list.classList.add('is-sorting'); r.classList.add('is-lifted-row'); only(null); draw(); } };
    const end = (ev: PointerEvent) => {
      for (const t of ['pointermove', 'pointerup', 'pointercancel'] as const) g.removeEventListener(t, t === 'pointermove' ? mv : end); cancelAnimationFrame(raf);
      if (!dragged) return;
      if (ev.type === 'pointercancel') to = from;
      const was = r.getBoundingClientRect().top; list.classList.remove('is-sorting'); r.classList.remove('is-lifted-row'); all.forEach((x) => { x.style.transform = ''; });
      if (to > from) all[to]!.after(r); else if (to < from) all[to]!.before(r);
      if (motion() === 'fluid') r.animate([{ transform: `translateY(${was - r.getBoundingClientRect().top}px)` }, { transform: 'none' }], { duration: dur(200), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      if (to !== from) done(r);
      setTimeout(() => { dragged = false; });
    };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  };
  return {
    /** Gives a row its grip, at its end or inside `to`. */
    add(r, to = r) {
      const box = document.createElement('span'); box.className = 'ro';
      box.innerHTML = `<button class="ro__b" type="button" aria-label="Move up">${UP}</button><button class="ro__b" type="button" aria-label="Move down">${DOWN}</button><button class="ro__g" type="button" aria-describedby="${help.id}">${GRIP}</button>`;
      const [u, d, g] = box.querySelectorAll<HTMLButtonElement>('button'), label = () => g!.setAttribute('aria-label', ('Reorder ' + o.name(r)).trim()); label();
      u!.addEventListener('click', () => move(r, -1)); d!.addEventListener('click', () => move(r, 1));
      g!.addEventListener('focus', label);
      g!.addEventListener('click', () => { if (dragged) return; only(r.classList.contains('is-ud') ? null : r); });
      g!.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); move(r, e.key === 'ArrowUp' ? -1 : 1); } });
      g!.addEventListener('pointerdown', (e) => { if (!e.button && rows().length > 1) pull(e, g!, r); });
      to.append(box); paint();
    },
  };
}
