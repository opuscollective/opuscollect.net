import test from 'node:test';
import assert from 'node:assert/strict';
import { asideHtml, fit, latticeHtml, scoreHtml, streamHtml, topics, yours, type Piece3, type World3 } from '../src/lib/explore-3.ts';
import type { Maker } from '../src/lib/explore-pieces.ts';

const T = Date.UTC(2026, 11, 29), DAY = 86_400_000;
const who = (n: number, o: Partial<Maker> = {}): Maker => ({ handle: 'p' + n, href: '/p' + n, name: 'Person ' + n, photo: null, role: 'Producer', roleKey: 'producer', city: 'Birmingham', verified: false, at: T - 90 * DAY, through: [], tie: 'none', follows: false, ...o }) as Maker;
const word = (i: number, by: Maker, body = 'A line about work number ' + i, o: Partial<Piece3> = {}): Piece3 => ({ id: 'w' + i, href: '/p/w' + i, medium: 'words', by, title: '', body, shots: [], at: T - i * DAY, genres: [], ...o });
const world = (pieces: Piece3[], people: Maker[], o: Partial<World3> = {}): World3 => ({ pieces, people, edits: [], me: { roles: ['recording-artist'], genres: [], city: 'Birmingham', seeks: [] } as unknown as World3['me'], t: T, ...o });

test('nothing is said to be moving until three different people are behind it', () => {
  const a = who(1), b = who(2), two = [1, 2, 3, 4, 5].map((i) => word(i, i % 2 ? a : b, 'x', { genres: ['Ambient'] }));
  assert.deepEqual(topics(two, T), []);
  const three = [...two, word(6, who(3), 'x', { genres: ['Ambient'] })], t = topics(three, T).find((x) => x.label === 'Ambient');
  assert.equal(t?.n, 6); assert.equal(t?.pieces.length, 6);
});
test('what is older than two weeks does not count as moving', () => assert.deepEqual(topics([1, 2, 3, 4].map((i) => word(i + 20, who(i), 'x', { genres: ['Folk'] })), T), []));
test('towns never fill the list', () => { const l = ['A', 'B', 'C', 'D'].flatMap((city, c) => [1, 2, 3].map((i) => word(1, who(c * 10 + i, { city }), 'x', { id: city + i }))); assert.equal(topics(l, T).filter((x) => 'ABCD'.includes(x.label)).length, 2); });
test('words are smaller the more there are, and one long word never leaves its place', () => {
  assert.ok(fit('Short').up > fit('A much longer thing somebody said about their work today').up);
  const f = fit('Antidisestablishmentarianism'); assert.ok(28 * 0.57 * f.up <= 84.6); assert.ok(28 * 0.57 * f.wide <= 90.6);
});
test('the reader’s own edits need enough to hold', () => assert.deepEqual(yours(world([word(1, who(1))], [who(1)])), []));
test('one person and one line is still a page, in all three', () => {
  const w = world([word(1, who(1))], [who(1)]);
  for (const h of [latticeHtml(w), streamHtml(w), scoreHtml(w)]) { assert.match(h, /A line about work number 1/); assert.doesNotMatch(h, /undefined|NaN|null/); }
  assert.doesNotMatch(asideHtml(w), /Moving|needs you/);
});
test('an empty Opus says so and nothing else', () => { const w = world([], []); assert.match(latticeHtml(w), /everything so far/); assert.match(scoreHtml(w), /everything so far/); });
test('no piece is in the lattice or the score twice', () => {
  const l = Array.from({ length: 40 }, (_, i) => word(i, who(i % 9))), ids = l.slice(4, 12).map((p) => p.id), w = world(l, Array.from({ length: 9 }, (_, i) => who(i)), { edits: [{ id: 'e', by: 'opus', title: 'An edit', line: 'x', ids }] });
  for (const h of [latticeHtml(w), scoreHtml(w)]) { const seen = [...h.matchAll(/data-piece="([^"]+)"/g)].map((m) => m[1]); assert.equal(new Set(seen).size, seen.length); assert.equal(seen.length, 40); }
});
test('what people write is written out, never run', () => { const w = world([word(1, who(1, { name: '<b>x</b>' }), '<img src=x onerror=alert(1)>')], [who(1)]); for (const h of [latticeHtml(w), streamHtml(w), scoreHtml(w)]) assert.doesNotMatch(h, /<img src=x|<b>x<\/b>/); });
