import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backedOnly, isBacked } from '../src/lib/specialty-proof.ts';

test('a specialty shows only when real work backs it', () => {
  const none = { roles: [], photos: 0 };
  assert.equal(isBacked('photographer', none), false);
  assert.equal(isBacked('photographer', { roles: [], photos: 3 }), true);
  assert.equal(isBacked('producer', { roles: ['primary-artist'], photos: 9 }), false);
  assert.equal(isBacked('producer', { roles: ['co-producer'], photos: 0 }), true);
  assert.equal(isBacked('dj', { roles: ['songwriter'], photos: 0 }), true);
  assert.deepEqual(backedOnly(['producer', 'photographer', 'songwriter'], { roles: ['songwriter'], photos: 1 }), ['photographer', 'songwriter']);
});
