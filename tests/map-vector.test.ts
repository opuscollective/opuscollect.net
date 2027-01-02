import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { vectorLayers, type MapPalette } from '../src/lib/map-vector.ts';

const C = new Proxy({}, { get: (_, k) => 'c-' + String(k) }) as MapPalette;
const layers = vectorLayers(C), id = (n: string) => layers.findIndex((l) => l.id === n);

test('layers: each once, all from the street map or the borders', () => {
  assert.equal(new Set(layers.map((l) => l.id)).size, layers.length);
  for (const l of layers) assert.ok(['omt', 'countries'].includes((l as { source: string }).source), l.id);
});
test('ground, then roads, then names', () => {
  const firstName = layers.findIndex((l) => l.type === 'symbol'), lastLine = layers.map((l) => l.type).lastIndexOf('line');
  assert.ok(id('omt-water') < id('omt-road-major') && lastLine < firstName);
  assert.ok(layers.slice(firstName).every((l) => l.type === 'symbol'));
});
test('a bigger road appears before a smaller one', () => {
  const from = ['omt-road-major', 'omt-road-main', 'omt-road-mid', 'omt-road-local', 'omt-road-minor'].map((n) => layers[id(n)]!.minzoom ?? 0);
  assert.deepEqual(from, [...from].sort((a, b) => a - b));
});
test('every colour the map uses is in all three themes', () => {
  const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
  for (const t of ['bg', 'land', 'water', 'river', 'wood', 'grass', 'sand', 'park', 'urban', 'building', 'road', 'road-mid', 'road-major', 'rail', 'border', 'label', 'label-strong', 'label-water'])
    assert.equal((css.match(new RegExp(`--map-${t}:`, 'g')) ?? []).length, 3, t);
});
