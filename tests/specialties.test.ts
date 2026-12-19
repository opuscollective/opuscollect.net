import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPECIALTY_KEYS, SPECIALTIES, SPECIALTY_GROUPS, SPECIALTY_WORDS, isMusicSpecialty, toSpecialty } from '../src/data/specialties.ts';
import { isBacked, proofAsk } from '../src/lib/specialty-proof.ts';

test('every specialty is in exactly one group, music first and Other last', () => {
  const seen = SPECIALTY_GROUPS.flatMap((g) => g.items);
  assert.deepEqual([...seen].sort(), [...SPECIALTY_KEYS].sort());
  assert.equal(new Set(seen).size, seen.length);
  assert.equal(SPECIALTY_GROUPS[0]!.key, 'music');
  assert.deepEqual(SPECIALTY_GROUPS.at(-1)!.items, ['creative']);
});

test('the keys stored before the taxonomy still exist', () => {
  for (const k of ['recording-artist', 'vocalist', 'songwriter', 'producer', 'audio-engineer', 'mixing-engineer', 'mastering-engineer', 'dj', 'instrumentalist', 'composer', 'arranger', 'photographer', 'videographer', 'creative',
    'visual-artist', 'graphic-designer', 'motion-designer', 'designer', 'fashion-designer', 'stylist', 'makeup-artist', 'hairstylist', 'model', 'video-editor', 'dancer', 'actor', 'writer', 'content-creator']) assert.equal(toSpecialty(k), k);
  assert.equal(toSpecialty('multi-disciplinary'), 'recording-artist');
  assert.equal(toSpecialty('not-a-role'), '');
});

test('every specialty has a label, a plural and a way to be backed', () => {
  for (const k of SPECIALTY_KEYS) {
    assert.ok(SPECIALTIES[k].label && SPECIALTIES[k].plural, k);
    assert.ok(proofAsk(k).need, k);
  }
  assert.equal(isBacked('makeup-artist', { roles: [], photos: 0 }), false);
  assert.equal(isBacked('makeup-artist', { roles: [], photos: 3 }), true);
  assert.equal(isBacked('graphic-designer', { roles: ['artwork'], photos: 0 }), true);
});

test('search words are lower case, and only music roles count as music', () => {
  for (const ws of Object.values(SPECIALTY_WORDS)) for (const w of ws!) assert.equal(w, w.toLowerCase());
  assert.ok(SPECIALTY_WORDS['graphic-designer']!.includes('gfx'));
  assert.equal(isMusicSpecialty('producer'), true);
  assert.equal(isMusicSpecialty('fashion-designer'), false);
  assert.equal(isMusicSpecialty('mixing-engineer'), true);
  assert.equal(isMusicSpecialty('guitarist'), true);
});

test('roles beyond the first 28 have a way to be backed', () => {
  assert.equal(isBacked('guitarist', { roles: ['instrumentalist'], photos: 0 }), true);
  assert.equal(isBacked('concert-photographer', { roles: [], photos: 2 }), true);
  assert.equal(isBacked('tattoo-artist', { roles: [], photos: 0, links: 1 }), true);
  assert.equal(isBacked('tattoo-artist', { roles: [], photos: 0 }), false);
});
