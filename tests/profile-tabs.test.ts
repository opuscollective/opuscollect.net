import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROFILE_TABS, landing, settle, tabOf } from '../src/lib/profile-tabs.ts';
import { short } from '../src/lib/profile-header.ts';

test('the four tabs, in the one order every profile has', () => {
  assert.deepEqual(PROFILE_TABS.map((t) => t.label), ['Posts', 'Works', 'Library', 'Credits']);
});
test('addresses from before the four tabs still open the right one', () => {
  assert.equal(tabOf('#credits'), 'credits'); assert.equal(tabOf('#photos'), 'works'); assert.equal(tabOf('#demos'), 'library'); assert.equal(tabOf('#overview'), 'posts');
  for (const h of ['', '#connections', '#about', '#constructor']) assert.equal(tabOf(h), null);
});
test('a swipe settles on the next tab when it went far or fast enough, else it returns', () => {
  assert.equal(settle(-200, 0, 390), 1); assert.equal(settle(200, 0, 390), -1);
  assert.equal(settle(-60, -0.8, 390), 1); assert.equal(settle(-60, 0.8, 390), 0); assert.equal(settle(-60, 0, 390), 0); assert.equal(settle(-5, -3, 390), 0);
});
test('each tab keeps its own place once the bar is stuck; before that nothing moves', () => {
  assert.equal(landing(100, 400, 900), 100); assert.equal(landing(700, 400, 900), 900); assert.equal(landing(700, 400, undefined), 400);
});
test('a count: whole to 9,999, then short, and zero is said plainly', () => {
  assert.equal(short(0), '0'); assert.equal(short(1999), '1,999'); assert.equal(short(12_400), '12.4K'); assert.equal(short(20_000), '20K'); assert.equal(short(1_250_000), '1.3M');
});
