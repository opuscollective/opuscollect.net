import test from 'node:test';
import assert from 'node:assert/strict';
import { SOUND_KINDS, artHue, isSoundKind, seeded, soundArt, soundArtUrl } from '../src/lib/sound-art.ts';

const peaks = (n: number, f: (i: number) => number) => {
  const hi = new Float32Array(n), lo = new Float32Array(n), rms = new Float32Array(n);
  for (let i = 0; i < n; i++) { hi[i] = f(i); lo[i] = f(i) * 0.9; rms[i] = f(i) * 0.5; }
  return { n, hi, lo, rms };
};

test('there are fourteen kinds, each named once', () => {
  assert.equal(SOUND_KINDS.length, 14);
  assert.equal(new Set(SOUND_KINDS.map(([k]) => k)).size, 14);
  assert.ok(isSoundKind('voice-memo'));
  assert.ok(!isSoundKind('podcast'));
});

test('the same sound always has the same picture', () => {
  for (const [kind] of SOUND_KINDS) assert.equal(soundArt(kind, 'sound-123'), soundArt(kind, 'sound-123'));
  assert.equal(seeded('a')(), seeded('a')());
  assert.notEqual(seeded('a')(), seeded('b')());
});

test('different sounds of one kind differ, and kinds differ from one another', () => {
  for (const [kind] of SOUND_KINDS) assert.notEqual(soundArt(kind, 'one'), soundArt(kind, 'two'));
  const all = SOUND_KINDS.map(([kind]) => soundArt(kind, 'same-id'));
  assert.equal(new Set(all).size, all.length);
});

test('a list of songs reads as different records: every composition turns up, none takes over, and each stays small enough to travel in the page', () => {
  const shape = (v: string) => v.slice(v.indexOf('</defs>')).replace(/[-\d.]+/g, '').replace(/hsl\([^)]*\)/g, '');
  const seen = new Map<string, number>();
  for (let i = 0; i < 200; i++) { const s = soundArt('demo', 'song-' + i); const k = shape(s); seen.set(k, (seen.get(k) ?? 0) + 1); assert.ok(soundArtUrl('demo', 'song-' + i).length < 6500, 'too long'); }
  assert.ok(seen.size >= 8, 'only ' + seen.size);
  assert.ok(Math.max(...seen.values()) < 60);
});

test('every picture is a complete square SVG with no broken numbers, no script and nothing fetched', () => {
  for (const [kind] of SOUND_KINDS) for (const seed of ['', 'a', 'sound-123', 'ünïcode ✓', 'x'.repeat(300)]) {
    for (const p of [undefined, null, peaks(0, () => 0), peaks(40, () => 0), peaks(2000, (i) => Math.abs(Math.sin(i / 37)))]) {
      const svg = soundArt(kind, seed, p);
      assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"'), kind);
      assert.ok(svg.endsWith('</svg>'), kind);
      assert.ok(!/NaN|Infinity|undefined/.test(svg), kind + ' has a broken number');
      assert.ok(!/<script|href=|url\(http|<image|<foreignObject/i.test(svg), kind);
      assert.ok(svg.length < 40000, kind + ' is ' + svg.length + ' characters');
    }
  }
});

test('kinds drawn from the recording change with it; a silent or missing measurement still draws', () => {
  const a = peaks(2000, (i) => Math.abs(Math.sin(i / 37))), b = peaks(2000, (i) => (i % 250 < 20 ? 1 : 0.05));
  for (const kind of ['voice-memo', 'drum-loop', 'sample', 'one-shot'] as const) {
    assert.notEqual(soundArt(kind, 'id', a), soundArt(kind, 'id', b), kind);
    assert.equal(soundArt(kind, 'id', peaks(100, () => 0)), soundArt(kind, 'id', null), kind);
  }
});

test('the colour stays inside its family and the address is an image', () => {
  for (const [kind] of SOUND_KINDS) {
    if (kind === 'demo') { for (let i = 0; i < 40; i++) assert.ok([206, 222, 240, 262, 22].includes(artHue(kind, 's' + i))); continue; }
    const h = artHue(kind, 'x');
    assert.ok(h >= 0 && h < 360);
    for (const seed of ['a', 'b', 'c', 'd']) { const d = Math.abs(artHue(kind, seed) - h); assert.ok(Math.min(d, 360 - d) <= 28); }
  }
  assert.ok(soundArtUrl('demo', 'x').startsWith('data:image/svg+xml,%3Csvg'));
});
