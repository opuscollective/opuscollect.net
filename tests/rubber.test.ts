import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

// The curve alone, lifted out of the browser file (whose other imports need the page).
const src = readFileSync(new URL('../src/scripts/rubber.ts', import.meta.url), 'utf8');
const fn = src.slice(src.indexOf('export function rubber'), src.indexOf('/** The same, honouring'));
const rubber = new Function(stripTypeScriptTypes(fn).replace('export ', '') + 'return rubber;')() as (by: number, limit: number) => number;

test('it resists from the first pixel, more the further it is pulled, and never reaches the limit', () => {
  assert.equal(rubber(0, 96), 0);
  let last = 0, step = Infinity;
  for (let by = 10; by <= 2000; by += 10) {
    const y = rubber(by, 96);
    assert.ok(y > last && y < 96 && y < by);
    assert.ok(y - last < step);
    step = y - last; last = y;
  }
});
test('both directions are the same, and no room means no movement', () => {
  assert.equal(rubber(-50, 96), -rubber(50, 96));
  assert.equal(rubber(50, 0), 0);
});
