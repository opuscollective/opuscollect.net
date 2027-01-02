/**
 * The picture behind a member who has not added a banner (Bogo 2027-01-01: "an intentional, premium default banner
 * experience for members without uploaded artwork"). The same member always gets the same one, from their id; four
 * scenes in the page's own ink, so it is graphite and silver on black and soft grey on white. It is light, not content: it
 * says nothing about the person, and a banner of their own replaces it at once. Drawn in the page: no request, no colour.
 * Sibling of src/lib/sound-art.ts (sounds) and src/lib/face.ts (people). Tests: tests/banner-art.test.ts.
 */
import { seeded } from './sound-art.ts';

const W = 1600, H = 520;
const f = (n: number) => (Math.round(n * 10) / 10).toString();
const stops = (...s: [number, number][]) => s.map(([o, a]) => `<stop offset="${o}" stop-color="currentColor" stop-opacity="${a}"/>`).join('');
type Scene = (r: () => number) => string;
const SCENES: Scene[] = [
  // Horizon: the edge of a world with the light just behind it.
  (r) => {
    const x = 560 + r() * 760, top = 150 + r() * 70, R = 1700 + r() * 900, lit = (x / W) * 100;
    return `<radialGradient id="bn-g" gradientUnits="userSpaceOnUse" cx="${f(x)}" cy="${f(top)}" r="760" gradientTransform="translate(0 ${f(top * .62)}) scale(1 .38)">${stops([0, .5], [.35, .17], [1, 0])}</radialGradient>`
      + `<linearGradient id="bn-l">${stops([0, 0], [Math.max(.02, lit / 100 - .34), .05], [lit / 100, .95], [Math.min(.98, lit / 100 + .34), .05], [1, 0])}</linearGradient>`
      + `<path d="M0 0H${W}V${H}H0z" fill="url(#bn-g)"/><circle cx="${f(x)}" cy="${f(top + R)}" r="${f(R)}" fill="var(--bg)" fill-opacity=".78"/><path d="M0 ${f(top + R - Math.sqrt(R * R - x * x))}A${f(R)} ${f(R)} 0 0 1 ${W} ${f(top + R - Math.sqrt(R * R - (W - x) ** 2))}" fill="none" stroke="url(#bn-l)" stroke-width="2"/>`;
  },
  // Folds: tall sheets of light, one over the next.
  (r) => {
    const n = 9, lean = (r() - .5) * 320; let out = `<linearGradient id="bn-g">${stops([0, .3], [1, 0])}</linearGradient>`;
    for (let i = 0; i < n; i++) { const a = -120 + i * (W / n) * 1.1 + r() * 70, b = a + lean, k = 90 + r() * 90, w = 260 + r() * 160; out += `<path d="M${f(a)} 0C${f(a + k)} 170 ${f(b - k)} 350 ${f(b)} ${H}H${f(b + w)}C${f(b + w - k)} 350 ${f(a + w + k)} 170 ${f(a + w)} 0Z" fill="url(#bn-g)" fill-opacity="${f(.55 + r() * .45)}"/>`; }
    return out;
  },
  // Range: lines of level, near and far.
  (r) => {
    const p = [r() * 6, r() * 6, r() * 6], peak = .5 + r() * .36; let d = '';
    for (let k = 0; k < 15; k++) { for (let i = 0; i <= 40; i++) { const u = i / 40, e = Math.exp(-(((u - peak) / .3) ** 2)); d += (i ? 'L' : 'M') + Math.round(u * W) + ' ' + f(150 + k * 23 - e * (1 - k / 17) * (62 + 38 * Math.sin(u * 13 + p[0]! + k * .24) + 26 * Math.sin(u * 27 + p[1]! - k * .16)) - 7 * Math.sin(u * 7 + p[2]!)); } }
    return `<radialGradient id="bn-g" cx="${f(peak)}" cy=".3" r=".62">${stops([0, .2], [1, 0])}</radialGradient><linearGradient id="bn-l">${stops([0, .05], [peak, .62], [1, .08])}</linearGradient><path d="M0 0H${W}V${H}H0z" fill="url(#bn-g)"/><path d="${d}" fill="none" stroke="url(#bn-l)" stroke-width="1.3" stroke-linejoin="round"/>`;
  },
  // Orbit: wide rings around a light that is out of the picture.
  (r) => {
    const x = r() < .3 ? 180 + r() * 220 : 1120 + r() * 360, y = -60 - r() * 110; let out = `<radialGradient id="bn-g" gradientUnits="userSpaceOnUse" cx="${f(x)}" cy="${f(y)}" r="900">${stops([0, .46], [.5, .12], [1, 0])}</radialGradient><path d="M0 0H${W}V${H}H0z" fill="url(#bn-g)"/>`;
    for (let i = 0; i < 9; i++) { const R = 170 + i * 105 + r() * 30; out += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R)}" fill="none" stroke="currentColor" stroke-opacity="${f(Math.max(.05, .42 - i * .045))}" stroke-width="${i === 2 ? 2 : 1.2}"/>`; }
    return out;
  },
];
/** The drawing, for the inside of the banner's box. `seed`: something of theirs that never changes. */
export function bannerArt(seed: string): string {
  const r = seeded('banner:' + seed), scene = SCENES[Math.floor(r() * SCENES.length)]!;
  return `<svg class="pf-bn__art" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">${scene(r)}</svg>`;
}
