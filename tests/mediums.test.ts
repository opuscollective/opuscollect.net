import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MEDIUMS, MEDIUM_KEYS, SHOTS_MAX, isMedium, markOf, readMedia, workKind } from '../src/lib/mediums.ts';
import { CREDIT_ROLES, CREDIT_ROLE_KEYS, MUSIC_ROLE_KEYS } from '../src/data/music.ts';

test('a work goes by its medium, a release by its kind', () => {
  assert.equal(workKind({ kind: 'single', medium: 'photography' }), 'Photography');
  assert.equal(workKind({ kind: 'album', medium: '' }), 'Album');
  assert.equal(workKind({ kind: 'album', medium: 'constructor' }), 'Album');
  assert.equal(workKind({ kind: 'nope' }), 'Work');
  assert.equal(markOf('film'), 'video'); assert.equal(markOf(null), 'music');
  assert.ok(!isMedium('toString') && !isMedium(3));
});
test('every medium offers roles that exist', () => {
  for (const k of MEDIUM_KEYS) { assert.ok(MEDIUMS[k].roles.length); for (const r of MEDIUMS[k].roles) assert.ok(r in CREDIT_ROLES, k + ' ' + r); }
});
test('a song is still asked about in music roles only, and nothing was dropped', () => {
  assert.ok(MUSIC_ROLE_KEYS.includes('producer') && MUSIC_ROLE_KEYS.includes('primary-artist'));
  assert.ok(!MUSIC_ROLE_KEYS.includes('creative-director'));
  assert.ok(MUSIC_ROLE_KEYS.every((k) => CREDIT_ROLE_KEYS.includes(k)));
});
test('stored media: only this work’s own pictures, only an https link', () => {
  const m = readMedia(JSON.stringify({ url: 'javascript:alert(1)', shots: [{ k: 'r/w1/shot-a.jpg', w: 10, h: '20' }, { k: 'r/w2/shot-b.jpg', w: 1, h: 1 }, { k: 'r/w1/cover-a.jpg' }, null, 'x', { k: 'r/w1/shot-c.jpg', w: -4, h: 1e9 }] }), 'w1');
  assert.equal(m.url, '');
  assert.deepEqual(m.shots, [{ k: 'r/w1/shot-a.jpg', w: 10, h: 20 }, { k: 'r/w1/shot-c.jpg', w: 0, h: 0 }]);
  for (const bad of [null, '', 'nope', '[]', '3', '{"shots":7}']) assert.deepEqual(readMedia(bad, 'w1'), { url: '', shots: [] });
  assert.equal(readMedia(JSON.stringify({ shots: Array.from({ length: 40 }, (_, i) => ({ k: 'r/w1/shot-' + i + '.jpg', w: 1, h: 1 })) }), 'w1').shots.length, SHOTS_MAX);
});
