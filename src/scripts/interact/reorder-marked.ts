/**
 * For a list whose rows already carry their own grip and buttons. reorder.ts makes them for you: use that one for new lists.
 * Putting a short list in order. Hold a row's grip and drag it, the others make room, and it settles where it is let go.
 * Without dragging: arrow keys on the grip, or a press on it shows Move up and Move down. A row is an <li> with a
 * [data-grip] button and [data-move="-1"] / [data-move="1"] buttons; `name` says what it is out loud.
 */
import { dur, motion } from '@/lib/motion';
import { flip } from './leave';

export function reorder(list: HTMLElement, o: { name(li: HTMLElement): string; say(text: string): void; changed(): void }): void {
  const rows = () => [...list.children].filter((x): x is HTMLElement => x instanceof HTMLElement);
  const done = (li: HTMLElement) => { o.say(o.name(li) + ', ' + (rows().indexOf(li) + 1) + ' of ' + rows().length); o.changed(); };
  const put = (li: HTMLElement, from: number, to: number) => { const all = rows(); if (to > from) all[to]!.after(li); else all[to]!.before(li); };
  const move = (li: HTMLElement, by: number) => {
    const all = rows(), i = all.indexOf(li), to = Math.max(0, Math.min(all.length - 1, i + by));
    if (i === to) return;
    const held = document.activeElement as HTMLElement | null;
    flip(rows, () => put(li, i, to), { ms: 210 });
    if (held && li.contains(held)) held.focus({ preventScroll: true });
    done(li);
  };
  let dragged = false;
  list.addEventListener('keydown', (e) => {
    const g = (e.target as Element).closest('[data-grip]');
    if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault(); move(g.closest('li')!, e.key === 'ArrowUp' ? -1 : 1);
  });
  list.addEventListener('click', (e) => {
    const t = e.target as Element, m = t.closest<HTMLElement>('[data-move]'), g = t.closest('[data-grip]');
    if (m) move(m.closest('li')!, Number(m.dataset.move));
    else if (g && !dragged) { const li = g.closest('li')!, on = !li.classList.contains('is-moving'); rows().forEach((x) => x.classList.toggle('is-moving', x === li && on)); }
  });
  list.addEventListener('pointerdown', (e) => {
    const g = (e.target as Element).closest<HTMLElement>('[data-grip]');
    if (!g || e.button) return;
    const li = g.closest('li')!, all = rows(), from = all.indexOf(li), y0 = e.clientY;
    const h = all.length > 1 ? Math.abs(all[1]!.offsetTop - all[0]!.offsetTop) : li.offsetHeight; // a row and the space after it
    let to = from;
    dragged = false;
    g.setPointerCapture(e.pointerId);
    const drag = (ev: PointerEvent) => {
      const dy = Math.max(-from * h - 12, Math.min((all.length - 1 - from) * h + 12, ev.clientY - y0));
      if (!dragged) { if (Math.abs(dy) < 4) return; dragged = true; list.classList.add('is-drag'); li.classList.add('is-lift'); all.forEach((x) => x.classList.remove('is-moving')); }
      li.style.transform = 'translateY(' + dy + 'px)';
      const n = Math.max(0, Math.min(all.length - 1, from + Math.round(dy / h)));
      if (n === to) return;
      to = n;
      all.forEach((x, i) => { if (x !== li) x.style.transform = i > from && i <= to ? 'translateY(' + -h + 'px)' : i < from && i >= to ? 'translateY(' + h + 'px)' : ''; });
    };
    const end = (ev: PointerEvent) => {
      g.removeEventListener('pointermove', drag); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end);
      if (!dragged) return;
      if (ev.type === 'pointercancel') to = from;
      const was = li.getBoundingClientRect().top;
      list.classList.remove('is-drag'); li.classList.remove('is-lift');
      all.forEach((x) => { x.style.transition = 'none'; x.style.transform = ''; });
      if (to !== from) put(li, from, to);
      void list.offsetHeight; all.forEach((x) => { x.style.transition = ''; });
      const gap = was - li.getBoundingClientRect().top;
      if (gap && motion() === 'fluid') li.animate([{ transform: 'translateY(' + gap + 'px)' }, { transform: 'none' }], { duration: dur(210), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      if (to !== from) done(li);
      setTimeout(() => { dragged = false; }); // the click that follows a drag is not a press
    };
    g.addEventListener('pointermove', drag); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  });
}
