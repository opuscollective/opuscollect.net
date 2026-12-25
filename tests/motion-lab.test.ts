import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEMOS, PRESETS, PRESET_IDS, cleanLab, decodeLab, encodeLab, labVars } from '../src/lib/motion-lab.ts';
import { TIMINGS } from '../src/lib/motion-system.ts';

test('settings survive the address, and only what differs is written', () => {
  for (const p of PRESET_IDS) assert.equal(encodeLab(p, PRESETS[p].v), p);
  const l = { ...PRESETS.b.v, press: 0.95, reduced: true, ease: 'linear' as const, blur: 0 };
  assert.deepEqual(decodeLab(encodeLab('b', l)), { p: 'b', l });
});
test('a made-up address falls back to the preset, value by value', () => {
  assert.deepEqual(decodeLab('zz_press-9_blur-x_ease-;}body{_stagger-').l, PRESETS.d.v);
  assert.deepEqual(cleanLab({ speed: Infinity, press: '0.9', shadow: -1 }, 'a'), PRESETS.a.v);
});
test('the Opus preset is what the app ships: every timing at its own value', () => {
  const v = labVars(PRESETS.d.v);
  for (const t of TIMINGS) assert.equal(v[t.name], `calc(${t.ms}ms * var(--m-scale))`);
  assert.equal(v['--m-tap'], '0.97'); assert.equal(v['--m-tap-sm'], '0.94'); assert.equal(v['--m-press'], '0.98'); assert.equal(v['--m-step'], '8px');
});
test('reduced and off never travel, press or blur', () => {
  for (const l of [{ ...PRESETS.c.v, reduced: true }, { ...PRESETS.c.v, on: false }]) { const v = labVars(l); assert.equal(v['--m-step'], '0px'); assert.equal(v['--m-tap'], '1'); assert.equal(v['--il-blur'], '0px'); }
});
test('every demonstration is listed once', () => { assert.equal(new Set(DEMOS.map((d) => d.id)).size, DEMOS.length); });
