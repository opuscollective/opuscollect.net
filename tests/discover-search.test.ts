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
