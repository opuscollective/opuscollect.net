/**
 * A row put away with a finger: pulled to the left past a third of its width, or flicked. Touch only, and never the only way:
 * the row's own menu does the same. Up and down stays the page's; a pull that stops short goes back.
 *   swipe(list, { row: '.ms-li', front: '.ms-row', label: 'Archive', can, run })
 */
import { dur, motion } from '@/lib/motion';
import { rubber } from '@/scripts/rubber';

export function swipe(list: HTMLElement, o: { row: string; front: string; label(row: HTMLElement): string; can(row: HTMLElement): boolean; run(row: HTMLElement): Promise<boolean> }): void {
  let drop = 0; // a swipe is not a press
  list.addEventListener('click', (e) => { if (performance.now() - drop < 400) { e.preventDefault(); e.stopPropagation(); } }, true);
  list.addEventListener('pointerdown', (e) => {
    const f = (e.target as Element).closest<HTMLElement>(o.front), li = f?.closest<HTMLElement>(o.row);
    if (!f || !li || e.pointerType !== 'touch' || !e.isPrimary || li.hasAttribute('data-going') || !o.can(li)) return;
    const x0 = e.clientX, y0 = e.clientY, w = li.offsetWidth; let x = 0, live = false, v = 0, last = x0, at = e.timeStamp, under: HTMLElement | null = null;
    // The browser's own swipe back starts at the edge: leave it alone.
    if (x0 < 24 || x0 > innerWidth - 24) return;
    const place = (to: number) => { f.style.transform = to ? `translateX(${to}px)` : ''; };
    const glide = (from: number, to: number, ms: number) => { place(to); return motion() === 'fluid' ? f.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: dur(ms), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }).finished.catch(() => undefined) : Promise.resolve(); };
    const clean = () => { under?.remove(); li.classList.remove('is-swiping', 'is-far'); li.removeAttribute('data-going'); };
    const mv = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      if (!live) {
        if (Math.abs(ev.clientY - y0) > 10) { stop(); return; }
        if (dx > -10) return;
        live = true; f.setPointerCapture(e.pointerId); li.classList.add('is-swiping');
        under = document.createElement('span'); under.className = 'swipe-under'; under.setAttribute('aria-hidden', 'true'); under.textContent = o.label(li); li.prepend(under);
      }
      v = (ev.clientX - last) / Math.max(1, ev.timeStamp - at); last = ev.clientX; at = ev.timeStamp;
      x = dx > 0 ? rubber(dx, 60) : dx; place(x); li.classList.toggle('is-far', x < -w * 0.34);
    };
    const stop = () => { f.removeEventListener('pointermove', mv); f.removeEventListener('pointerup', end); f.removeEventListener('pointercancel', end); };
    const end = async (ev: PointerEvent) => {
      stop(); if (!live) return; drop = performance.now(); li.setAttribute('data-going', '');
      if (ev.type === 'pointerup' && (x < -w * 0.34 || (v < -0.6 && x < -40))) {
        const [ok] = await Promise.all([o.run(li), glide(x, -w, 160)]);
        if (ok) return; // the list redraws without it
        x = -w;
      }
      await glide(x, 0, 220); clean();
    };
    f.addEventListener('pointermove', mv); f.addEventListener('pointerup', end); f.addEventListener('pointercancel', end);
  });
}
