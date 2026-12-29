import assert from 'node:assert/strict';
import test from 'node:test';
import { byMaker, cinematic, close, craftOf, inCat, leanTo, reason, weave, widest, type Maker, type Medium, type Piece } from '../src/lib/explore-pieces.ts';

const T = Date.UTC(2026, 11, 28), ME = { roles: ['recording-artist'], genres: ['R&B'], city: 'Birmingham', seeks: [] };
const maker = (h: string, o: Partial<Maker> = {}): Maker => ({ handle: h, name: h, href: '/' + h, photo: null, role: '', roleKey: 'producer', city: '', genres: [], verified: false, tie: 'none', follows: false, through: [], bio: '', at: 0, ...o });
const piece = (id: string, medium: Medium, by: Maker, o: Partial<Piece> = {}): Piece => ({ id, href: '/' + id, medium, by, title: id, body: '', shots: [], at: 0, genres: [], ...o });

test('a small file is never drawn past its own size, and only a large landscape picture goes across the page', () => {
  assert.equal(widest({ w: 420 }), 336);
  assert.equal(cinematic({ w: 420, h: 280 }), false);
  assert.equal(cinematic({ w: 1700, h: 955 }), true);
  assert.equal(cinematic({ w: 1700, h: 2550 }), false);
});

test('the first four hold a picture, a sound and words, however many pictures there are', () => {
  const p = [...Array(12)].map((_, i) => piece('p' + i, 'photo', maker('ph' + i, { through: ['A', 'B', 'C'] })));
  const w = weave([...p, piece('s', 'sound', maker('s')), piece('t', 'words', maker('t'))], ME, T).slice(0, 4).map((x) => x.medium);
  assert.ok(w.includes('photo') && w.includes('sound') && w.includes('words'), w.join());
});

test('nobody is met twice in a row while there is somebody else, and nothing is lost', () => {
  const a = maker('a', { through: ['X', 'Y', 'Z'] }), all = [...['1', '2', '3'].map((i) => piece('a' + i, 'photo', a)), ...['b', 'c', 'd', 'e'].map((h) => piece(h, 'photo', maker(h)))];
  const w = weave(all, ME, T);
  assert.equal(new Set(w).size, all.length);
  w.slice(0, 5).forEach((x, i) => i && assert.notEqual(x.by.handle, w[i - 1]!.by.handle));
});

test('one person’s work alone still makes a page', () => { const a = maker('a'); assert.equal(weave([piece('1', 'photo', a), piece('2', 'words', a)], ME, T).length, 2); });

test('what was played bends what comes next, and people already known come later', () => {
  const s = piece('s', 'sound', maker('s')), v = piece('v', 'photo', maker('v')), played = piece('x', 'sound', maker('x'));
  assert.equal(weave([s, v], ME, T, leanTo(leanTo(leanTo({}, played), played), played), [played, piece('z', 'words', maker('z')), piece('y', 'photo', maker('y')), piece('q', 'words', maker('q'))])[0]!.id, 's');
  assert.equal(weave([piece('k', 'photo', maker('k', { tie: 'connected' })), piece('n', 'photo', maker('n'))], ME, T)[0]!.id, 'n');
});

test('close goes to other people; a category holds only its own', () => {
  const a = maker('a'), p = piece('1', 'photo', a), rest = [piece('2', 'photo', a), piece('3', 'photo', maker('b')), piece('4', 'words', maker('c'))];
  assert.deepEqual(close(p, [p, ...rest]).map((x) => x.id), ['3', '4']);
  assert.equal(inCat(p, 'visual'), true); assert.equal(inCat(p, 'words'), false); assert.equal(inCat(p, 'all'), true);
});

test('somebody with nothing up is kept, and a reason is true or absent', () => {
  const a = maker('a'), b = maker('b');
  assert.deepEqual(byMaker([piece('1', 'photo', a)], [a, b]).bare, [b]);
  assert.equal(reason(maker('x', { through: ['Ada', 'Theo'] }), ME, T), 'Ada and Theo know them');
  assert.equal(reason(maker('x'), ME, T), '');
});

test('a live Session or a release never opens the page, and disciplines take turns', () => {
  const l = ['producer', 'vocalist', 'songwriter', 'photographer', 'stylist', 'filmmaker', 'composer', 'dj'].map((r, i) => piece('p' + i, i % 2 ? 'photo' : 'words', maker('m' + i, { roleKey: r })));
  const w = weave([piece('live', 'room', maker('z')), piece('rel', 'work', maker('y'), { release: true }), ...l], { ...ME, seeks: ['producer'] }, T);
  assert.ok(w.findIndex((x) => x.id === 'live') >= 6 && w.findIndex((x) => x.id === 'rel') >= 6);
  assert.ok(new Set(w.slice(0, 5).map((x) => craftOf(x.by.roleKey))).size >= 3);
});
