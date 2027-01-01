import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { atStreets, whoIsHere } from '../src/lib/world-geo.ts';
import type { Listing } from '../src/types/directory.ts';
import { AERIALS, DOCK_ZOOM, aerialAt, arrivalZoom, earthOpacity, finest, handStops, handover, hasTile, mapPaint, pictureOpacity, tileAt, type EarthIndex } from '../src/lib/world-looks.ts';
import type { MapPalette } from '../src/lib/map-vector.ts';

const ix = JSON.parse(readFileSync(new URL('../public/data/earth/index.json', import.meta.url), 'utf8')) as EarthIndex;
const C = new Proxy({}, { get: (_, k) => 'c-' + String(k) }) as MapPalette;
const PARIS = [48.8566, 2.3522] as const, LONDON = [51.5074, -0.1278] as const, LAGOS = [6.45, 3.39] as const;

test('tiles: the nine cities go to 13, everywhere else to 6', () => {
  for (const [lat, lng] of [PARIS, LONDON, [33.52, -86.8], [47.6, -122.33], [33.75, -84.39], [40.71, -74], [-1.29, 36.82], [35.68, 139.69], [34.05, -118.24]] as const) assert.equal(finest(ix, lat, lng), 13);
  assert.equal(finest(ix, ...LAGOS), 6);
  const [x, y] = tileAt(...PARIS, 13); assert.ok(hasTile(ix, 13, x, y)); assert.ok(!hasTile(ix, 13, x + 900, y));
});
test('pictures end a little past their own detail, or carry on in aerial photographs', () => {
  assert.equal(handover(ix, ...PARIS), null); assert.deepEqual([aerialAt(ix, ...PARIS)?.aerial.id, aerialAt(ix, ...PARIS)?.from], ['fr', 13]);
  assert.equal(handover(ix, ...LONDON), 14.2); assert.equal(handover(ix, ...LAGOS), 7.2);
  assert.equal(handover(ix, ...PARIS, { down: new Set(['fr']) }), 14.2, 'a service that is down hands over to the streets');
});
test('a country that publishes photographs has them in every city, and its neighbours do not', () => {
  const NASHVILLE = [36.16, -86.78] as const, TORONTO = [43.65, -79.38] as const, US = 'United States of America';
  assert.deepEqual([aerialAt(ix, ...NASHVILLE, { land: () => US })?.aerial.id, aerialAt(ix, ...NASHVILLE, { land: () => US })!.from <= 9], ['us', true]);
  assert.equal(aerialAt(ix, ...TORONTO, { land: () => 'Canada' }), undefined);
  assert.equal(aerialAt(ix, ...NASHVILLE), undefined, 'not knowing the country is not a yes');
  assert.equal(aerialAt(ix, 41.9, -87.2, { land: () => null, was: 'us' })?.aerial.id, 'us', 'over water the one in use stays');
  assert.equal(aerialAt(ix, 41.9, -87.2, { land: () => null }), undefined);
});
test('every aerial source is https and named', () => { for (const a of AERIALS) { assert.match(a.tiles, /^https:/); assert.match(a.credit, /<a href="https:/); } });
test('stops always climb, at every handover', () => {
  for (const H of [null, 7.2, 11.2, 14.2]) for (const on of [true, false])
    for (const [layer, paint] of Object.entries(mapPaint(C, on, H))) for (const v of [...Object.values(paint), pictureOpacity(on, H, [2.6, 3.5]), earthOpacity(on)])
      if (Array.isArray(v) && v[0] === 'interpolate') { const z = v.slice(3).filter((_, i) => i % 2 === 0) as number[]; for (let i = 1; i < z.length; i++) assert.ok(z[i]! > z[i - 1]!, `${on} ${H} ${layer} ${z}`); }
});
test('Satellite is the pictures as they are: no roads over them, and off shows none', () => {
  const p = mapPaint(C, true, null); for (const k of Object.keys(p).filter((x) => x.startsWith('omt-road-') && x !== 'omt-road-name')) assert.equal(p[k]!['line-opacity'], 0, k);
  assert.equal(p['omt-road-name']!['text-opacity'], 0); assert.equal(pictureOpacity(false, null, [2.6, 3.5]), 0);
});
test('after the handover the street map is itself again', () => assert.deepEqual(handStops([[0, 0]], 7.2, [[5, 0.2], [9, 1]]).at(-1), [9, 1]));
test('a flight ends above the distance where people leave the map', () => { for (const on of [true, false]) assert.ok(arrivalZoom(on) < DOCK_ZOOM); });

test('close to the streets only a public exact point stays: a city-level studio is never stood on a corner', () => {
  const at = (id: string, kind: 'musician' | 'studio', precision: 'exact' | 'approximate') => ({ id, kind, name: id, location: { city: 'Atlanta', country: 'US', lat: 33.749, lng: -84.388, precision } }) as unknown as Listing;
  const { stays, away } = atStreets([at('p', 'musician', 'approximate'), at('odd', 'musician', 'exact'), at('s', 'studio', 'approximate'), at('open', 'studio', 'exact')]);
  assert.deepEqual(stays.flatMap((a) => a.ids), ['open']);
  assert.equal(away.length, 1); assert.deepEqual(away[0]!.ids.sort(), ['odd', 'p', 's']);
  assert.equal(whoIsHere(9, 1), '9 creatives · 1 studio'); assert.equal(whoIsHere(0, 2), '2 studios'); assert.equal(whoIsHere(1, 0), '1 creative');
});
