import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEED, cleanText, countLabel, decodeCursor, encodeCursor, groupMoments, isEmerging, momentIn, rankFeed, scorePost, shortAgo, type Candidate } from '../src/lib/feed.ts';

const T = Date.UTC(2026, 11, 21, 12);
const DAY = 86_400_000;
const c = (over: Partial<Candidate> = {}): Candidate => ({
  id: 'p' + Math.random().toString(36).slice(2), authorId: 'a', at: T - 3_600_000, likes: 0, comments: 0, reposts: 0, audience: 500,
  authorJoinedAt: T - 400 * DAY, mine: false, follows: false, connected: false, sameSpecialty: false, sharedGenres: 0, sameCity: false, hasMedia: false, ...over,
});

test('cursor round-trips and refuses anything else', () => {
  const cur = { at: 1766318400123, id: 'Ab_c-9' };
  assert.deepEqual(decodeCursor(encodeCursor(cur)), cur);
  for (const bad of ['', 'x', '12', '.abc', 'zz.', 'a.b c', 'a.' + 'x'.repeat(70), null, 5, '1.2.3;DROP']) assert.equal(decodeCursor(bad), null);
});

test('someone you follow outranks a stranger posting at the same time', () => {
  assert.ok(scorePost(c({ follows: true }), T).score > scorePost(c(), T).score);
  assert.equal(scorePost(c({ follows: true }), T).why, 'You follow them');
  assert.equal(scorePost(c({ connected: true }), T).why, 'Your connection');
});

test('newer beats older, all else equal, and an old post never scores zero', () => {
  assert.ok(scorePost(c({ at: T - 3_600_000 }), T).score > scorePost(c({ at: T - 3 * DAY }), T).score);
  assert.ok(scorePost(c({ at: T - 60 * DAY }), T).score > 0);
});

test('the same response counts for more from a small account', () => {
  const small = scorePost(c({ likes: 10, audience: 30, authorJoinedAt: T - 400 * DAY }), T).score - scorePost(c({ audience: 30 }), T).score;
  const large = scorePost(c({ likes: 10, audience: 50_000 }), T).score - scorePost(c({ audience: 50_000 }), T).score;
  assert.ok(small > large);
});

test('a huge account cannot buy the top with volume alone', () => {
  const famous = scorePost(c({ likes: 5000, comments: 800, reposts: 900, audience: 200_000 }), T).score;
  const friend = scorePost(c({ follows: true, connected: true }), T).score;
  assert.ok(friend > famous);
});

test('emerging: new to Opus or a small audience', () => {
  assert.equal(isEmerging({ audience: 3, authorJoinedAt: T - 400 * DAY }, T), true);
  assert.equal(isEmerging({ audience: 900, authorJoinedAt: T - 5 * DAY }, T), true);
  assert.equal(isEmerging({ audience: 900, authorJoinedAt: T - 400 * DAY }, T), false);
});

test('your own post carries no reason', () => {
  assert.equal(scorePost(c({ mine: true }), T).why, '');
});

test('nobody appears more than twice in a row', () => {
  const posts = [
    ...Array.from({ length: 6 }, (_, i) => c({ id: 'a' + i, authorId: 'a', follows: true })),
    ...Array.from({ length: 3 }, (_, i) => c({ id: 'b' + i, authorId: 'b' })),
  ];
  const order = rankFeed(posts, T).map((s) => s.item.authorId);
  assert.equal(order.length, 9);
  for (let i = 2; i < 7; i++) assert.ok(!(order[i] === order[i - 1] && order[i] === order[i - 2]), 'run of three at ' + i);
});

test('one place in five goes to an emerging creative when one is waiting', () => {
  const established = Array.from({ length: 12 }, (_, i) => c({ id: 'e' + i, authorId: 'e' + i, follows: true, likes: 50 }));
  const fresh = c({ id: 'new', authorId: 'n', audience: 2, authorJoinedAt: T - 2 * DAY, at: T - 20 * 3_600_000 });
  const order = rankFeed([...established, fresh], T);
  assert.ok(order.findIndex((s) => s.item.id === 'new') <= FEED.emergingEvery - 1);
  assert.equal(order.length, 13);
});

test('ranking keeps every post exactly once', () => {
  const posts = Array.from({ length: 30 }, (_, i) => c({ id: 'x' + i, authorId: 'u' + (i % 4), at: T - i * 3_600_000 }));
  const ids = rankFeed(posts, T).map((s) => s.item.id);
  assert.equal(new Set(ids).size, 30);
});

test('labels', () => {
  assert.equal(countLabel(0), '');
  assert.equal(countLabel(12), '12');
  assert.equal(countLabel(1200), '1.2K');
  assert.equal(countLabel(15_400), '15K');
  assert.equal(shortAgo(T - 5 * 60_000, T), '5m');
  assert.equal(shortAgo(T - 5 * 3_600_000, T), '5h');
  assert.equal(shortAgo(T - 3 * DAY, T), '3d');
  assert.equal(shortAgo(T - 20 * DAY, T), 'Dec 1');
});

test('comment text is plain', () => {
  assert.equal(cleanText('  hi\u0000 there\n\n\n\nok ', 500), 'hi there\n\nok');
  assert.equal(cleanText('x'.repeat(900), 500).length, 500);
  assert.equal(cleanText(5, 500), '');
});

test('a comment points only at a moment that is in the sound', () => {
  assert.equal(momentIn(9200.4, 48_000), 9200);
  assert.equal(momentIn(0, 48_000), 0);
  for (const bad of [-1, 48_001, NaN, Infinity, '9200', null, undefined]) assert.equal(momentIn(bad, 48_000), null);
  assert.equal(momentIn(0, 0), null);
});

test('comments that would cover each other on the waveform are one place, in order', () => {
  const at = (...ms: number[]) => ms.map((m, i) => ({ id: 'c' + i, ms: m }));
  // 100 seconds on 1000 pixels: 10 pixels a second, 28 pixels of room.
  assert.deepEqual(groupMoments(at(50_000, 10_000, 12_000), 100_000, 1000, 28), [{ ms: 10_000, ids: ['c1', 'c2'] }, { ms: 50_000, ids: ['c0'] }]);
  // Measured from the first, so a long run of them never becomes one.
  assert.equal(groupMoments(at(0, 2000, 4000, 6000), 100_000, 1000, 28).length, 2);
  // The same comments on a phone stand closer together.
  assert.equal(groupMoments(at(10_000, 14_000), 100_000, 1000, 28).length, 2);
  assert.equal(groupMoments(at(10_000, 14_000), 100_000, 340, 28).length, 1);
  assert.deepEqual(groupMoments([], 100_000, 340, 28), []);
});
