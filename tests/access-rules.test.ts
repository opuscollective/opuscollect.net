import test from 'node:test';
import assert from 'node:assert/strict';
import { allowanceOf, held, planRules, readRules } from '../src/lib/access-rules.ts';

const base = readRules(null);
test('nothing stored is the ordinary rule: three each, no limit, nothing paused', () => {
  assert.deepEqual(base, { allowance: 3, per: {}, capacity: null, membersPaused: false, joiningPaused: false });
  assert.deepEqual(readRules('x'), base);
  assert.deepEqual(readRules({ allowance: -1, capacity: 'many', membersPaused: 'yes', per: { abcdef: 1.5 } }), base);
});
test('one member can have their own number, zero included', () => {
  const r = readRules({ allowance: 3, per: { member01: 0, member02: 10, x: 4 } });
  assert.equal(allowanceOf(r, 'member01'), 0); assert.equal(allowanceOf(r, 'member02'), 10); assert.equal(allowanceOf(r, 'member03'), 3); assert.equal(r.per.x, undefined);
});
test('what an admin types is whole or refused, and keeps the members’ own numbers', () => {
  const now = readRules({ per: { member01: 9 } });
  assert.deepEqual(planRules(now, { allowance: '0', capacity: '', membersPaused: true }), { allowance: 0, per: { member01: 9 }, capacity: null, membersPaused: true, joiningPaused: false });
  assert.equal((planRules(now, { allowance: '', capacity: '' }) as { field: string }).field, 'allowance');
  assert.equal((planRules(now, { allowance: 51, capacity: '' }) as { field: string }).field, 'allowance');
  for (const capacity of ['0', '-5', '1.5', 'lots']) assert.equal((planRules(now, { allowance: 3, capacity }) as { field: string }).field, 'capacity');
});
test('a pause holds the right people', () => {
  assert.equal(held(base, 5000, true), null);
  const m = { ...base, membersPaused: true };
  assert.equal(held(m, 1, true), 'members'); assert.equal(held(m, 1, false), null);
  assert.equal(held({ ...base, joiningPaused: true }, 1, false), 'paused');
});
test('full is at the number, not past it', () => {
  const r = { ...base, capacity: 50 };
  assert.equal(held(r, 49, false), null); assert.equal(held(r, 50, false), 'full'); assert.equal(held(r, 51, true), 'full');
});
