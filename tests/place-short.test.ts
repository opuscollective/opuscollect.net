import test from 'node:test';
import assert from 'node:assert/strict';
import { flagOf, shortWhere } from '../src/lib/place-short.ts';
import { PLACES } from '../src/data/places.ts';

test('a US city reads city, state spelled out, no country', () => {
  const b = PLACES.find((p) => p.name === 'Birmingham' && p.country.toUpperCase() === 'US')!;
  assert.equal(shortWhere(b.id, 'city').label, 'Birmingham, Alabama');
  assert.equal(shortWhere(b.id, 'region').label, 'Alabama');
  assert.equal(shortWhere(b.id, 'hidden').label, '');
});
test('flags come from the two-letter country code', () => {
  assert.equal(flagOf('US'), '🇺🇸');
  assert.equal(flagOf('se'), '🇸🇪');
  assert.equal(flagOf('USA'), '');
});
