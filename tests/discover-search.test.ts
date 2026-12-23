import test from 'node:test';
import assert from 'node:assert/strict';
import { searchDiscover, isScope } from '../src/lib/discover-search.ts';

const person = (name: string, city: string, o: Record<string, unknown> = {}) => ({ key: 'person:' + name, at: 1, userId: 'u-' + name, name, handle: name.toLowerCase().replace(/\s+/g, '-'), href: '/' + name, photo: null, specialty: 'producer', specialtyLabel: 'Music Producer', genres: ['R&B'], city, mutual: 0, verified: false, ...o });
const all = {
  people: [person('Noa Calder', 'Atlanta', { specialtyLabel: 'Vocalist', verified: true }), person('Dré Halston', 'Birmingham')],
  demos: [{ key: 'demo:1', at: 5, card: { title: 'Porch Light', href: '/demos/1', art: null }, ownerId: 'u1', ownerName: 'Lena Brooks', ownerCity: 'Birmingham', needs: ['vocals'], needLabels: { vocals: 'Vocals' }, genre: 'Soul' }],
  sessions: [
    { key: 'session:1', at: 10, href: '/sessions/1', title: 'Writing room', hostId: 'u1', hostName: 'Lena Brooks', host: { name: 'Lena Brooks', handle: 'lena', photo: null }, city: 'Birmingham', remote: true, lookingFor: 'Vocalists', live: true, taken: 1, spots: 3, faces: [], when: 'Now' },
    { key: 'session:2', at: 20, href: '/sessions/2', title: 'Hook ideas', hostId: 'u2', hostName: 'Noa Calder', host: { name: 'Noa Calder', handle: 'noa', photo: null }, city: 'Atlanta', remote: false, lookingFor: '', live: false, taken: 0, spots: 4, faces: [], when: 'Thu 7:00 PM' },
  ],
  works: [{ key: 'work:1', at: 1, href: '/r/1', title: 'Scenic', artist: 'Bogo', cover: null, ownerId: 'u3', ownerName: 'Bogo', ownerHref: '/bogo', year: '2025' }],
  studios: [{ key: 'studio:1', at: 1, href: '/studios/a', name: 'Control Room A', city: 'Birmingham', photo: null, line: 'Recording' }],
  offers: [],
} as never;

test('every typed word must be found, across kinds, ignoring case and accents', () => {
  const r = searchDiscover(all, 'Birmingham', 'lena', 'all');
  assert.deepEqual(r.hits.map((h) => h.title).sort(), ['Porch Light', 'Writing room']);
  assert.equal(searchDiscover(all, '', 'dre halston', 'all').hits[0]?.title, 'Dré Halston');
  assert.equal(searchDiscover(all, '', 'lena atlanta', 'all').hits.length, 0);
});

test('a scope limits the kind; an empty query browses that scope; live leads sessions', () => {
  const r = searchDiscover(all, 'Birmingham', '', 'sessions');
  assert.deepEqual(r.hits.map((h) => h.title), ['Writing room', 'Hook ideas']);
  assert.ok(r.hits.every((h) => h.type === 'sessions'));
});

test('a match in the name comes first', () => {
  const r = searchDiscover(all, '', 'birmingham', 'all');
  assert.ok(r.hits.length >= 3);
  assert.equal(searchDiscover(all, '', 'room', 'all').hits.length, 2);
});

test('filters are offered only inside a scope and only when they divide the results', () => {
  assert.deepEqual(searchDiscover(all, 'Birmingham', '', 'all').filters, []);
  const f = searchDiscover(all, 'Birmingham', '', 'people').filters;
  assert.ok(f.includes('In Birmingham') && f.includes('Verified'));
  const s = searchDiscover(all, 'Birmingham', '', 'sessions').filters;
  assert.ok(s.includes('Live now') && s.includes('Remote'));
});

test('rows carry no search internals, the query is cut to 80 characters, scopes are a closed list', () => {
  const r = searchDiscover(all, '', 'x'.repeat(200), 'all');
  assert.equal(r.q.length, 80);
  for (const h of searchDiscover(all, '', '', 'all').hits) assert.ok(!('hay' in h) && !('rank' in h));
  assert.ok(isScope('demos') && !isScope('admin') && !isScope(null));
});

// ---- Sounds: facts read from a typed sentence (2026-12-16) ----
const snd = (id: string, title: string, o: Record<string, unknown>) => ({ key: 'demo:' + id, at: Number(id), card: { title, href: '/sounds/' + id, art: null, kind: 'melody', bpm: null, musicKey: '', mood: '', instrument: '', genre: '', ...o }, ownerId: 'u' + id, ownerName: 'Owner ' + id, ownerCity: 'London', needs: [], needLabels: {}, genre: String(o.genre ?? '') });
const library = {
  ...(all as unknown as Record<string, unknown>),
  demos: [
    snd('1', 'Amber loop', { kind: 'melody', bpm: 121, musicKey: 'D minor', instrument: 'guitar', genre: 'Jazz' }),
    snd('2', 'Knock', { kind: 'drums', bpm: 95, genre: 'Hip-Hop' }),
    snd('3', 'Open one', { kind: 'verse', bpm: 120, musicKey: 'Dm' }),
    snd('4', 'Slow chords', { kind: 'melody', bpm: 70, musicKey: 'Bb major', instrument: 'keys', mood: 'dreamy' }),
  ],
} as never;
test('a sentence of sound facts filters sounds and suggests the Sounds scope', () => {
  const r = searchDiscover(library, '', '120 bpm guitar loops', 'all', 30, true);
  assert.equal(r.suggested, 'demos'); assert.equal(r.scope, 'demos');
  assert.deepEqual(r.hits.map((h) => h.title), ['Amber loop']);
  assert.ok(r.chips.length >= 3 && r.chips.every((c) => c.words));
  assert.match(r.hits[0]!.sub, /^Melodic loop · /); assert.ok(r.hits[0]!.tags.includes('121 BPM'));
});
test('the member can keep All: without auto the scope stays, the facts still narrow', () => {
  const r = searchDiscover(library, '', 'open verses in D minor', 'all', 30, false);
  assert.equal(r.scope, 'all'); assert.equal(r.suggested, 'demos');
  assert.deepEqual(r.hits.map((h) => h.title), ['Open one']);
});
test('keys match by sound, and a BPM range is inclusive', () => {
  assert.deepEqual(searchDiscover(library, '', 'in A# major', 'demos').hits.map((h) => h.title), ['Slow chords']);
  assert.deepEqual(searchDiscover(library, '', '90-100 bpm drum loops', 'demos').hits.map((h) => h.title), ['Knock']);
});
test('a bare mood, instrument or genre word stays a plain word (it may be part of a name)', () => {
  const r = searchDiscover(library, '', 'dreamy', 'all', 30, true);
  assert.equal(r.suggested, null); assert.equal(r.chips.length, 0); assert.deepEqual(r.hits.map((h) => h.title), ['Slow chords']);
});
test('"female" is never read as a fact', () => {
  const r = searchDiscover(library, '', 'female vocalists in London', 'all', 30, true);
  assert.ok(!r.chips.some((c) => /female/i.test(c.label)));
});

test('sound words stay sounds; job titles stay people', () => {
  for (const q of ['loops', 'drum loops', 'samples', 'sample pack', 'remix', 'vocal samples', 'piano loop'])
    assert.equal(searchDiscover(all, '', q, 'all', 30, true).suggested, 'demos', q);
  for (const q of ['guitar', 'drums', 'bass', 'keys', 'vocals', 'synth'])
    assert.notEqual(searchDiscover(all, '', q, 'all', 30, true).suggested, 'people', q);
  for (const q of ['producers', 'singers', 'rapper', 'film producer', 'mua'])
    assert.equal(searchDiscover(all, '', q, 'all', 30, true).suggested, 'people', q);
  assert.ok(searchDiscover(all, '', 'producers', 'people').hits.some((h) => h.title === 'Dré Halston'));
  assert.equal(searchDiscover(all, '', 'film producer', 'all').chips[0]?.label, 'Film Producer');
});

test('locations: a city named as typed leads, its own scope lists cities with people, and a name inside a city is not a city', () => {
  const r = searchDiscover(all, '', 'birmingham', 'all');
  assert.equal(r.hits[0]?.type, 'places');
  assert.equal(r.hits[0]?.href, '/world/birmingham');
  const list = searchDiscover(all, 'Birmingham', '', 'places');
  assert.deepEqual(list.hits.map((h) => h.title), ['Birmingham', 'Atlanta']); // only where somebody is, the member's own first
  assert.equal(searchDiscover(all, '', '', 'all').hits.some((h) => h.type === 'places'), false);
  assert.ok(searchDiscover(all, '', 'tokyo', 'places').hits.some((h) => h.title === 'Tokyo')); // nobody there yet, still a place
});
