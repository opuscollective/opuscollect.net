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

test('the keys stored before 2026-12-19 still exist', () => {
  for (const k of ['recording-artist', 'vocalist', 'songwriter', 'producer', 'audio-engineer', 'mixing-engineer', 'mastering-engineer', 'dj', 'instrumentalist', 'composer', 'arranger', 'photographer', 'videographer', 'creative']) assert.equal(toSpecialty(k), k);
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
});
