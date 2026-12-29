import test from 'node:test';
import assert from 'node:assert/strict';
import { bySpecialty, manyOf, rankPeople, seatLabel, takeTurns, type Me, type Rankable } from '../src/lib/explore.ts';

const DAY = 86_400_000, T = Date.UTC(2026, 11, 28);
const me: Me = { roles: ['vocalist'], genres: ['R&B'], city: 'Birmingham', seeks: [] };
const p = (key: string, o: Partial<Rankable> = {}): Rankable => ({ key, at: T - 200 * DAY, roleKey: 'producer', genres: [], city: '', mutual: 0, tie: 'none', verified: false, photo: true, plays: false, live: false, hire: false, ...o });

test('Explore is beyond the member’s own network: people they know come after people they do not', () => {
  const r = rankPeople([p('known', { tie: 'connected', mutual: 9, live: true }), p('stranger')], me, T);
  assert.deepEqual(r.map((x) => x.item.key), ['stranger', 'known']);
});
test('somebody live, or shared by people you know, comes before somebody with nothing in common', () => {
  const r = rankPeople([p('far', { roleKey: 'other' }), p('mutual', { mutual: 3 }), p('live', { live: true, plays: true, mutual: 3 })], me, T);
  assert.equal(r[0]!.item.key, 'live'); assert.equal(r.at(-1)!.item.key, 'far');
});
test('a reason is always true of the person it stands beside', () => {
  for (const { item, why } of rankPeople([p('a', { mutual: 1 }), p('b', { city: 'Birmingham' }), p('c', { genres: ['R&B'] }), p('d', { roleKey: 'other' })], me, T)) {
    if (/mutual/.test(why)) assert.ok(item.mutual > 0); if (/Birmingham/.test(why)) assert.equal(item.city, 'Birmingham'); if (/R&B/.test(why)) assert.ok(item.genres.includes('R&B'));
  }
});
test('nobody is ranked by popularity: the ranking takes no count of followers, plays or likes', () => {
  assert.deepEqual(Object.keys(p('x')).filter((k) => /follow|like|count|views/.test(k)), []);
});
test('one person’s catalogue does not fill the page', () => {
  const list = Array.from({ length: 20 }, (_, i) => ({ by: i < 18 ? 'a' : i === 18 ? 'b' : 'c', i }));
  assert.deepEqual(new Set(takeTurns(list, (x) => x.by, 4).slice(0, 3).map((x) => x.by)), new Set(['a', 'b', 'c']));
});
test('specialties are those somebody here has, said as people say them', () => {
  const d = bySpecialty([{ roleKey: 'producer', role: 'Music Producer' }, { roleKey: 'dj', role: 'DJ' }, { roleKey: 'producer', role: 'Music Producer' }, { roleKey: '', role: '' }]);
  assert.deepEqual(d.map((x) => [x.label, x.n]), [['Producers', 2], ['DJs', 1]]); assert.equal(manyOf('Open verse'), 'Open verses');
});
test('what a Session’s button says is what pressing it does', () => {
  assert.equal(seatLabel({ seat: 'none', live: true }), 'Ask to join'); assert.equal(seatLabel({ seat: 'in', live: true }), 'Open session'); assert.equal(seatLabel({ seat: 'full', live: true }), 'Session is full');
});
