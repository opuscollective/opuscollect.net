import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUIDES, GAP_MS, TOUR_GAP_MS, PER_DAY, cleanSeen, eligible, mayShow, mergeSeen, pick, seen, type GuideContext, type GuideItem } from '../src/lib/guide.ts';

const ctx = (o: Partial<GuideContext> = {}): GuideContext => ({ path: '/world', phone: false, days: 0, seen: {}, shown: [], now: 1_000_000_000, busy: false, has: () => true, ...o });
const hint: GuideItem = { id: 'a-hint', version: 2, kind: 'hint', title: 't', body: 'b', anchor: '.x' };

test('a dismissal is remembered by id and version', () => {
  assert.equal(seen({}, hint), false);
  assert.equal(seen({ 'a-hint': 1 }, hint), false, 'an older version shows again');
  assert.equal(seen({ 'a-hint': 2 }, hint), true);
  assert.equal(seen({ 'a-hint': 3 }, hint), true);
  assert.equal(pick([hint], ctx({ seen: { 'a-hint': 2 } })), null);
});

test('only one item, the lowest order first', () => {
  const b: GuideItem = { ...hint, id: 'b-hint', order: 1 };
  assert.equal(pick([hint, b], ctx())?.id, 'b-hint');
});

test('nothing while the member is busy', () => {
  assert.equal(pick([hint], ctx({ busy: true })), null);
});

test('pacing: a daily cap and a gap between two', () => {
  const now = 1_000_000_000;
  assert.equal(mayShow({ busy: false, now, shown: [now - GAP_MS + 1] }), false);
  assert.equal(mayShow({ busy: false, now, shown: [now - GAP_MS - 1] }), true);
  assert.equal(mayShow({ busy: false, now, shown: Array.from({ length: PER_DAY }, (_, i) => now - GAP_MS * (i + 2)) }), false);
  assert.equal(mayShow({ busy: false, now, shown: [now - 90_000_000, now - 90_000_001] }), true, 'yesterday does not count');
});

test('place, device and time rules', () => {
  assert.equal(eligible({ ...hint, on: ['/demos'] }, ctx()), false);
  assert.equal(eligible({ ...hint, on: ['/world'] }, ctx({ path: '/world/birmingham' })), true);
  assert.equal(eligible({ ...hint, on: ['/world$'] }, ctx({ path: '/world/birmingham' })), false);
  assert.equal(eligible({ ...hint, notOn: ['/world'] }, ctx()), false);
  assert.equal(eligible({ ...hint, only: 'phone' }, ctx()), false);
  assert.equal(eligible({ ...hint, only: 'phone' }, ctx({ phone: true })), true);
  assert.equal(eligible({ ...hint, afterDays: 2 }, ctx({ days: 1 })), false);
  assert.equal(eligible(hint, ctx({ has: () => false })), false, 'a hint needs its anchor on screen');
  assert.equal(eligible({ ...hint, kind: 'announce' }, ctx({ has: () => false })), true);
});

test('a quiet item never opens by itself', () => {
  assert.equal(pick([{ ...hint, quiet: true }], ctx()), null);
});

test('stored maps are cleaned and merged upward', () => {
  assert.deepEqual(cleanSeen({ 'ok-id': 2, 'Bad Id': 1, x: 'no', 'neg-1': -1, 'big-1': 5000 }), { 'ok-id': 2 });
  assert.deepEqual(cleanSeen('nope'), {});
  assert.deepEqual(mergeSeen({ a1: 2, b1: 1 }, { a1: 1, c1: 3 }), { a1: 2, b1: 1, c1: 3 });
});

test('the registry is well formed', () => {
  const ids = new Set<string>();
  for (const g of GUIDES) {
    assert.match(g.id, /^[a-z0-9][a-z0-9-]{1,48}$/);
    assert.ok(!ids.has(g.id), 'duplicate id ' + g.id); ids.add(g.id);
    assert.ok(g.version >= 1 && g.title.length <= 60 && g.body.length <= 160, g.id);
    if (g.kind === 'hint') assert.ok(g.anchor, g.id + ' needs an anchor');
  }
});

test('the welcome tour: one cue per place, past the daily cap, never two close together', () => {
  const now = 1_000_000_000;
  const tour = GUIDES.filter((i) => i.tour);
  assert.ok(tour.length >= 5);
  for (const i of tour) { assert.equal(i.kind, 'hint'); assert.ok(i.anchor, i.id + ' points at a control'); assert.ok(!/soon|event/i.test(i.title + i.body), i.id + ' names nothing that is not live'); }
  const full = Array.from({ length: PER_DAY }, (_, k) => now - GAP_MS * (k + 2));
  assert.equal(mayShow({ busy: false, now, shown: full }, true), true, 'not held to the daily cap');
  assert.equal(mayShow({ busy: false, now, shown: full }), false, 'everything else still is');
  assert.equal(mayShow({ busy: false, now, shown: [now - TOUR_GAP_MS + 1] }, true), false);
  assert.equal(mayShow({ busy: true, now, shown: [] }, true), false);
  assert.equal(pick(GUIDES, ctx({ path: '/sounds', shown: full, now }))?.id, 'tour-sounds');
  assert.equal(pick(GUIDES, ctx({ path: '/sounds', seen: { 'tour-sounds': 1, 'tour-profile': 1 } })), null, 'said once');
});
