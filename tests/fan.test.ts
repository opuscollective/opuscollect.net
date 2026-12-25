import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arc } from '../src/lib/fan.ts';
import { FAMILIES } from '../src/data/lab/nav-icons.ts';

test('the fan clears the bar, keeps its rows apart and bows to the right', () => {
  for (const n of [1, 2, 3, 4, 5]) for (const edge of [36, 150]) {
    const f = arc(n, 160, edge, 400, 400, 1200)!, half = 23;
    assert.ok(f.at.every(([x]) => x - half >= edge + 10));
    f.at.slice(1).forEach(([, y], i) => assert.ok(y - f.at[i]![1] >= 46));
    const xs = f.at.map(([x]) => x);
    assert.equal(xs[0], xs.at(-1));
    assert.ok(Math.max(...xs) >= xs[0]!);
  }
});
test('near an edge it slides whole, and gives way to the menu where it cannot fit', () => {
  const low = arc(4, 160, 36, 700, 60, 1200)!;
  assert.ok(low.at.every(([, y]) => y + 23 <= 60));
  assert.equal(arc(4, 160, 36, 90, 90, 1200), null);
  assert.equal(arc(4, 160, 36, 400, 400, 200), null);
});
test('every icon family draws every place, at rest and current', () => {
  const keys = Object.keys(FAMILIES.native).sort();
  for (const f of Object.values(FAMILIES)) { assert.deepEqual(Object.keys(f).sort(), keys); for (const two of Object.values(f)) assert.ok(two.length === 2 && two.every((x) => x.startsWith('<'))); }
});
