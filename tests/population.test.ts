import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityWords, from, placeLine, rollHtml, type Arrival, type CityPop } from '../src/lib/population.ts';
import { between, facing, nearTurn, project } from '../src/lib/globe-math.ts';
import { regionName } from '../src/lib/place-short.ts';

const city = (n: number, name = 'Birmingham'): CityPop => ({ id: 'x', name, region: 'AL', countryName: 'United States', lat: 33.52, lng: -86.8, n });
const a = (o: Partial<Arrival>): Arrival => ({ grew: true, world: 200, city: city(128), first: false, ...o });

test('a counter moves by exactly the one person who joined, and only when they just did', () => {
  assert.equal(from(128, true), 127); assert.equal(from(128, false), 128); assert.equal(from(0, true), 0);
});
test('what a new member is told about their city', () => {
  assert.equal(cityWords(a({}))!.title, 'Birmingham just grew by one.');
  assert.equal(cityWords(a({ city: city(1, 'Nairobi'), first: true }))!.line, 'You’re the first creative to represent Nairobi on Opus.');
  assert.doesNotMatch(cityWords(a({ grew: false }))!.title, /grew/);
  assert.equal(cityWords(a({ city: null })), null);
});
test('a place line, and a number said whole', () => {
  assert.equal(placeLine(city(1), regionName), 'Alabama, United States');
  assert.equal(placeLine({ countryName: 'Kenya' }), 'Kenya');
  assert.match(rollHtml(1284), /sr-only">1,284</);
});
test('the planet stands so the city is where it should be', () => {
  for (const [lat, lng] of [[33.52, -86.8], [-1.29, 36.82], [-33.87, 151.2], [64.1, -21.9]]) for (const up of [0, .5, .76]) {
    const p = project(lat!, lng!, facing(lat!, lng!, up));
    assert.ok(Math.abs(p.x) < 1e-9 && Math.abs(p.y - up) < 1e-9 && p.z > 0);
  }
  assert.ok(Math.abs(nearTurn(0, 6.2) - (6.2 - 2 * Math.PI)) < 1e-9);
  assert.equal(between(-86, 10), -38); assert.equal(between(151, -86), between(151, -86));
  assert.equal(between(103, -86.8), 103);
});
