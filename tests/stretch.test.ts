import test from 'node:test';
import assert from 'node:assert/strict';
import { STRETCH, edges } from '../src/lib/stretch.ts';

test('the edge in front goes first', () => {
  const r = edges(80), l = edges(-80);
  assert.ok(r.end < r.start); assert.ok(l.start < l.end); assert.deepEqual([r.end, r.start], [l.start, l.end]);
});
test('a long way pulls less, and never past the limit', () => {
  const far = edges(900), near = edges(90);
  assert.ok(far.start < near.start);
  for (const d of [1, 40, 160, 600, 5000]) assert.ok(edges(d).start <= STRETCH.lead + STRETCH.pull && edges(d).start >= STRETCH.lead);
});
test('no pull is the standard slide', () => { const e = edges(200, { lead: 200, pull: 0 }); assert.equal(e.start, e.end); });
