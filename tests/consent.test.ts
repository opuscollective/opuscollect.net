import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consentProblem, discordConsentParam, discordMayCreate } from '../src/lib/consent.ts';

test('both confirmations given as true pass', () => {
  assert.equal(consentProblem({ agree: true, adult: true }), null);
});
test('a missing or false age confirmation is refused', () => {
  assert.equal(consentProblem({ agree: true }), 'adult');
  assert.equal(consentProblem({ agree: true, adult: false }), 'adult');
  assert.equal(consentProblem({ agree: true, adult: null }), 'adult');
});
test('only the boolean true counts, never a look-alike', () => {
  for (const v of ['true', 'on', 'yes', 1, '1', {}, [], 18, '18'] as unknown[]) {
    assert.equal(consentProblem({ agree: true, adult: v }), 'adult', String(v));
    assert.equal(consentProblem({ agree: v, adult: true }), 'agree', String(v));
  }
});
test('terms are asked before age, and nothing at all is refused', () => {
  assert.equal(consentProblem({}), 'agree');
  assert.equal(consentProblem(null), 'agree');
  assert.equal(consentProblem(undefined), 'agree');
  assert.equal(consentProblem({ adult: true }), 'agree');
});
test('Discord: a new account needs the stored yes', () => {
  assert.equal(discordMayCreate({ ok: true }), true);
  for (const held of [null, undefined, {}, { ok: false }, { ok: 'true' }, { ok: 1 }] as unknown[]) assert.equal(discordMayCreate(held as never), false);
});
test('Discord: only ok=1 on the way out counts', () => {
  assert.equal(discordConsentParam('1'), true);
  for (const v of [null, '', '0', 'true', 'yes', '11']) assert.equal(discordConsentParam(v), false);
});
