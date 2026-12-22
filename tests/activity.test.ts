import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITIES, REF_KINDS, activityLine, isActivity, isLiveActivity, isLiveRefKind, isRefKind } from '../src/lib/activity.ts';

test('only sounds and releases can be pointed at today; the rest are reserved names', () => {
  assert.deepEqual(Object.entries(REF_KINDS).filter(([, k]) => k.live).map(([k]) => k), ['sound', 'release']);
  for (const k of ['work', 'session', 'opportunity', 'service', 'event']) { assert.ok(isRefKind(k)); assert.equal(isLiveRefKind(k), false); }
  for (const bad of ['', 'post', 'constructor', '__proto__', 'toString', null, 5, {}]) { assert.equal(isRefKind(bad), false); assert.equal(isLiveRefKind(bad), false); }
});

test('every activity points at a known kind and says one short line', () => {
  for (const [k, a] of Object.entries(ACTIVITIES)) {
    assert.ok(isRefKind(a.ref), k);
    assert.ok(a.line.length > 3 && a.line.length <= 24 && !/[.!]$/.test(a.line), k);
  }
});

test('no activity is switched on yet, so none is written or drawn', () => {
  for (const k of Object.keys(ACTIVITIES)) { assert.ok(isActivity(k)); assert.equal(isLiveActivity(k), false); assert.equal(activityLine(k), ''); }
  for (const bad of ['', 'liked', 'constructor', null, undefined]) { assert.equal(isActivity(bad), false); assert.equal(activityLine(bad), ''); }
});

test('an activity is live only when the kind it points at is live too', () => {
  for (const [k, a] of Object.entries(ACTIVITIES)) if (a.live) assert.ok(REF_KINDS[a.ref].live, k);
});
