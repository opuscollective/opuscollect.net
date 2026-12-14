import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presenceLine } from '../src/lib/presence.ts';

test('presence line says how and with how many', () => {
  assert.equal(presenceLine({ remote: true, studio: '', city: 'Birmingham', people: 3 }), 'Remote Session · 3 creatives');
  assert.equal(presenceLine({ remote: true, studio: '', city: '', people: 1 }), 'Remote Session · 1 creative');
  assert.equal(presenceLine({ remote: false, studio: 'Studio 7', city: 'Birmingham', people: 2 }), 'In person · Studio 7 · 2 creatives');
  assert.equal(presenceLine({ remote: false, studio: '', city: 'Birmingham', people: 2 }), 'In person · Birmingham · 2 creatives');
});
