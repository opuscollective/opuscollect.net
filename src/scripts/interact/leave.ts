/**
 * Things leaving and changing places in a list. `flip` measures, lets the change happen at once, then plays each item from
 * where it was: only transform and opacity move, so a long list stays smooth and stopping at any moment leaves the page
 * correct. `leave` takes one item out and closes the gap behind it.
 */
import { dur, motion } from '@/lib/motion';

const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)', MOVE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const near = (r: DOMRect) => r.bottom > -200 && r.top < innerHeight + 200;

/** Runs `change` and glides whatever is on screen from its old place to its new one. `key` keeps an item the same item when it is redrawn. */
export function flip(items: () => Iterable<HTMLElement>, change: () => void, o: { ms?: number; key?: (e: HTMLElement) => unknown } = {}): void {
  if (motion() !== 'fluid') { change(); return; }
  const key = o.key ?? ((e: HTMLElement) => e), was = new Map<unknown, DOMRect>();
  for (const e of items()) { const r = e.getBoundingClientRect(); if (near(r)) was.set(key(e), r); }
  change();
  const ms = dur(o.ms ?? 250), moves: [HTMLElement, DOMRect | undefined, DOMRect][] = [];
  for (const e of items()) { const r = e.getBoundingClientRect(); if (near(r)) moves.push([e, was.get(key(e)), r]); }
  for (const [e, a, b] of moves) {
    if (!a) { if (was.size) e.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: ms, easing: OUT, fill: 'backwards' }); continue; }
    const x = a.left - b.left, y = a.top - b.top;
    if (Math.abs(x) + Math.abs(y) > 1) e.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: ms, easing: MOVE });
  }
}

/** Takes these out of their list: they go quickly, then the rest closes up. The focus moves to a neighbour, never to the top of the page. */
export async function leave(gone: HTMLElement[]): Promise<void> {
  const list = gone[0]?.parentElement;
  if (!list) return;
  const had = gone.some((g) => g.contains(document.activeElement));
  const next = gone[gone.length - 1]!.nextElementSibling ?? gone[0]!.previousElementSibling;
  if (motion() !== 'off') await Promise.race([Promise.all(gone.map((g) => g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur(130), easing: 'ease-in', fill: 'forwards' }).finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 260))]);
  flip(() => [...list.children] as HTMLElement[], () => gone.forEach((g) => g.remove()), { ms: 220 });
  if (!had) return;
  const to = next?.querySelector<HTMLElement>('a[href], button') ?? list;
  if (to === list) list.tabIndex = -1; // the last one has gone: the list itself holds the place
  to.focus({ preventScroll: true });
}
