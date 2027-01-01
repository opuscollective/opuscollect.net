import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { atStreets, whoIsHere } from '../src/lib/world-geo.ts';
import type { Listing } from '../src/types/directory.ts';
import { AERIALS, DOCK_ZOOM, aerialAt, arrival, finest, handStops, handover, hasTile, lookPaint, picturePaint, readLook, tileAt, type EarthIndex } from '../src/lib/world-looks.ts';
import type { MapPalette } from '../src/lib/map-vector.ts';

const ix = JSON.parse(readFileSync(new URL('../public/data/earth/index.json', import.meta.url), 'utf8')) as EarthIndex;
const C = new Proxy({}, { get: (_, k) => 'c-' + String(k) }) as MapPalette;
const PARIS = [48.8566, 2.3522] as const, LONDON = [51.5074, -0.1278] as const, LAGOS = [6.45, 3.39] as const;

test('the first look: Opus, or Standard for a device that asked for less', () => {
  assert.equal(readLook(null, false).look, 'opus'); assert.equal(readLook(null, true).look, 'standard');
  assert.equal(readLook('{"look":"satellite","labels":true}', true).look, 'satellite');
  assert.equal(readLook('{"look":"cinema"}', false).look, 'opus'); assert.equal(readLook('not json', false).look, 'opus');
});
test('tiles: the nine cities go to 13, everywhere else to 6', () => {
  for (const [lat, lng] of [PARIS, LONDON, [33.52, -86.8], [47.6, -122.33], [33.75, -84.39], [40.71, -74], [-1.29, 36.82], [35.68, 139.69], [34.05, -118.24]] as const) assert.equal(finest(ix, lat, lng), 13);
  assert.equal(finest(ix, ...LAGOS), 6);
  const [x, y] = tileAt(...PARIS, 13); assert.ok(hasTile(ix, 13, x, y)); assert.ok(!hasTile(ix, 13, x + 900, y));
});
test('pictures end a little past their own detail, or carry on in aerial photographs', () => {
  assert.equal(handover(ix, ...PARIS), null); assert.equal(aerialAt(ix, ...PARIS)?.id, 'fr');
  assert.equal(handover(ix, ...LONDON), 14.2); assert.equal(handover(ix, ...LAGOS), 7.2);
  assert.equal(handover(ix, ...PARIS, new Set(['fr'])), 14.2, 'a service that is down hands over to the streets');
});
test('every aerial source is https and named', () => { for (const a of AERIALS) { assert.match(a.tiles, /^https:/); assert.match(a.credit, /<a href="https:/); } });
test('stops always climb, at every handover', () => {
  for (const H of [null, 7.2, 11.2, 14.2]) for (const look of ['opus', 'satellite', 'cinema'] as const)
    for (const [layer, paint] of Object.entries(lookPaint(C, { look, labels: false, tilt: true }, H))) for (const v of [...Object.values(paint), picturePaint({ look, labels: false, tilt: true }, false, H, [2.6, 3.5])['raster-opacity']])
      if (Array.isArray(v) && v[0] === 'interpolate') { const z = v.slice(3).filter((_, i) => i % 2 === 0) as number[]; for (let i = 1; i < z.length; i++) assert.ok(z[i]! > z[i - 1]!, `${look} ${H} ${layer} ${z}`); }
});
test('after the handover the street map is itself again', () => assert.deepEqual(handStops([[0, 0]], 7.2, [[5, 0.2], [9, 1]]).at(-1), [9, 1]));
test('the camera arrives above the point where people leave the map, and flat when asked', () => {
  for (const look of ['opus', 'satellite', 'standard'] as const) assert.ok(arrival({ look, labels: false, tilt: true }, false).zoom < DOCK_ZOOM);
  assert.equal(arrival({ look: 'opus', labels: false, tilt: false }, false).pitch, 0);
});

test('close to the streets only a public exact point stays: a city-level studio is never stood on a corner', () => {
  const at = (id: string, kind: 'musician' | 'studio', precision: 'exact' | 'approximate') => ({ id, kind, name: id, location: { city: 'Atlanta', country: 'US', lat: 33.749, lng: -84.388, precision } }) as unknown as Listing;
  const { stays, away } = atStreets([at('p', 'musician', 'approximate'), at('odd', 'musician', 'exact'), at('s', 'studio', 'approximate'), at('open', 'studio', 'exact')]);
  assert.deepEqual(stays.flatMap((a) => a.ids), ['open']);
  assert.equal(away.length, 1); assert.deepEqual(away[0]!.ids.sort(), ['odd', 'p', 's']);
  assert.equal(whoIsHere(9, 1), '9 creatives · 1 studio'); assert.equal(whoIsHere(0, 2), '2 studios'); assert.equal(whoIsHere(1, 0), '1 creative');
});
