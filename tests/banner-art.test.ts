import test from 'node:test';
import assert from 'node:assert/strict';
import { bannerArt } from '../src/lib/banner-art.ts';

test('the same member always has the same banner, and members differ', () => {
  assert.equal(bannerArt('user-1'), bannerArt('user-1'));
  const all = new Set(Array.from({ length: 200 }, (_, i) => bannerArt('user-' + i)));
  assert.ok(all.size > 195);
});
test('it is small, has no colour of its own and no broken number', () => {
  for (let i = 0; i < 200; i++) { const s = bannerArt('m' + i); assert.ok(s.length < 14_000, String(s.length)); assert.doesNotMatch(s, /NaN|undefined|Infinity|#[0-9a-f]{3,6}"/); }
});
