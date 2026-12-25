import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/** Words on glass must read whatever is behind it: the worst case is a pure white, or pure black, picture. */
const css = readFileSync('src/styles/material.css', 'utf8'), tok = readFileSync('src/styles/tokens.css', 'utf8');
const pct = (n: string) => Number(new RegExp('--glass-' + n + ': (\\d+)%').exec(css)![1]) / 100;
const hex = (block: string, name: string) => { const h = new RegExp(name + ': #([0-9a-f]{6})').exec(block)![1]!; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
const dark = tok.slice(tok.indexOf("[data-theme='dark']")), light = tok;

for (const [theme, block] of [['light', light], ['dark', dark]] as const) for (const weight of ['thin', 'regular', 'dense']) for (const [name, back] of [['white', 255], ['black', 0]] as const)
  test(`${theme}, ${weight} glass over ${name}`, () => {
    const a = pct(weight), glass = hex(block, '--surface-raised').map((v) => v * a + back * (1 - a));
    assert.ok(ratio(hex(block, '--text-2'), glass) >= 4.5, 'secondary words ' + ratio(hex(block, '--text-2'), glass).toFixed(2));
  });
test('no blur, or less transparency asked for: solid', () => {
  assert.match(css, /@supports not[\s\S]*--glass-thin: 100%/);
  assert.match(css, /prefers-reduced-transparency: reduce[\s\S]*--glass-thin: 100%/);
});
