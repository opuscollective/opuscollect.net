import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITIES, CUSTOM_MAX, HEADING, IDLE_MS, actionsFor, cleanStatus, compose, composeAway, countsAsHere, headingWords, freshStatus, joinable, rank, seenWords, shouldBeat, sortAway, sortOnline, statusLabel, type OnlinePerson } from '../src/lib/online.ts';
import { onlineItemHtml, onlineListItemHtml } from '../src/lib/online-html.ts';

const T = 1_800_000_000_000, MIN = 60_000;
const base = (name: string) => ({ pid: 'p-' + name, handle: name.toLowerCase(), name, photo: null, verified: false });
const ses = (o = {}) => ({ id: 's1', title: 'Late one', hosting: true, people: 2, private: false, locked: false, ...o });
const none = { session: null, status: null, listening: null };

test('a status is one of the offered ones, or their own words, and always ends', () => {
  for (const a of ACTIVITIES) assert.equal(cleanStatus({ kind: a.key, mins: 30 }, T)?.until, T + 30 * MIN);
  assert.equal(cleanStatus({ kind: 'hacking' }, T), null);
  assert.equal(cleanStatus({ kind: 'custom', text: '   ' }, T), null);
  assert.ok(cleanStatus({ kind: 'custom', text: 'x'.repeat(200) }, T)!.t.length <= CUSTOM_MAX);
  assert.ok(cleanStatus({ kind: 'mixing', mins: 1e9 }, T)!.until <= T + 24 * 60 * MIN);
  assert.ok(cleanStatus({ kind: 'mixing' }, T)!.until > T);
});

test('an ended status is no status', () => {
  const s = cleanStatus({ kind: 'writing', mins: 30 }, T)!;
  assert.equal(statusLabel(freshStatus(s, T + 29 * MIN)!), 'Writing');
  assert.equal(freshStatus(s, T + 30 * MIN), null);
});

test('order: joinable session they host, available, sharing, then everyone else', () => {
  const st = (k: string) => cleanStatus({ kind: k }, T);
  const list: OnlinePerson[] = [
    compose(base('Zed'), none), compose(base('Mix'), { ...none, status: st('mixing') }),
    compose(base('Ava'), { ...none, status: st('available') }), compose(base('Host'), { ...none, session: ses() }), compose(base('Abe'), none),
  ];
  assert.deepEqual(sortOnline(list).map((p) => p.name), ['Host', 'Ava', 'Mix', 'Abe', 'Zed']);
  assert.ok(rank(compose(base('P'), { ...none, session: ses({ private: true, id: '' }) })) > rank(list[3]!));
});

test('actions follow what is true: no join on private or locked, invite only for a host', () => {
  const open = compose(base('A'), { ...none, session: ses() });
  assert.ok(actionsFor(open, { hosting: null }).includes('join'));
  for (const x of [{ private: true, id: '' }, { locked: true }]) {
    const p = compose(base('B'), { ...none, session: ses(x) });
    assert.equal(joinable(p.session), false); assert.ok(!actionsFor(p, { hosting: null }).includes('join'));
  }
  const plain = compose(base('C'), none);
  assert.deepEqual([...actionsFor(plain, { hosting: null })].sort(), ['message', 'profile', 'start']);
  assert.ok(actionsFor(plain, { hosting: 's9' }).includes('invite'));
});

test('an open tab is not a person: background reads never count, beats stop when hidden or idle', () => {
  const u = (p: string) => new URL('https://x.test' + p);
  assert.equal(countsAsHere('GET', u('/api/messages/unread')), false);
  assert.equal(countsAsHere('GET', u('/api/presence')), false);
  assert.equal(countsAsHere('GET', u('/api/presence?beat')), true);
  assert.equal(countsAsHere('GET', u('/account/world')), true);
  const s = { hidden: false, idleFor: 0, playing: false, statusUntil: 0 };
  assert.equal(shouldBeat(s, T), true);
  assert.equal(shouldBeat({ ...s, hidden: true }, T), false);
  assert.equal(shouldBeat({ ...s, idleFor: IDLE_MS + 1 }, T), false);
  assert.equal(shouldBeat({ ...s, hidden: true, statusUntil: T + MIN }, T), true);
  assert.equal(shouldBeat({ ...s, hidden: true, statusUntil: T - MIN }, T), false);
  assert.equal(shouldBeat({ ...s, hidden: true, idleFor: 5 * 60 * MIN, statusUntil: T + 600 * MIN }, T), false);
});

test('names and statuses are text, never markup', () => {
  const p = compose({ ...base('X'), name: '<img src=x onerror=1>"\'' }, { ...none, status: cleanStatus({ kind: 'custom', text: '<b>hi</b>' }, T) });
  for (const h of [onlineItemHtml(p, { hosting: null }), onlineListItemHtml(p, { hosting: null })]) { assert.ok(!h.includes('<img src=x')); assert.ok(!h.includes('<b>hi')); }
});

test('last seen is coarse, ends after a week, and silence looks the same whatever its reason', () => {
  assert.equal(seenWords(T - 7 * MIN, T)?.short, '5m ago');
  assert.equal(seenWords(T - 16 * MIN, T)?.long, 'Active 15 minutes ago');
  assert.equal(seenWords(T - 61 * MIN, T)?.long, 'Active an hour ago');
  assert.equal(seenWords(T - 30 * 60 * MIN, T)?.long, 'Last seen a day ago');
  assert.equal(seenWords(T - 8 * 24 * 60 * MIN, T), null);
  assert.equal(seenWords(null, T), null);
  assert.deepEqual(composeAway(base('A'), null, T), composeAway(base('A'), T - 9 * 24 * 60 * MIN, T));
  assert.ok(!JSON.stringify(composeAway(base('A'), T - 16 * MIN, T)).includes(String(T - 16 * MIN)));
});

test('away: today first and latest first, everyone else by name; never before someone who is here', () => {
  const l = [{ name: 'Zoe', seen: null }, { name: 'Old', seen: T - 50 * 60 * MIN }, { name: 'Late', seen: T - 20 * MIN }, { name: 'Early', seen: T - 300 * MIN }, { name: 'Abe', seen: null }];
  assert.deepEqual(sortAway(l, T).map((x) => x.name), ['Late', 'Early', 'Abe', 'Old', 'Zoe']);
  assert.ok(rank(composeAway(base('A'), T, T)) > rank(compose(base('B'), none)));
  assert.deepEqual(actionsFor(composeAway(base('A'), null, T), { hosting: null }), ['message', 'start', 'profile']);
});

test('no heading counts someone who is not here', () => {
  assert.deepEqual(headingWords(HEADING, 0), { title: 'Connections', count: '' });
  assert.deepEqual(headingWords('online', 0), { title: 'Online', count: '' });
  assert.equal(headingWords('live', 0).title, 'Connections');
  assert.equal(headingWords('connections', 3).count, '3 online');
});
