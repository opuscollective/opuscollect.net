import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askDue, served, lookingFromIntent, seedFromIntent, ASK_AGAIN_MS, isItemKey, lookingLine, parseLooking, parsePrefs, plan, rankDemos, rankOffers, rankPeople, rankSessions, rankStudios, rankWorks, withHidden, HIDDEN_MAX, type Viewer } from '../src/lib/discover.ts';

const me = (o: Partial<Viewer> = {}): Viewer => ({ userId: 'me', specialties: ['producer'], genres: ['R&B'], city: 'Birmingham', connected: new Set(), pending: new Set(), looking: [], ...o });
const labels = { production: 'Production', vocals: 'Vocals', feedback: 'Feedback', mixing: 'Mixing' };
const demo = (key: string, o = {}) => ({ key: 'demo:' + key, at: 1, ownerId: 'u-' + key, ownerName: 'Ava', ownerCity: '', needs: [] as string[], needLabels: labels, genre: '', ...o });
const person = (key: string, o = {}) => ({ key: 'person:' + key, at: 1, userId: 'u-' + key, specialty: 'songwriter', specialtyLabel: 'Songwriter', genres: [] as string[], city: '', mutual: 0, ...o });

test('looking: only known answers, and "Just exploring" stands alone', () => {
  assert.deepEqual(parseLooking(['studio', 'producer', 'nonsense', 7]), ['producer', 'studio']);
  assert.deepEqual(parseLooking(['explore', 'demos']), ['demos']);
  assert.deepEqual(parseLooking(['explore']), ['explore']);
  assert.deepEqual(parseLooking('producer'), []);
  assert.equal(lookingLine(['producer', 'studio', 'demos']), 'a producer, a recording studio and unfinished music to work on');
  assert.equal(lookingLine(['explore']), '');
});

test('preferences survive damage, and hidden keys must look like item keys', () => {
  assert.deepEqual(parsePrefs('not json'), { looking: [], askedAt: 0, passes: 0, hidden: [] });
  assert.deepEqual(parsePrefs(null), { looking: [], askedAt: 0, passes: 0, hidden: [] });
  const p = parsePrefs(JSON.stringify({ looking: ['vocalist'], askedAt: 5, hidden: ['demo:abc', '<script>', 'person:x y', 'work:9'] }));
  assert.deepEqual(p, { looking: ['vocalist'], askedAt: 5, passes: 0, hidden: ['demo:abc', 'work:9'] });
  assert.equal(isItemKey('service:abc_1-2'), true);
  assert.equal(isItemKey('demo:'), false);
  assert.equal(isItemKey('message:abc'), false);
});

test('hiding is undoable, never doubles, and is capped', () => {
  let p = withHidden(parsePrefs({}), 'demo:a', true);
  p = withHidden(p, 'demo:a', true);
  assert.deepEqual(p.hidden, ['demo:a']);
  assert.deepEqual(withHidden(p, 'demo:a', false).hidden, []);
  for (let i = 0; i < HIDDEN_MAX + 20; i++) p = withHidden(p, 'work:' + i, true);
  assert.equal(p.hidden.length, HIDDEN_MAX);
  assert.equal(p.hidden.at(-1), 'work:' + (HIDDEN_MAX + 19));
});

test('the interests nudge: once at first, never inside the cooldown, back only with a reason, and dismissals count', () => {
  const base = { looking: [] as string[], askedAt: 0, passes: 0, hidden: [] };
  assert.equal(askDue(base, 1000, false), 'first');
  const later = 1001 + ASK_AGAIN_MS;
  // Answered and the page serves the answer: not asked again, however long it has been.
  assert.equal(askDue({ ...base, looking: ['studio'], askedAt: 1000 }, later * 50, true), false);
  // Answered, nothing serves it: back after the cooldown, never before.
  assert.equal(askDue({ ...base, looking: ['studio'], askedAt: 1000 }, later - 2, false), false);
  assert.equal(askDue({ ...base, looking: ['studio'], askedAt: 1000 }, later, false), 'again');
  // Just exploring is not a need being served.
  assert.equal(askDue({ ...base, looking: ['explore'], askedAt: 1000 }, later, true), 'again');
  // Each "Not now" doubles the wait; three in a row ends it.
  assert.equal(askDue({ ...base, askedAt: 1000, passes: 1 }, later, false), false);
  assert.equal(askDue({ ...base, askedAt: 1000, passes: 1 }, 1001 + 2 * ASK_AGAIN_MS, false), 'again');
  assert.equal(askDue({ ...base, askedAt: 1000, passes: 3 }, later * 50, false), false);
});

test('served: is anything on the page for what they asked', () => {
  assert.equal(served(['studio'], { studios: 2 }, []), true);
  assert.equal(served(['studio'], { people: 4 }, ['producer']), false);
  assert.equal(served(['producer'], { people: 4 }, ['vocalist']), false);
  assert.equal(served(['producer', 'vocalist'], { people: 4 }, ['vocalist']), true);
  assert.equal(served(['demos'], { lead: 1 }, []), true);
  assert.equal(served(['explore'], { people: 4, studios: 2 }, ['producer']), false);
});

test('Demos: one that needs what you do leads, and says so', () => {
  const r = rankDemos([demo('a', { at: 9 }), demo('b', { needs: ['production', 'vocals'] }), demo('c', { ownerCity: 'Birmingham' })], me());
  assert.deepEqual(r.map((x) => x.item.key), ['demo:b', 'demo:c', 'demo:a']);
  assert.equal(r[0]!.why, 'Needs production, which you do');
  assert.equal(r[1]!.why, 'Your city');
  assert.equal(r[2]!.why, '', 'no filler reason: nothing is drawn');
});

test('Demos: a connection, a shared genre and a stated interest each count, with the true reason', () => {
  const v = me({ connected: new Set(['u-a']), looking: ['demos'] });
  const r = rankDemos([demo('a'), demo('b', { genre: 'r&b' }), demo('c', { needs: ['feedback'] })], v);
  assert.equal(r[0]!.item.key, 'demo:a');
  assert.equal(r[0]!.why, 'Your connection');
  assert.equal(r.find((x) => x.item.key === 'demo:b')!.why, 'r&b, your genre');
  assert.equal(r.find((x) => x.item.key === 'demo:c')!.why, 'What you’re looking for');
});

test('order is stable: same input, same order, newest breaks ties', () => {
  const list = [demo('a', { at: 1 }), demo('b', { at: 3 }), demo('c', { at: 3 })];
  const one = rankDemos([...list], me()).map((x) => x.item.key), two = rankDemos([...list].reverse(), me()).map((x) => x.item.key);
  assert.deepEqual(one, ['demo:b', 'demo:c', 'demo:a']);
  assert.deepEqual(one, two);
});

test('People: who you said you are looking for comes first; connected, asked and yourself never appear', () => {
  const v = me({ looking: ['vocalist'], connected: new Set(['u-c']), pending: new Set(['u-d']) });
  const r = rankPeople([person('a', { city: 'Birmingham' }), person('b', { specialty: 'vocalist' }), person('c'), person('d'), { ...person('e'), userId: 'me' }], v, 0);
  assert.deepEqual(r.map((x) => x.item.key), ['person:b', 'person:a']);
  assert.equal(r[0]!.why, 'You’re looking for a featured vocalist');
  assert.equal(r[1]!.why, 'Your city');
});

test('People: mutual connections and shared genres are reasons; with too few reasons the newest members fill the row, labelled truthfully', () => {
  const t = 100 * 86_400_000;
  const r = rankPeople([person('a', { mutual: 2 }), person('b', { genres: ['R&B'] }), person('new', { at: t - 86_400_000 }), person('old', { at: 1 })], me(), t);
  assert.deepEqual(r.map((x) => [x.item.key, x.why]), [['person:a', '2 mutual connections'], ['person:b', 'Also makes R&B'], ['person:new', 'New on Opus'], ['person:old', '']]);
  const many = rankPeople([1, 2, 3, 4, 5].map((i) => person('c' + i, { city: 'Birmingham' })).concat(person('zero')), me(), t);
  assert.equal(many.some((x) => x.item.key === 'person:zero'), false, 'no filler once the row has enough real reasons');
});

test('Sessions: what it is looking for, who hosts and where; your own are left out', () => {
  const s = (key: string, o = {}) => ({ key: 'session:' + key, at: 5, hostId: 'u-' + key, hostName: 'Ben', city: 'Atlanta', remote: false, lookingFor: '', live: false, ...o });
  const r = rankSessions([s('a'), s('b', { lookingFor: 'a Producer for hooks' }), s('c', { city: 'Birmingham' }), s('d', { remote: true }), { ...s('mine'), hostId: 'me' }], me());
  assert.deepEqual(r.map((x) => x.item.key), ['session:b', 'session:c', 'session:d', 'session:a']);
  assert.equal(r[0]!.why, 'Looking for a Producer for hooks');
  assert.equal(r[1]!.why, 'Your city');
  assert.equal(r[2]!.why, 'Open to anyone');
  assert.equal(r[3]!.why, '');
});

test('Works and studios: people you know and your city first', () => {
  const w = rankWorks([{ key: 'work:a', at: 2, ownerId: 'x', ownerName: 'X' }, { key: 'work:b', at: 1, ownerId: 'f', ownerName: 'Cal' }, { key: 'work:c', at: 3, ownerId: 'me', ownerName: 'Me' }], me({ connected: new Set(['f']) }));
  assert.deepEqual(w.map((x) => [x.item.key, x.why]), [['work:b', 'Your connection'], ['work:a', '']]);
  const st = rankStudios([{ key: 'studio:a', at: 2, city: 'Atlanta' }, { key: 'studio:b', at: 1, city: 'birmingham' }], me());
  assert.deepEqual(st.map((x) => x.item.key), ['studio:b', 'studio:a']);
});

test('Paid things: an opportunity matches what you do, a service matches what you are looking for', () => {
  const o = (key: string, kind: 'service' | 'opportunity', category: string) => ({ key: kind + ':' + key, at: 1, kind, personId: 'u-' + key, personName: 'Dee', category });
  const r = rankOffers([o('a', 'opportunity', 'mixing'), o('b', 'opportunity', 'production'), o('c', 'service', 'vocals'), o('d', 'service', 'production')], me({ looking: ['vocalist'] }));
  assert.deepEqual(r.slice(0, 2).map((x) => x.item.key).sort(), ['opportunity:b', 'service:c']);
  assert.equal(r.find((x) => x.item.key === 'opportunity:b')!.why, 'In what you do');
  assert.equal(r.find((x) => x.item.key === 'service:c')!.why, 'What you’re looking for');
  assert.equal(r.find((x) => x.item.key === 'service:d')!.why, '');
});

test('the page: empty blocks are dropped, live leads, what you are looking for comes forward, and the question is never placed in the feed', () => {
  const p = plan({ live: 1, lead: 1, people: 4, demos: 3, upcoming: 0, works: 5, studios: 2 }, []);
  assert.deepEqual(p.blocks, ['live', 'lead', 'people', 'demos', 'works', 'studios']);
  assert.equal('askAfter' in p, false);
  assert.equal(p.thin, false);
  assert.deepEqual(plan({ live: 1, lead: 1, people: 4, studios: 2 }, ['studio']).blocks, ['live', 'studios', 'lead', 'people']);
  assert.deepEqual(plan({ lead: 1, people: 4, demos: 2, studios: 2 }, ['producer']).blocks, ['people', 'lead', 'demos', 'studios']);
  assert.deepEqual(plan({ lead: 1, demos: 2, people: 4 }, ['demos']).blocks, ['lead', 'demos', 'people']);
});

test('a quiet Opus: thin under six real things, empty at none', () => {
  const thin = plan({ people: 2, studios: 1 }, []);
  assert.deepEqual([thin.thin, thin.empty], [true, false]);
  const none = plan({}, []);
  assert.deepEqual([none.blocks.length, none.thin, none.empty], [0, true, true]);
});

test('the intention from /start is the first answer, so nobody is asked twice', () => {
  assert.deepEqual(lookingFromIntent('finish'), ['demos']);
  assert.deepEqual(lookingFromIntent('studio'), ['studio']);
  assert.deepEqual(lookingFromIntent('explore'), ['explore']);
  assert.deepEqual(lookingFromIntent('create'), []);
  assert.deepEqual(lookingFromIntent('nonsense'), []);
  const blank = parsePrefs(null);
  const seeded = seedFromIntent(blank, 'finish', 5000)!;
  assert.deepEqual([seeded.looking, seeded.askedAt, seeded.passes], [['demos'], 5000, 0]);
  assert.equal(askDue(seeded, 5001, false), false, 'not nudged straight after onboarding');
  // Answered with nothing specific still counts as asked.
  assert.equal(askDue(seedFromIntent(blank, 'create', 5000)!, 5001, false), false);
  // An existing answer is never overwritten, and no intention means nothing to seed.
  assert.equal(seedFromIntent({ ...blank, looking: ['producer'], askedAt: 9 }, 'studio', 5000), null);
  assert.equal(seedFromIntent(blank, null, 5000), null);
});
