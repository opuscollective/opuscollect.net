import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PICK, PRESETS, SIMPLE, TOKENS, LOOK_IDS, cleanValue, decode, encode, look, lookAttrs, lookCss, lookVars, palette, ratio, setValue, valueOf, type LookId, type Theme } from '../src/lib/look.ts';

const DIRS = ['a', 'b', 'c', 'd', 'e'] as const;
test('every direction answers every token, in both themes, with a value its control can make', () => {
  for (const id of DIRS) for (const th of ['dark', 'light'] as Theme[]) for (const t of TOKENS) {
    const v = valueOf(look(id), th, t.key);
    assert.notEqual(v, undefined, id + ' ' + th + ' ' + t.key);
    assert.equal(cleanValue(t.key, v), v, id + ' ' + th + ' ' + t.key + ' = ' + v);
  }
});
test('text is readable on every tone it stands on (WCAG 2.2 AA, 4.5:1)', () => {
  for (const id of DIRS) for (const th of ['dark', 'light'] as Theme[]) {
    const p = palette(look(id), th);
    for (const bg of ['canvas', 'nav', 'surface', 'elevated', 'hover', 'selected']) for (const ink of ['text', 'text2']) assert.ok(ratio(p[ink]!, p[bg]!) >= 4.5, `${id} ${th} ${ink} on ${bg}: ${ratio(p[ink]!, p[bg]!).toFixed(2)}`);
    // Muted text never stands on a selected row (look.css raises it to secondary there).
    for (const bg of ['canvas', 'nav', 'surface', 'elevated', 'hover']) assert.ok(ratio(p.text3!, p[bg]!) >= 4.5, `${id} ${th} text3 on ${bg}: ${ratio(p.text3!, p[bg]!).toFixed(2)}`);
  }
});
test('a look survives its address, and only its changes are carried', () => {
  let l = look('c');
  l = setValue(l, 'dark', 'canvas', '#101012'); l = setValue(l, 'light', 'text', '#000000'); l = setValue(l, 'dark', 'rBub', 24); l = setValue(l, 'dark', 'track', -20); l = setValue(l, 'dark', 'tTabs', 'quiet');
  assert.deepEqual(decode(encode(l)), l);
  assert.equal(encode(setValue(setValue(look('c'), 'dark', 'rBub', 24), 'dark', 'rBub', PRESETS.c.shared.rBub!)), 'c');
});
test('nothing from an address reaches the stylesheet unless a control could have made it', () => {
  for (const bad of ['c_d.canvas-red', 'c_rBub-9px}body{', 'c_tTabs-evil', 'c_family-url', 'c_nope-1', 'c_canvas-101012', 'c_d.rBub-20']) assert.equal(encode(decode(bad)!), 'c', bad);
  assert.equal(decode('x'), null); assert.equal(decode(''), null); assert.equal(decode('c'.repeat(4000)), null);
  assert.equal(valueOf(decode('c_rBub-999')!, 'dark', 'rBub'), 26);
  assert.ok(!/[<>]/.test(lookCss(decode('c_d.canvas-101012')!)));
});
test('motion stays inside the brief’s ranges and never overshoots', () => {
  const R: Record<string, [number, number]> = { mPress: [80, 100], mHover: [120, 160], mSel: [180, 220], mMenu: [160, 220], mModal: [200, 260], mSheet: [220, 300], mSide: [220, 280], mPage: [220, 300], mAtm: [600, 900] };
  for (const id of DIRS) {
    for (const [k, [lo, hi]] of Object.entries(R)) { const v = Number(valueOf(look(id), 'dark', k)); assert.ok(v >= lo && v <= hi, id + ' ' + k + ' ' + v); }
    const y = lookVars(look(id), 'dark')['--lk-ease']!.match(/[\d.]+/g)!.map(Number);
    assert.ok(y[1]! <= 1 && y[3]! <= 1);
  }
});
test('today’s look exists and treatments become attributes', () => {
  assert.ok(LOOK_IDS.includes('now' as LookId));
  assert.equal(lookAttrs(look('b'))['data-lk-tabs'], 'quiet');
  assert.equal(lookAttrs(look('d'))['data-lk-navmat'], 'clear');
});

test('no control overwrites a finished value: the highlight and the shadow stay whole shadows', () => {
  for (const id of LOOK_IDS) for (const t of ['dark', 'light'] as const) {
    const v = lookVars(look(id), t);
    assert.match(v['--lk-inner']!, /^inset 0 1px 0 rgb/);
    assert.match(v['--lk-shadow']!, /rgb\(0 0 0/);
  }
});

test('the three broad sliders move everything they name and nothing else', () => {
  const at = (k: string, v: number) => lookVars(setValue(look('e'), 'dark', k, v), 'dark'), was = lookVars(look('e'), 'dark');
  assert.notEqual(at('lift', 6)['--lk-canvas'], was['--lk-canvas']); assert.equal(at('lift', 6)['--lk-text'], was['--lk-text']);
  assert.equal(parseFloat(at('heft', 40)['--lk-wHead']!) - parseFloat(was['--lk-wHead']!), 40);
  assert.equal(at('round', 0.5)['--lk-rBub'], parseFloat(was['--lk-rBub']!) / 2 + 'px'); assert.equal(at('round', 0.5)['--lk-railW'], was['--lk-railW']);
  for (const [k] of SIMPLE) assert.ok(TOKENS.some((t) => t.key === k), k);
});
test('the browser’s own bars match the canvas of the look Opus wears', () => {
  const pick = decode(PICK)!, layout = readFileSync(new URL('../src/layouts/BaseLayout.astro', import.meta.url), 'utf8');
  for (const t of ['dark', 'light'] as const) assert.ok(layout.includes(lookVars(pick, t)['--lk-canvas']!), t);
});
