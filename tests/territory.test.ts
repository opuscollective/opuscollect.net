import { test } from 'node:test';
import assert from 'node:assert/strict';
import { score, pctText, tilesAround, popTile, peopleWithin, areaNear, nextText, MILESTONES } from '../src/lib/territory.ts';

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
