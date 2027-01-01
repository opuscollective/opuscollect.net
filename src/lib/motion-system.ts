/**
 * The Opus motion system in numbers (Bogo 2026-12-25; docs/opus-motion-system.md). One name per interaction. The same
 * values are custom properties in src/styles/tokens.css, which is what components read; tests/motion-system.test.ts
 * keeps the two the same. `lo` and `hi` are the range each one may be tuned within.
 */
export interface Timing { name: string; ms: number; lo: number; hi: number; what: string }
export const TIMINGS: Timing[] = [
  { name: '--m-feedback', ms: 80, lo: 60, hi: 100, what: 'The first sign that a press was taken' },
  { name: '--m-hover', ms: 140, lo: 120, hi: 160, what: 'Hover, colour, a press let go' },
  { name: '--m-focus', ms: 140, lo: 120, hi: 160, what: 'Focus moving' },
  { name: '--m-icon', ms: 160, lo: 140, hi: 180, what: 'An icon changing face or colour' },
  { name: '--m-toggle', ms: 180, lo: 160, hi: 200, what: 'A switch' },
  { name: '--m-menu', ms: 180, lo: 160, hi: 220, what: 'Menus and popovers opening' },
  { name: '--m-select', ms: 200, lo: 180, hi: 220, what: 'The selected surface gliding' },
  { name: '--m-fan', ms: 200, lo: 180, hi: 220, what: 'Overlapped faces opening' },
  { name: '--m-fold', ms: 220, lo: 200, hi: 240, what: 'Accordions, and a row leaving its list' },
  { name: '--m-rail', ms: 240, lo: 200, hi: 250, what: 'The side bar opening' },
  { name: '--m-reflow', ms: 250, lo: 220, hi: 280, what: 'Results changing places' },
  { name: '--m-resolve', ms: 260, lo: 200, hi: 350, what: 'A picture arriving' },
  { name: '--m-sheet', ms: 300, lo: 250, hi: 350, what: 'A sheet on a phone' },
  { name: '--m-share', ms: 300, lo: 220, hi: 350, what: 'One object becoming another' },
  { name: '--m-create', ms: 340, lo: 280, hi: 380, what: 'Create growing out of its button, on a spring' },
  { name: '--m-create-back', ms: 170, lo: 140, hi: 200, what: 'Create going back into it' },
  { name: '--m-count', ms: 450, lo: 350, hi: 550, what: 'Digits rolling' },
  { name: '--m-ambient', ms: 750, lo: 600, hi: 900, what: 'Light behind a page' },
];
export type Bezier = [number, number, number, number];
export const CURVES: { name: string; at: Bezier; what: string }[] = [
  { name: '--m-ease', at: [0.2, 0.75, 0.25, 1], what: 'Standard: hover, colour, small changes' },
  { name: '--m-out', at: [0.22, 1, 0.36, 1], what: 'Arriving: quick, then settles' },
  { name: '--m-ease-in', at: [0.4, 0, 1, 1], what: 'Leaving' },
  { name: '--m-spatial', at: [0.32, 0.72, 0, 1], what: 'Travelling or changing size' },
  { name: '--m-pop', at: [0.3, 1.45, 0.5, 1], what: 'The navigation mark only: a small overshoot' },
  { name: '--m-drift', at: [0.45, 0, 0.55, 1], what: 'Ambient, soft at both ends' },
];
export const bezier = (b: Bezier) => 'cubic-bezier(' + b.join(', ') + ')';

/** A spring as a CSS `linear()` curve. `bounce` 0 settles without passing its place; 0.3 passes it by a few per cent. */
export function springCurve(bounce: number, steps = 28): string {
  const z = Math.max(0.35, Math.min(1, 1 - bounce)), w = z >= 1 ? 7.5 : 7.5 / z, out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (z >= 1) out.push(1 - Math.exp(-w * t) * (1 + w * t));
    else { const d = w * Math.sqrt(1 - z * z); out.push(1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t))); }
  }
  out[0] = 0; out[steps] = 1;
  return 'linear(' + out.map((v) => +v.toFixed(4)).join(', ') + ')';
}
