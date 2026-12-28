import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEMOS, PRESETS, PRESET_IDS, cleanLab, decodeLab, encodeLab, labVars } from '../src/lib/motion-lab.ts';
import { near, outline, settled, step } from '../src/lib/bend.ts';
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

test('the Opus preset leaves the glass as the app has it', () => { assert.ok(!Object.keys(labVars(PRESETS.d.v)).some((k) => k.startsWith('--glass'))); });
test('the spring settles, whatever the frame rate, and never passes its place at full damping', () => {
  for (const ms of [8, 16, 33, 64]) for (const damp of [0.4, 1, 1.4]) {
    let s = { x: 0, v: 0 }, top = 0; for (let t = 0; t < 4000; t += ms) { s = step(s, 100, 900, damp, ms); top = Math.max(top, s.x); }
    assert.ok(settled(s, 100), ms + ' ' + damp); if (damp >= 1) assert.ok(top < 100.5);
  }
});
test('the bar bends around the finger only, and keeps its ends', () => {
  assert.equal(near(0, 90), 1); assert.equal(near(90, 90), 0); assert.equal(near(400, 90), 0);
  assert.equal(outline(380, 62, 26, 190, 0, 114), outline(380, 62, 26, 40, 0, 114));
  const ys = [...outline(380, 62, 26, 31, 15, 114).matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(ys[0]![1], 26); assert.ok(ys.every(([, y]) => y! >= 10));
});
