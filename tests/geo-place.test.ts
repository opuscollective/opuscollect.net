import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { PLACE_BY_ID, geoId, parseGeoId } from '../src/data/places.ts';
import { parseRows, resolvePoint, resolveRow, rowForId, searchRows, shardKey, type GeoRow } from '../src/lib/geo-place.ts';

const row = (name: string, country: string, region: string, lat: number, lng: number, pop: number): GeoRow => ({ name, country, region, lat, lng, pop });
const HUBS = [row('Boise', 'US', 'ID', 43.61, -116.2, 145), row('Atlanta', 'US', 'GA', 33.75, -84.39, 460)];

test('a city outside the list has an id that reads back into the same place', () => {
  const id = geoId({ name: "Coeur d'Alene", country: 'US', region: 'ID', lat: 47.6777, lng: -116.7805 });
  assert.match(id, /^[A-Za-z0-9_.-]+$/);
  const p = parseGeoId(id)!;
  assert.deepEqual([p.name, p.region, p.country, p.countryName, p.lat, p.lng, p.kind, p.metroId], ["Coeur d'Alene", 'ID', 'US', 'United States', 47.68, -116.78, 'metro', id]);
  assert.equal(PLACE_BY_ID.get(id)?.name, "Coeur d'Alene");
  assert.equal(PLACE_BY_ID.get('us-al-birmingham')?.name, 'Birmingham');
});

test('names with accents and no region survive; junk ids do not', () => {
  const id = geoId({ name: 'Saint-Étienne', country: 'FR', lat: 45.43, lng: 4.39 });
  assert.equal(parseGeoId(id)?.name, 'Saint-Étienne');
  for (const bad of ['g.US.ID.Boise.9999.0', 'g.us.ID.Boise.1.1', 'g.US.ID.<b>.1.1', 'nope', 'g.US.ID.Boise.1']) assert.equal(parseGeoId(bad), null, bad);
  assert.equal(PLACE_BY_ID.has('g.US.ID.x.99999.1'), false);
});

test('a town near an Opus city is that city; a suburb of a big city folds into it; a far town is itself', () => {
  const smyrna = resolveRow(row('Smyrna', 'US', 'GA', 33.88, -84.51, 56), HUBS);
  assert.equal(smyrna.label, 'Atlanta, GA'); assert.match(smyrna.sub, /Smyrna is in the Atlanta area/);
  const meridian = resolveRow(row('Meridian', 'US', 'ID', 43.61, -116.39, 90), HUBS);
  assert.equal(meridian.label, 'Boise, ID'); assert.equal(parseGeoId(meridian.id)?.name, 'Boise');
  const boise = resolveRow(HUBS[0]!, HUBS);
  assert.equal(boise.label, 'Boise, ID'); assert.equal(boise.sub, 'United States');
  const far = resolveRow(row('Salmon', 'US', 'ID', 45.18, -113.9, 3), HUBS);
  assert.equal(far.label, 'Salmon, ID');
});

test('a point resolves to its city', () => {
  assert.equal(resolvePoint({ lat: 33.95, lng: -84.55 }, HUBS)?.label, 'Atlanta, GA');
  assert.equal(resolvePoint({ lat: 43.6, lng: -116.3 }, HUBS)?.label, 'Boise, ID');
});

test('search is by the start of the name, with state or country allowed after it', () => {
  const rows = [row('Marietta', 'US', 'GA', 33.95, -84.55, 60), row('Marietta', 'US', 'OH', 39.42, -81.45, 14), row('Mariestad', 'SE', '', 58.71, 13.82, 15)];
  assert.equal(searchRows(rows, 'mari').length, 3);
  assert.deepEqual(searchRows(rows, 'marietta oh').map((r) => r.region), ['OH']);
  assert.equal(searchRows(rows, 'm').length, 0);
  assert.equal(shardKey('São Paulo'), 'sa'); assert.equal(shardKey("L'Aquila"), 'la');
});

test('the bundled list holds real towns and the server check finds them', { skip: !existsSync(new URL('../public/data/geo/sm.txt', import.meta.url)) }, () => {
  const rows = parseRows(readFileSync(new URL('../public/data/geo/sm.txt', import.meta.url), 'utf8'));
  const smyrna = rows.find((r) => r.name === 'Smyrna' && r.region === 'GA')!;
  assert.ok(smyrna);
  assert.equal(rowForId(rows, geoId({ ...smyrna, region: 'GA' }))?.name, 'Smyrna');
  assert.equal(rowForId(rows, 'g.US.GA.Smyrna.0.0'), null);
});
