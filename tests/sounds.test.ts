import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOUND_KINDS, isKind, kindOf, kindLabel, normKey, sameKey, parseSoundQuery, removeWords, pickMood, pickInstrument, isSongKind } from '../src/lib/sounds.ts';

const ctx = {
  cities: ['London', 'Birmingham', 'Los Angeles'],
  genres: ['Jazz', 'Hip-Hop', 'R&B', 'Pop'],
  specialties: [
    { key: 'vocalist', label: 'Vocalist', words: ['vocalist', 'singer'] },
    { key: 'mixing_engineer', label: 'Mixing Engineer', words: ['mixing engineer'] },
    { key: 'producer', label: 'Producer', words: ['producer'] },
  ],
};

test('eleven types in two groups; unknown or empty reads as an unfinished song', () => {
  assert.equal(SOUND_KINDS.length, 11);
  assert.equal(SOUND_KINDS.filter((k) => k.group === 'songs').length, 3);
  assert.ok(isKind('oneshot')); assert.ok(!isKind('loop'));
  assert.equal(kindOf({ kind: '' }), 'demo'); assert.equal(kindOf(undefined), 'demo'); assert.equal(kindOf('weird'), 'demo');
  assert.equal(kindLabel('melody'), 'Melodic loop');
  assert.ok(isSongKind('verse')); assert.ok(!isSongKind('sample'));
  assert.equal(pickMood('Dark'), 'dark'); assert.equal(pickMood('nope'), ''); assert.equal(pickInstrument(' Keys '), 'keys');
});

test('musical keys normalise and match across spellings', () => {
  assert.equal(normKey('d min'), 'D minor'); assert.equal(normKey('Dm'), 'D minor'); assert.equal(normKey('D minor'), 'D minor');
  assert.equal(normKey('F# maj'), 'F# major'); assert.equal(normKey('bb'), 'Bb major'); assert.equal(normKey('Bbm'), 'Bb minor');
  assert.equal(normKey('D'), 'D major'); assert.equal(normKey('not a key'), ''); assert.equal(normKey(''), '');
  assert.ok(sameKey('Bb major', 'A# major')); assert.ok(!sameKey('Bb major', 'A# minor')); assert.ok(sameKey('Dm', 'D minor'));
});

test('120 BPM guitar loops', () => {
  const p = parseSoundQuery('120 BPM guitar loops', ctx);
  assert.deepEqual(p.facts.bpm, { min: 118, max: 122 }); assert.equal(p.facts.instrument, 'guitar'); assert.deepEqual(p.facts.kinds, ['melody']);
  assert.equal(p.scope, 'demos'); assert.equal(p.rest, '');
});
test('open verses in D minor', () => {
  const p = parseSoundQuery('open verses in D minor', ctx);
  assert.deepEqual(p.facts.kinds, ['verse']); assert.equal(p.facts.key?.label, 'D minor'); assert.equal(p.scope, 'demos'); assert.equal(p.rest, '');
});
test('jazz samples', () => {
  const p = parseSoundQuery('jazz samples', ctx);
  assert.equal(p.facts.genre, 'Jazz'); assert.deepEqual(p.facts.kinds, ['sample']); assert.equal(p.scope, 'demos');
});
test('mixing engineers under $100', () => {
  const p = parseSoundQuery('mixing engineers under $100', ctx);
  assert.equal(p.facts.specialty, 'mixing_engineer'); assert.equal(p.facts.priceMax, 100); assert.equal(p.scope, 'services'); assert.equal(p.rest, '');
});
test('vocalists in London', () => {
  const p = parseSoundQuery('vocalists in London', ctx);
  assert.equal(p.facts.specialty, 'vocalist'); assert.equal(p.facts.city, 'London'); assert.equal(p.scope, 'people'); assert.equal(p.rest, '');
});
test('90-100 bpm drum loops', () => {
  const p = parseSoundQuery('90-100 bpm drum loops', ctx);
  assert.deepEqual(p.facts.bpm, { min: 90, max: 100 }); assert.deepEqual(p.facts.kinds, ['drums']);
});
test('F# major keys is a key and nothing else', () => {
  const p = parseSoundQuery('F# major keys', ctx);
  assert.equal(p.facts.key?.label, 'F# major'); assert.equal(p.facts.instrument, undefined); assert.equal(p.rest, '');
});
test('a plain name is only words', () => {
  const p = parseSoundQuery('Dre Halston', ctx);
  assert.deepEqual(p.facts, {}); assert.equal(p.rest, 'Dre Halston'); assert.equal(p.scope, null); assert.equal(p.chips.length, 0);
});
test('no gender is read: "female" stays as a word', () => {
  const p = parseSoundQuery('female vocalists in London', ctx);
  assert.equal(p.facts.specialty, 'vocalist'); assert.equal(p.facts.city, 'London'); assert.equal(p.rest, 'female'); assert.equal(p.scope, 'people');
  assert.ok(!JSON.stringify(p.facts).includes('female'));
});
test('a bare number is a tempo only beside a sound word; plain loops are melodic and drums', () => {
  assert.equal(parseSoundQuery('120', ctx).facts.bpm, undefined); assert.equal(parseSoundQuery('120', ctx).rest, '120');
  assert.deepEqual(parseSoundQuery('dark 90 pop', ctx).facts.bpm, { min: 88, max: 92 });
  assert.deepEqual(parseSoundQuery('loops', ctx).facts.kinds, ['melody', 'drums']);
});
test('chips carry their words and can be taken out', () => {
  const q = 'dark guitar loops in D minor';
  const p = parseSoundQuery(q, ctx);
  assert.equal(p.facts.mood, 'dark');
  const key = p.chips.find((c) => c.label === 'D minor')!;
  assert.equal(removeWords(q, key.words), 'dark guitar loops');
  assert.equal(parseSoundQuery(removeWords(q, key.words), ctx).facts.key, undefined);
});
