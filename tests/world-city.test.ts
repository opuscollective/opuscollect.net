import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { atStreets, whoIsHere } from '../src/lib/world-geo.ts';
import type { Listing } from '../src/types/directory.ts';
import { ARRIVE, DOCK_ZOOM, RISE, SHADOWS, builtLayers, cityLight, earthOpacity, tilesAround } from '../src/lib/world-city.ts';

const C = { built: '#111', tower: '#222', shade: '#000' };
test('shadows lie under the buildings, cover every height once, and grow with it', () => {
  for (const light of [true, false]) {
    const l = builtLayers(C, light); assert.equal(l.at(-1)!.id, 'omt-3d'); assert.equal(l.length, SHADOWS.length + 1);
    for (const x of l) assert.ok((x as { minzoom: number }).minzoom < RISE[0], x.id);
  }
  SHADOWS.forEach((s, i) => { if (i) { assert.equal(s.from, SHADOWS[i - 1]!.to); assert.ok(s.px > SHADOWS[i - 1]!.px); } });
  assert.equal(SHADOWS[0]!.from, 0);
});
test('over a city the light comes from the north-west, where the shadows say it does', () => {
  const p = cityLight(false).position as unknown as unknown[]; assert.deepEqual(p.at(-1), ['literal', [1.3, 315, 26]]);
});
test('the Earth is whole from space and gone at a city', () => {
  for (const l of [true, false]) { const s = (earthOpacity(l) as unknown as number[]).slice(3); assert.equal(s[1], 1); assert.equal(s.at(-1), 0); assert.ok(s.at(-2)! < ARRIVE); for (let i = 2; i < s.length; i += 2) assert.ok(s[i]! > s[i - 2]!); }
});
test('a flight asks for four street tiles at most, all real ones', () => {
  for (const [lat, lng] of [[33.52, -86.8], [51.5, -0.13], [-41.3, 179.99], [85, 0]] as const) { const t = tilesAround(lat, lng, 11); assert.ok(t.length <= 4 && new Set(t).size === t.length); for (const k of t) for (const n of k.split('/').slice(1).map(Number)) assert.ok(n >= 0 && n < 2048); }
  assert.ok(tilesAround(33.52, -86.8, 11).includes('11/530/820'));
});
test('at the streets, whoever is known by their city alone is a line, never a mark', () => {
  const l = (id: string, kind: string, precision: string) => ({ id, kind, name: id, location: { lat: 33.5, lng: -86.8, precision, city: 'Birmingham', metro: 'Birmingham', country: 'US' } }) as unknown as Listing;
  const r = atStreets([l('a', 'musician', 'approximate'), l('b', 'musician', 'exact'), l('c', 'studio', 'approximate'), l('d', 'studio', 'exact')]);
  assert.deepEqual(r.stays.flatMap((a) => a.ids), ['d']); assert.deepEqual(r.away.flatMap((a) => a.ids).sort(), ['a', 'b', 'c']);
  assert.ok(DOCK_ZOOM < RISE[0], 'people have left the map before a building stands on it');
  assert.equal(whoIsHere(1, 2), '1 creative · 2 studios');
});
test('no satellite service is asked for anything, anywhere', () => {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
  for (const f of walk(new URL('../src', import.meta.url).pathname)) if (/\.(ts|js|astro|css)$/.test(f)) assert.doesNotMatch(readFileSync(f, 'utf8'), /nationalmap|geopf|cyberjapandata|opus-earth|\/data\/earth/, f);
});
