/**
 * A picture that had to be waited for settles in instead of popping: one listener for the whole page (`load` is caught on
 * its way down), only for the pictures named here, and only when it really took time. A picture the browser already had
 * is simply there. No low-resolution copy exists for Opus's pictures, so the wait shows the quiet fill they stand on.
 */
import { dur, motion } from '@/lib/motion';
const SOFT = '.fp__pic img, .pt img, .sg__shots img, .ms-m img, .dx-t img, [data-soft-img]';
const WAITED = 120;
export function initImages() {
  const seen = new WeakMap<Element, number>();
  document.addEventListener('load', (e) => {
    const i = e.target as HTMLImageElement;
    if (!(i instanceof HTMLImageElement) || motion() !== 'fluid' || !i.matches(SOFT) || seen.has(i)) return;
    seen.set(i, 1);
    const t = performance.getEntriesByName(i.currentSrc).pop() as PerformanceResourceTiming | undefined;
    if (!t || t.responseEnd - t.startTime < WAITED || performance.now() - t.responseEnd > 500) return;
    const r = i.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    i.animate([{ opacity: 0, filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: dur(260), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }, true);
}
