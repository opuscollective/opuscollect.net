import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, fromOklch, placeColor, toOklch } from '../src/lib/nav-color.ts';
import { HIS_COLORS, PLACES, decode, encode, look, lookVars, palette, setValue, valueOf } from '../src/lib/look.ts';

test('a colour survives the trip through OKLCH', () => {
  for (const c of ['#4285f4', '#a078f5', '#ffffff', '#131316', '#ffae35']) assert.equal(fromOklch(toOklch(c)), c);
});
test('whatever colour a place is given, it can be seen on the bar and drawn on', () => {
  const wild = ['#000000', '#0000ff', '#ffff00', '#111133', '#fefefe', '#ff00ff', ...Object.values(HIS_COLORS) as string[]];
  for (const c of wild) for (const [dark, bar] of [[true, '#18181b'], [false, '#f4f4f6']] as const) for (const sat of [0, 1, 1.6]) for (const light of [-20, 0, 20]) {
    const at = placeColor(c, dark, bar, sat, light), say = [c, dark, sat, light, JSON.stringify(at)].join(' ');
    assert.ok(contrast(at.on, bar) >= 2.95, say); assert.ok(contrast(at.glyph, at.tile) >= 2.95, say);
  }
});
test('neutral places turn over with the theme, coloured ones keep their hue', () => {
  assert.ok(toOklch(placeColor('#f5f5f7', false, '#f4f4f6').on)[0] < 0.3);
  assert.ok(Math.abs(toOklch(placeColor('#4285f4', false, '#f4f4f6').on)[2] - toOklch('#4285f4')[2]) < 0.05);
});
test('a white number on the badge is readable, and every place is painted in both themes', () => {
  assert.ok(contrast('#ffffff', String(valueOf(look('c'), 'dark', 'bRed'))) >= 4.5);
  for (const t of ['dark', 'light'] as const) { const v = lookVars(look('c'), t); for (const k of PLACES) assert.ok(contrast(v['--h-' + k.slice(1).toLowerCase()]!, palette(look('c'), t).nav!) >= 2.95, t + k); }
});
test('a place colour is one choice for both themes and survives an address', () => {
  const l = setValue(look('c'), 'light', 'hWorld', '#4285f4');
  assert.equal(encode(l), 'c_hWorld-4285f4'); assert.deepEqual(decode(encode(l)), l); assert.equal(valueOf(l, 'dark', 'hWorld'), '#4285f4');
});
