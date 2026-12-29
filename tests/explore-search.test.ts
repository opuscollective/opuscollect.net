import test from 'node:test';
import assert from 'node:assert/strict';
import { complete, distance, read, search, type XDoc } from '../src/lib/explore-search.ts';

const doc = (type: XDoc['type'], title: string, o: Partial<XDoc> = {}): XDoc => ({ key: type + ':' + title, type, title, sub: '', href: '/x', img: null, at: 1, ...o });
const person = (title: string, role: string, city: string, region: string, o: Partial<XDoc> = {}) => doc('person', title, { roles: [role], city, region, country: 'United States', handle: title.toLowerCase().replace(/\W+/g, '-'), ...o });
const docs: XDoc[] = [
  person('Noa Calder', 'vocalist', 'Chicago', 'IL', { genres: ['R&B', 'Soul'] }),
  person('Dré Halston', 'producer', 'Atlanta', 'GA', { genres: ['Hip-Hop'], verified: true, mutual: 2 }),
  person('Imani Cole', 'mixing-engineer', 'Atlanta', 'GA', { hire: true }),
  person('Wes Okafor', 'photographer', 'Birmingham', 'AL', { mutual: 1 }),
  person('Atlanta Rose', 'songwriter', 'Nashville', 'TN'),
  person('Concert Kay', 'concert-photographer', 'London', '', { country: 'United Kingdom' }),
  doc('sound', 'Halfway Home', { kind: 'verse', bpm: 120, by: 'Dré Halston', needs: ['vocals'], city: 'Atlanta', region: 'GA', genres: ['R&B'] }),
  doc('sound', 'Night Bus', { kind: 'beat', bpm: 92, by: 'Dré Halston', mkey: 'A minor' }),
  doc('release', 'Scenic', { by: 'Bogo', kind: 'mixtape', credits: [{ name: 'Bogo', role: 'primary-artist' }, { name: 'Imani Cole', role: 'mixing-engineer' }, { name: 'Dré Halston', role: 'producer' }] }),
  doc('release', 'Atlanta Nights', { by: 'Someone' }),
  doc('session', 'Writing room', { live: true, remote: true, by: 'Dré Halston' }),
  doc('studio', 'Control Room A', { city: 'Seattle', region: 'WA', country: 'United States' }),
  doc('group', 'Opus Collective', {}),
  doc('service', 'Vocal mixing', { roles: ['mixing-engineer'], hire: true, price: 120, by: 'Imani Cole', paid: true }),
  doc('post', 'looking for a drummer who swings', { by: 'Noa Calder' }),
  doc('place', 'Atlanta', { city: 'Atlanta', region: 'GA', country: 'United States' }),
];
const names = (q: string, o = {}) => { const r = search(docs, { q, ...o }); return [...(r.top ? [r.top] : []), ...r.sections.flatMap((s) => s.rows)].map((x) => x.title); };

test('the sentences in the brief', () => {
  assert.deepEqual(names('Producers in Atlanta'), ['Dré Halston']);
  assert.deepEqual(names('R&B vocalists in Chicago'), ['Noa Calder']);
  assert.deepEqual(names('Mixing engineers available for hire'), ['Imani Cole', 'Vocal mixing']);
  assert.deepEqual(names('Open verses at 120 BPM'), ['Halfway Home']);
  assert.deepEqual(names('Recording studios in Seattle'), ['Control Room A']);
  assert.deepEqual(names('Photographers with mutual connections'), ['Wes Okafor']);
});
test('exact names lead, whoever else matches', () => {
  assert.equal(search(docs, { q: 'scenic' }).top?.title, 'Scenic');
  assert.equal(search(docs, { q: 'dre halston' }).top?.title, 'Dré Halston');
  assert.equal(search(docs, { q: 'atlanta' }).top?.title, 'Atlanta');
  assert.equal(search(docs, { q: 'noa-calder' }).top?.title, 'Noa Calder');
});
test('contributors and song credits', () => {
  const r = search(docs, { q: 'imani cole' });
  assert.equal(r.top?.title, 'Imani Cole');
  assert.equal(r.sections.find((s) => s.type === 'release')?.rows[0]?.why, 'Imani Cole, Mixing Engineer');
  assert.deepEqual(names('mixed by Imani'), ['Scenic']);
  assert.deepEqual(names('produced by imani'), []);
});
test('states, countries, a family of roles, a genre', () => {
  assert.deepEqual(names('photographers in the United Kingdom'), ['Concert Kay']);
  assert.ok(names('creatives in Georgia').length === 2);
  assert.deepEqual(names('soul vocalists'), ['Noa Calder']);
});
test('typing mistakes are corrected only when the words as typed find nothing, and said', () => {
  const r = search(docs, { q: 'producrs in atlnta' });
  assert.equal(r.fixed, 'producers in atlanta'); assert.equal(r.sections[0]?.rows[0]?.title, 'Dré Halston');
  assert.equal(search(docs, { q: 'halstn' }).top?.title, 'Dré Halston');
  assert.equal(search(docs, { q: 'scenic' }).fixed, null);
  assert.equal(distance('ab', 'ba', 2), 1); assert.equal(distance('abcdef', 'uvwxyz', 2), 3);
});
test('when nothing has it all, the closest are offered as the closest', () => {
  const r = search(docs, { q: 'producers in Seattle' });
  assert.equal(r.total, 0); assert.equal(r.near?.missing, 'Seattle'); assert.deepEqual(r.near?.rows.map((x) => x.title), ['Dré Halston']);
  assert.equal(search(docs, { q: 'open verses at 90 bpm' }).near?.rows[0]?.title, 'Halfway Home');
  assert.equal(search(docs, { q: 'zzzqqq' }).near, null);
});
test('a chip can be taken away', () => {
  const r = search(docs, { q: 'Producers in Atlanta' });
  assert.deepEqual(r.chips, [{ label: 'Music Producers', without: 'Atlanta' }, { label: 'Atlanta', without: 'Producers' }]);
});
test('names are never swallowed by a fact', () => {
  assert.ok(names('atlanta nights').includes('Atlanta Nights'));
  assert.ok(names('atlanta rose').includes('Atlanta Rose'));
  assert.deepEqual(read('female vocalists', docs).rest, ['female']);
});
test('filters are offered only when they divide the results, and hold', () => {
  const r = search(docs, { q: '', type: 'person' });
  assert.ok(r.filters.some((f) => f.key === 'city:Atlanta' && f.n === 2)); assert.ok(r.filters.some((f) => f.key === 'hire'));
  assert.deepEqual(names('', { type: 'person', on: ['hire'] }), ['Imani Cole']);
  assert.ok(!search(docs, { q: 'producers in atlanta', type: 'person' }).filters.length);
});
test('completions find something, or are not offered', () => {
  const c = complete(docs, 'prod');
  assert.ok(c.some((x) => x.kind === 'words' && /producers/i.test(x.text)));
  assert.ok(complete(docs, 'producers in a').some((x) => x.text === 'producers in Atlanta'));
  assert.ok(!complete(docs, 'producers in').some((x) => /Seattle/.test(x.text)));
  for (const x of complete(docs, 'mixing engineers')) if (x.kind === 'words') assert.ok(search(docs, { q: x.text }).total > 0, x.text);
  assert.equal(complete(docs, 'noa')[0]?.row?.title, 'Noa Calder');
});
test('rows carry nobody’s user id', () => {
  const r = search([doc('person', 'A B', { owner: 'secret-user' })], { q: 'a b' });
  assert.ok(!JSON.stringify(r).includes('secret-user'));
});
test('five thousand of each is still quick to search', () => {
  const many = Array.from({ length: 5000 }, (_, i) => person('Member ' + i, i % 2 ? 'producer' : 'vocalist', i % 3 ? 'Atlanta' : 'Chicago', 'GA'));
  search(many, { q: 'warm up' });
  const t = performance.now();
  search(many, { q: 'producers in atlanta' });
  assert.ok(performance.now() - t < 120, 'took ' + (performance.now() - t));
});
