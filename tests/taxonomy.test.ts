import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAXONOMY, SPECIALTY_BY_ID, DISCIPLINES, searchSpecialties, customRole, familyOf, familyMembers, inDiscipline, layoutOf } from '../src/data/taxonomy.ts';

test('every specialty has a home discipline, a label and a plural; ids are unique and lower case', () => {
  const ids = new Set(DISCIPLINES.map((d) => d.id));
  for (const s of TAXONOMY) {
    assert.match(s.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, s.id);
    assert.ok(s.label && s.plural, s.id);
    for (const d of s.disciplines) assert.ok(ids.has(d), s.id + ' -> ' + d);
    if (s.parent) assert.ok(SPECIALTY_BY_ID.has(s.parent), s.id + ' parent ' + s.parent);
    for (const w of s.words) assert.equal(w, w.toLowerCase());
  }
  assert.equal(SPECIALTY_BY_ID.size, TAXONOMY.length);
});

test('the aliases people actually type find the right role', () => {
  const first = (q: string) => searchSpecialties(q)[0]?.id;
  const finds = (q: string, id: string) => assert.ok(searchSpecialties(q, 6).some((s) => s.id === id), q + ' -> ' + id + ' got ' + searchSpecialties(q, 6).map((s) => s.id).join(','));
  finds('gfx', 'graphic-designer');
  assert.equal(first('mua'), 'makeup-artist');
  finds('dop', 'director-of-photography');
  finds('dp', 'director-of-photography');
  finds('vfx', 'vfx-artist');
  finds('sfx', 'sfx-makeup-artist');
  finds('prod', 'producer');
  finds('mix engineer', 'mixing-engineer');
  finds('photo', 'photographer');
  finds('videography', 'videographer');
  finds('cover art', 'album-cover-designer');
  finds('beats', 'producer');
  finds('a and r', 'a-and-r');
  finds('A&R', 'a-and-r');
  assert.deepEqual(searchSpecialties('   '), []);
});

test('a typed role never duplicates a listed one', () => {
  assert.deepEqual(customRole('Mix engineer'), { id: 'mixing-engineer' });
  assert.deepEqual(customRole('  makeup   artist '), { id: 'makeup-artist' });
  assert.deepEqual(customRole('candle maker'), { label: 'Candle Maker' });
  assert.equal(customRole('x'), null);
  const long = customRole('a'.repeat(80));
  assert.ok(long && 'label' in long && long.label.length <= 40);
  const tagged = customRole('<b>Florist</b>');
  assert.ok(tagged && 'label' in tagged && !/[<>]/.test(tagged.label));
});

test('families and disciplines', () => {
  assert.equal(familyOf('concert-photographer'), 'photographer');
  assert.equal(familyOf('guitarist'), 'instrumentalist');
  assert.ok(familyMembers('photographer').includes('concert-photographer'));
  assert.ok(inDiscipline('events').some((s) => s.id === 'concert-photographer'));
  assert.equal(layoutOf('makeup-artist'), 'beauty');
  assert.equal(layoutOf('producer'), 'audio');
  assert.equal(layoutOf(null), 'visual');
});
