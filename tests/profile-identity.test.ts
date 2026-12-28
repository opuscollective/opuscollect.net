import test from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, audienceOf, birthFor, birthdayLabel, cleanBirth, cleanFacts, cleanOrder, cleanTagline, cleanVis, countWorks, dayIn, daysIn, maySee, mutualLine, readerLocale, shortCount, yearIsImplied, ORDER_KEYS, VIS_KEYS, type Birth, type Viewer } from '../src/lib/profile-identity.ts';

const today = { y: 2026, m: 12, d: 24 };
const b = (year: number | null, month: number, day: number): Birth => ({ year, month, day });

test('age turns on the day itself, not before', () => {
  assert.equal(ageOn(b(2000, 12, 24), today), 26);
  assert.equal(ageOn(b(2000, 12, 25), today), 25);
  assert.equal(ageOn(b(2000, 12, 23), today), 26);
  assert.equal(ageOn(b(null, 12, 23), today), null);
});
test('born on 29 February: a year older on the 29th in a leap year, on 1 March otherwise', () => {
  const x = b(2004, 2, 29);
  assert.equal(ageOn(x, { y: 2027, m: 2, d: 28 }), 22);
  assert.equal(ageOn(x, { y: 2027, m: 3, d: 1 }), 23);
  assert.equal(ageOn(x, { y: 2028, m: 2, d: 28 }), 23);
  assert.equal(ageOn(x, { y: 2028, m: 2, d: 29 }), 24);
});
test('the day is the member’s own, on both sides of midnight and of the new year', () => {
  const at = Date.UTC(2027, 0, 1, 3); // still 31 December in Chicago, already 1 January in Tokyo
  assert.deepEqual(dayIn('America/Chicago', at), { y: 2026, m: 12, d: 31 });
  assert.deepEqual(dayIn('Asia/Tokyo', at), { y: 2027, m: 1, d: 1 });
  assert.deepEqual(dayIn('Not/AZone', at), { y: 2027, m: 1, d: 1 });
});
test('a birthday can be given with no year', () => {
  assert.deepEqual(cleanBirth({ month: 2, day: 29 }, today), { ok: true, birth: b(null, 2, 29) });
  assert.deepEqual(cleanBirth({ month: '3', day: '14', year: '' }, today), { ok: true, birth: b(null, 3, 14) });
  assert.deepEqual(cleanBirth({}, today), { ok: true, birth: null });
});
test('impossible dates are refused', () => {
  for (const x of [{ month: 2, day: 30 }, { month: 2, day: 29, year: 2001 }, { month: 13, day: 1 }, { month: 4, day: 31 }, { month: 1 }, { year: 1990 }, { month: 1, day: 1, year: 1850 }, { month: 1, day: 1, year: 2030 }, { month: 1.5, day: 2 }, { month: 'x', day: 2 }]) assert.equal(cleanBirth(x, today).ok, false, JSON.stringify(x));
  assert.equal(daysIn(2, 2100), 28); assert.equal(daysIn(2, 2000), 29);
});
test('under 18 is refused on the way in and silent on the way out', () => {
  assert.equal(cleanBirth({ month: 12, day: 25, year: 2008 }, today).ok, false);
  assert.equal(cleanBirth({ month: 12, day: 24, year: 2008 }, today).ok, true);
  const open = { age: 'all', birthday: 'all' } as const;
  assert.deepEqual(birthFor(b(2010, 1, 1), open, 'all', today), { age: null, birthday: null, isToday: false });
});
test('age and birthday are private until chosen, one at a time, and never for someone signed out', () => {
  const x = b(1998, 12, 24);
  assert.deepEqual(birthFor(x, {}, 'all', today), { age: null, birthday: null, isToday: false });
  assert.deepEqual(birthFor(x, { age: 'all' }, 'all', today), { age: 28, birthday: null, isToday: false });
  assert.deepEqual(birthFor(x, { birthday: 'all' }, 'all', today), { age: null, birthday: 'December 24', isToday: true });
  assert.deepEqual(birthFor(x, { age: 'connections' }, 'all', today).age, null);
  assert.deepEqual(birthFor(x, { age: 'connections' }, 'connections', today).age, 28);
  assert.deepEqual(birthFor(x, { age: 'all', birthday: 'all' }, 'public', today), { age: null, birthday: null, isToday: false });
});
test('the birth year is in nothing that is sent', () => {
  const x = b(1998, 3, 14);
  for (const v of ['me', 'connections', 'all', 'public'] as Viewer[]) assert.ok(!JSON.stringify(birthFor(x, { age: 'all', birthday: 'all' }, v, today)).includes('1998'));
  assert.equal(yearIsImplied(x, { age: 'all', birthday: 'connections' }), true);
  assert.equal(yearIsImplied(x, { age: 'all' }), false);
  assert.equal(yearIsImplied(b(null, 3, 14), { age: 'all', birthday: 'all' }), false);
});
test('dates read the way the reader writes them', () => {
  assert.equal(birthdayLabel(b(null, 3, 14), 'en-US'), 'March 14');
  assert.equal(birthdayLabel(b(null, 3, 14), 'en-GB'), '14 March');
  assert.equal(birthdayLabel(b(null, 2, 29)), 'February 29');
  assert.equal(readerLocale('fr-FR,fr;q=0.9,en-GB;q=0.8'), 'en-GB');
  assert.equal(readerLocale('de'), 'en-US'); assert.equal(readerLocale(null), 'en-US');
});
test('every audience, every viewer', () => {
  for (const k of VIS_KEYS) {
    assert.equal(maySee({ [k]: 'me' }, k, 'all'), false); assert.equal(maySee({ [k]: 'me' }, k, 'connections'), false); assert.equal(maySee({ [k]: 'me' }, k, 'me'), true);
    assert.equal(maySee({ [k]: 'connections' }, k, 'all'), false); assert.equal(maySee({ [k]: 'connections' }, k, 'connections'), true); assert.equal(maySee({ [k]: 'connections' }, k, 'public'), false);
    assert.equal(maySee({ [k]: 'all' }, k, 'all'), true);
  }
  assert.equal(audienceOf({}, 'age'), 'me'); assert.equal(audienceOf({}, 'since'), 'all');
  assert.deepEqual(cleanVis({ age: 'all', birthday: 'me', since: 'all', nope: 'all', works: 'x', photos: 'me' }), { age: 'all', photos: 'me' });
});
test('a work is counted once', () => {
  assert.equal(countWorks([]), 0);
  assert.equal(countWorks([{ id: '1', title: 'Scenic', artist: 'Bogo' }, { id: '2', title: 'scenic ', artist: 'bogo' }, { id: '3', title: 'Scenic', artist: 'Another' }]), 2);
});
test('counts', () => {
  assert.equal(shortCount(0), '0'); assert.equal(shortCount(1), '1'); assert.equal(shortCount(1240), '1,240'); assert.equal(shortCount(9999), '9,999');
  assert.equal(shortCount(12_400), '12.4K'); assert.equal(shortCount(999_999), '999.9K'); assert.equal(shortCount(1_250_000), '1.2M');
});
test('mutual connections read as a sentence', () => {
  assert.equal(mutualLine([], 0), '');
  assert.equal(mutualLine(['Jabba'], 1), 'Connected with Jabba');
  assert.equal(mutualLine(['Jabba', 'Mia'], 2), 'Connected with Jabba and Mia');
  assert.equal(mutualLine(['Jabba', 'Mia', 'Lo'], 3), 'Connected with Jabba, Mia and 1 other you know');
  assert.equal(mutualLine(['Jabba', 'Meaditorial'], 10), 'Connected with Jabba, Meaditorial and 8 others you know');
  assert.equal(mutualLine([], 4), '4 mutual connections');
});
test('facts are cleaned, capped and never throw', () => {
  const f = cleanFacts({ languages: ['en', 'xx', 'en'], tools: ['Logic Pro', 'logic pro', '  '], rotation: Array(9).fill(0).map((_, i) => 's' + i), look: { zoom: 99, x: -4, light: 'neon', blur: 'a' }, sound: '<script>', birth: 1 });
  assert.deepEqual(f.languages, ['en']); assert.deepEqual(f.tools, ['Logic Pro']); assert.equal(f.rotation.length, 5);
  assert.deepEqual(f.look, { light: 'auto', x: 0, zoom: 3, dim: 0, blur: 0 }); assert.equal(f.sound, ''); assert.ok(!('birth' in f));
  assert.doesNotThrow(() => cleanFacts(null));
});
test('the short bio keeps its lines, three at most', () => {
  assert.equal(cleanTagline(' still   becoming.\r\n\r\nBirmingham \n three\nfour'), 'still becoming.\nBirmingham\nthree');
  assert.ok(cleanTagline('x'.repeat(400)).length <= 160);
});
test('order: known parts only, each once, none lost', () => {
  assert.deepEqual(cleanOrder(['photos', 'photos', 'nope', 'works']).slice(0, 2), ['photos', 'works']);
  assert.equal(cleanOrder([]).length, ORDER_KEYS.length);
});
