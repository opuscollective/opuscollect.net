import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CURVES, TIMINGS, springCurve } from '../src/lib/motion-system.ts';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
test('every named timing is the same number in tokens.css, follows the Motion setting and sits in its range', () => {
  for (const t of TIMINGS) {
    assert.ok(css.includes(`${t.name}: calc(${t.ms}ms * var(--m-scale))`), t.name);
    assert.ok(t.ms >= t.lo && t.ms <= t.hi, t.name + ' in range');
  }
});
test('every named curve is the same in tokens.css', () => {
  for (const c of CURVES) { const m = new RegExp(c.name + ': cubic-bezier\\(([^)]+)\\)').exec(css); assert.deepEqual(m?.[1]!.split(',').map(Number), c.at, c.name); }
});
test('no other sheet gives a shared token a second value', () => {
  const motion = readFileSync(new URL('../src/styles/motion.css', import.meta.url), 'utf8');
  for (const t of [...TIMINGS, ...CURVES]) assert.ok(!new RegExp('^\\s*' + t.name + ':', 'm').test(motion), t.name);
  assert.ok(!/^\s*--m-arrive:/m.test(motion));
});
test('Reduced takes the travel away, not the answer', () => {
  assert.match(css, /data-motion='reduced'\] \{[^}]*--m-step: 0px[^}]*--m-tap: 1;/);
});
test('a spring starts at 0, ends at 1, and passes its place only when asked to', () => {
  const v = (b: number) => springCurve(b).slice(7, -1).split(',').map(Number);
  for (const b of [0, 0.15, 0.3]) { const a = v(b); assert.equal(a[0], 0); assert.equal(a.at(-1), 1); assert.ok(Math.max(...a) < 1.12); assert.ok(Math.abs(a.at(-2)! - 1) < 0.02, 'settled before the end: ' + a.at(-2)); }
  assert.ok(Math.max(...v(0)) <= 1);
  assert.ok(Math.max(...v(0.35)) > 1.01);
});
