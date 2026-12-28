/**
 * The bar that bends under a finger (Motion Playground only; docs/motion-playground.md). Pure: a spring that can be
 * stopped and retargeted at any moment, and the outline of a capsule whose top edge rises around one place.
 */
export interface Spring { x: number; v: number }
/** One step of a damped spring. `damp` 1 settles without passing its place. Long frames are taken in short ones, so a slow phone lands in the same spot. */
export function step(s: Spring, to: number, stiff: number, damp: number, ms: number): Spring {
  let { x, v } = s; const c = 2 * damp * Math.sqrt(stiff), n = Math.max(1, Math.ceil(ms / 8)), h = Math.min(ms, 64) / 1000 / n;
  for (let i = 0; i < n; i++) { v += (stiff * (to - x) - c * v) * h; x += v * h; }
  return { x, v };
}
export const settled = (s: Spring, to: number, by = 0.2) => Math.abs(s.x - to) < by && Math.abs(s.v) < by * 20;
/** How strongly the place `d` pixels away takes part, 1 under the finger to 0 a tab and a half off. */
export const near = (d: number, wide: number) => { const t = Math.min(1, Math.abs(d) / wide); return (1 - t * t) ** 2; };
/** The capsule w by h, standing `top` below the drawing's edge, lifted by `up` around `x`. */
export function outline(w: number, h: number, top: number, x: number, up: number, wide: number): string {
  const r = h / 2, a = r, b = w - r, p: string[] = [], y = (at: number) => (top - up * near(at - x, wide) * Math.min(1, (at - a) / r, (b - at) / r)).toFixed(2);
  for (let i = 0; i <= 48; i++) { const at = a + ((b - a) * i) / 48; p.push((i ? 'L' : 'M') + at.toFixed(1) + ' ' + y(at)); }
  return p.join('') + `A${r} ${r} 0 0 1 ${b} ${top + h}L${a} ${top + h}A${r} ${r} 0 0 1 ${a} ${top}Z`;
}
