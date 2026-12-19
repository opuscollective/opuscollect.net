import { test } from 'node:test';
import assert from 'node:assert/strict';
import { score, pctText, tilesAround, popTile, peopleWithin, areaNear, nextText, MILESTONES, cityPeople } from '../src/lib/territory.ts';
import { peopleOf } from '../scripts/gen-geo.mjs';

test('pctText keeps two meaningful digits and never an exponent', () => {
  assert.equal(pctText(0), '0%');
  assert.equal(pctText(6 / 1_294_559), '0.00046%');
  assert.equal(pctText(0.00012), '0.012%');
  assert.equal(pctText(0.015), '1.5%');
  assert.equal(pctText(0.2), '20%');
  assert.equal(pctText(1), '100%');
  assert.equal(pctText(1 / 8_000_000_000), '0.000000013%');
});

test('score is one division, with the next milestone counted in people', () => {
  const s = score(6, 1_294_559)!;
  assert.equal(s.pct, '0.00046%');
  assert.equal(s.oneIn, 215_760);
  assert.equal(s.level, 2); // past 1 in 1,000,000 (2 people) and 1 in 250,000 (6 people)
  assert.deepEqual([s.next!.oneIn, s.next!.need], [100_000, 7]); // 13 people needed
  assert.ok(s.next!.progress >= 0 && s.next!.progress < 1);
  assert.equal(nextText(s, 'Birmingham'), '7 more people to reach 1 in 100,000');
});

test('an empty city scores zero and a full one stops at the top', () => {
  const z = score(0, 500_000)!;
  assert.deepEqual([z.pct, z.level, z.oneIn, z.next!.need], ['0%', 0, 0, 1]);
  const top = score(900, 1000)!;
  assert.equal(top.level, MILESTONES.length);
  assert.equal(top.next, null);
  assert.equal(score(5, 0), null);
  assert.equal(score(2000, 1000)!.pct, '100%');
});

test('population is read from the squares the circle touches', () => {
  assert.equal(popTile(33.52, -86.8), 'p12_9');
  assert.deepEqual(tilesAround(33.52, -86.8), ['p12_9']);
  assert.equal(tilesAround(39.9, -80.2).length >= 2, true);
  assert.equal(tilesAround(0.1, 179.9).length, 4);
  const rows = [{ lat: 33.52, lng: -86.8, pop: 200_000 }, { lat: 33.4, lng: -86.81, pop: 90_000 }, { lat: 35.9, lng: -86.8, pop: 700_000 }];
  assert.equal(peopleWithin(rows, 33.5186, -86.8104), 290_000);
  assert.equal(areaNear([{ lat: 33.52, lng: -86.8, pop: 1_294_559 }], 33.5186, -86.8104), 1_294_559);
  assert.equal(areaNear([{ lat: 33.52, lng: -86.8, pop: 1 }], 34.5, -86.8), null);
});

test('a city card shows the city itself, never the towns around it added up', () => {
  // New York with its boroughs listed as towns of their own, and a neighbour.
  const ny = [{ lat: 40.71, lng: -74.01, pop: 8_584_629 }, { lat: 40.65, lng: -73.95, pop: 2_300_664 }, { lat: 40.78, lng: -73.97, pop: 1_487_536 }, { lat: 40.73, lng: -74.17, pop: 311_549 }];
  assert.equal(cityPeople(ny, 40.7128, -74.006), 8_584_629);
  // Tuscaloosa no longer borrows Birmingham's people, 80 km away.
  const al = [{ lat: 33.52, lng: -86.8, pop: 196_357 }, { lat: 33.21, lng: -87.57, pop: 111_338 }, { lat: 33.4, lng: -86.81, pop: 92_000 }];
  assert.equal(cityPeople(al, 33.2098, -87.5692), 111_338);
  assert.equal(cityPeople(al, 33.5186, -86.8104), 196_357);
  // A town picked from the list is itself, even beside a bigger one; a curated city is the big one near its centre.
  const two = [{ lat: 10, lng: 10, pop: 5_000 }, { lat: 10.05, lng: 10.03, pop: 40_000 }];
  assert.equal(cityPeople(two, 10, 10, true), 5_000);
  assert.equal(cityPeople(two, 10, 10), 40_000);
  assert.equal(cityPeople(two, 12, 10), null);
});

test('a newer figure is taken unless it jumps; a checked figure always wins', () => {
  const checked = new Map([[1, 4_803_262]]), newer = new Map([[1, 9_418_183], [2, 196_357], [3, 1_867_579], [4, 500]]);
  assert.equal(peopleOf({ cityId: 1, population: 2_026_469 }, checked, newer), 4_803_262);
  assert.equal(peopleOf({ cityId: 2, population: 212_461 }, checked, newer), 196_357);
  assert.equal(peopleOf({ cityId: 3, population: 63_426 }, checked, newer), 63_426);
  assert.equal(peopleOf({ cityId: 4, population: 0 }, checked, newer), 500);
  assert.equal(peopleOf({ cityId: 5, population: 1_234 }, checked, newer), 1_234);
});
