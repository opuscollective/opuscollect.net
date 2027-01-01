import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanDefault, cleanSpot, opensOn, recentlyJoined, restOfWorld, roleShelves, shortPlace, sharedNames, worldLine, worldwide, WORLDWIDE } from '../src/lib/world-scope.ts';
import { aggregate } from '../src/lib/world-geo.ts';
import type { Listing } from '../src/types/directory.ts';

const bham = { name: 'Birmingham', lat: 33.52, lng: -86.8 };
let k = 0;
const who = (o: Record<string, unknown> = {}, at: Record<string, unknown> = { city: 'Birmingham', region: 'Alabama', country: 'US', countryName: 'United States', lat: 33.52, lng: -86.8, precision: 'approximate' }) =>
  ({ id: 'p' + ++k, kind: 'musician', name: 'N' + k, slug: 'n' + k, genres: [], primarySpecialty: 'producer', specialties: ['producer'], verification: 'none', joined: 1_000 + k, onMap: true, location: at, ...o }) as unknown as Listing;
const away = (c: string, country: string, lat: number, lng: number, o = {}) => who(o, { city: c, country, countryName: country, lat, lng, precision: 'approximate' });

test('World opens worldwide unless the member chose otherwise', () => {
  assert.equal(opensOn(WORLDWIDE, bham, bham), null);
  assert.equal(opensOn({ mode: 'home' }, bham, null)?.name, 'Birmingham');
  // A city on the profile, or one visited before, is never forced on anyone; a missing one means Worldwide.
  assert.equal(opensOn({ mode: 'home' }, null, bham), null);
  assert.equal(opensOn({ mode: 'last' }, bham, null), null);
  assert.equal(opensOn({ mode: 'city', city: { name: 'Lagos', lat: 6.5, lng: 3.4 } }, bham, null)?.name, 'Lagos');
});
test('a stored default is cleaned, and anything odd is Worldwide', () => {
  for (const bad of [null, 'home', { mode: 'x' }, { mode: 'city' }, { mode: 'city', city: { name: '', lat: 1, lng: 1 } }, { mode: 'city', city: { name: 'X', lat: 100, lng: 1 } }]) assert.deepEqual(cleanDefault(bad), WORLDWIDE);
  assert.equal(cleanSpot({ name: '<b>Rome</b>', lat: 41.9, lng: 12.5 })?.name.includes('<'), false);
});
test('places read the same way everywhere, and a city two countries share says which', () => {
  assert.equal(shortPlace(who().location as never), 'Birmingham, US');
  const uk = away('Birmingham', 'GB', 52.48, -1.9);
  assert.equal(shortPlace(uk.location as never), 'Birmingham, UK');
  assert.equal(shortPlace({ city: '', country: '', lat: 0, lng: 0, precision: 'hidden' } as never), '');
  assert.ok(sharedNames([who(), uk]) instanceof Set);
});
test('newest people first, whether or not they say where they are', () => {
  const a = who({ joined: 5 }), b = who({ joined: 9 }, { city: '', country: '', lat: 0, lng: 0, precision: 'hidden' }), c = who({ joined: undefined });
  assert.deepEqual(recentlyJoined([a, b, c]).map((l) => l.id).slice(0, 2), [b.id, a.id]);
});
test('a small world is one row, and nobody is listed twice', () => {
  const few = [who(), who(), who()], s = worldwide(few);
  assert.equal(s[0]!.key, 'recent');
  const ids = s.flatMap((x) => x.items.map((l) => l.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(worldwide([]).length, 0);
  assert.ok(Array.isArray(roleShelves(few)));
});
test('Rest of World is everybody else', () => {
  const here = who(), there = away('Lagos', 'NG', 6.5, 3.4);
  assert.deepEqual(restOfWorld([here, there], new Set([here.id])).map((l) => l.id), [there.id]);
});
test('the population line counts only what is real', () => {
  assert.equal(worldLine({ world: 0, cities: [] }), '');
  const c = (id: string, countryName: string) => ({ id, name: id, countryName, lat: 0, lng: 0, n: 1 });
  const l = worldLine({ world: 3, cities: [c('a', 'X'), c('b', 'Y')] });
  assert.match(l, /3 creatives/); assert.match(l, /2 cities/); assert.match(l, /2 countries/);
});
test('people are never given a spot of their own: one city, one marker, however close', () => {
  const hoover = who({ metro: bham }, { city: 'Hoover', region: 'Alabama', country: 'US', lat: 33.4, lng: -86.81, precision: 'approximate' }), b = who({ metro: bham });
  const studio = { ...who({ metro: bham }, { city: 'Hoover', region: 'Alabama', country: 'US', lat: 33.4, lng: -86.81, precision: 'approximate' }), kind: 'studio' } as unknown as Listing;
  const hidden = who({ onMap: false }, { city: '', country: '', lat: 0, lng: 0, precision: 'hidden' });
  const close = aggregate([hoover, b, studio, hidden], 'place');
  const people = close.filter((a) => a.people);
  assert.equal(people.length, 1); assert.equal(people[0]!.count, 2); assert.equal(people[0]!.lat, bham.lat);
  assert.equal(close.find((a) => !a.people)!.lat, 33.4);
  assert.ok(!close.some((a) => a.ids.includes(hidden.id)));
  assert.equal(aggregate([hoover, b], 'country')[0]!.cities.length, 1);
});
