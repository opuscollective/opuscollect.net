import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PICK, decode, lookVars } from '../src/lib/look.ts';

/** Words on glass must read whatever is behind it: the worst case is a pure white, or pure black, picture. What is behind
 *  is dimmed first (--glass-dim), then the pane is laid over it, then its sheen, strongest at the top. */
const css = readFileSync('src/styles/material.css', 'utf8');
const block = (selector: string) => { const i = css.indexOf('\n' + selector + ' {'); assert.ok(i >= 0, selector); return css.slice(i, css.indexOf('}', i)); };
const base = { light: block(':root, .tone-light'), dark: block("[data-theme='dark'], .tone-dark") };
const own = { clear: { light: block("[data-glass='clear']"), dark: block("[data-glass='clear'][data-theme='dark']") }, balanced: { light: '', dark: '' }, deep: { light: block("[data-glass='deep']"), dark: block("[data-glass='deep'][data-theme='dark']") } };
const pick = decode(PICK)!;
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

for (const theme of ['light', 'dark'] as const) for (const strength of ['clear', 'balanced', 'deep'] as const) {
  const find = (re: RegExp) => (re.exec(own[strength][theme]) ?? re.exec(base[theme]))![1]!;
  const dim = Number(find(/--glass-dim: ([\d.]+)/)), tint = rgb(find(/--glass-tint: (#[0-9a-f]{6})/)), sheen = Number(/--glass-sheen:[^;]*?rgb\(255 255 255 \/ ([\d.]+)\)/.exec(base[theme])![1]);
  for (const weight of ['regular', 'thin', 'dense']) test(`${theme}, ${strength}, ${weight}: words read over white and over black`, () => {
    const a = Number(find(new RegExp('--glass-' + weight + ': (\\d+)%'))) / 100;
    const ink = rgb(weight === 'regular' ? find(/--glass-ink-2: (#[0-9a-f]{6})/) : lookVars(pick, theme)['--lk-text2']!);
    for (const back of [255, 0]) for (const lit of [0, sheen]) {
      const glass = tint.map((t) => { const v = t * a + Math.min(255, back * dim) * (1 - a); return v + (255 - v) * lit; });
      assert.ok(ratio(ink, glass) >= 4.5, `over ${back}, sheen ${lit}: ${ratio(ink, glass).toFixed(2)}`);
    }
  });
}
test('no blur, or less transparency asked for: solid', () => {
  assert.match(css, /@supports not[\s\S]*--glass-regular: 100%/);
  assert.match(css, /prefers-reduced-transparency: reduce[\s\S]*--glass-regular: 100%/);
});
