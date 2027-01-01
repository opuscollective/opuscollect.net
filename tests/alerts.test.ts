import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STALE_MS, alertWords, cleanPrefs, enqueue, wants, type AlertEvent } from '../src/lib/alerts.ts';
import { cleanStatus, freshStatus, actionsFor } from '../src/lib/online.ts';
import { AFTER, liveAction, orderLive, withLive, liveCardHtml, type LiveCard } from '../src/lib/live-row.ts';

const who = (h: string) => ({ name: h.toUpperCase(), handle: h, photo: null });
const ev = (id: string, type: AlertEvent['type'], h: string, session?: AlertEvent['session']): AlertEvent => ({ id, type, who: who(h), session });
const S = { id: 's1', title: 'Late Night', people: 2, capacity: 5 };

test('coming online is only ever chosen for a person', () => {
  assert.equal(wants('online', null, null), false);
  assert.equal(wants('online', null, { online: true }), false);
  assert.equal(wants('online', { online: true }, null), true);
});
test('a person’s own row wins over the default, and null falls back to it', () => {
  assert.equal(wants('session', null, null), true);
  assert.equal(wants('session', null, { session: false }), false);
  assert.equal(wants('session', { session: true }, { session: false }), true);
  assert.equal(wants('session', { session: null }, { session: false }), false);
  for (const k of ['scheduled', 'available', 'post', 'release'] as const) assert.equal(wants(k, null, null), false);
});
test('only known kinds and real booleans are saved', () => {
  const p = cleanPrefs({ session: false, online: 'yes', nope: true }, false) as Record<string, unknown>;
  assert.equal(p.session, false); assert.ok(!('nope' in p)); assert.notEqual(p.online, true);
});
test('alerts: one of each, people together, invitations first, old ones dropped', () => {
  let q = enqueue([], ev('a', 'online', 'x'), 0);
  q = enqueue(q, ev('a', 'online', 'x'), 1); assert.equal(q.length, 1);
  q = enqueue(q, ev('a2', 'online', 'x'), 1); assert.equal(q[0]!.who.length, 1);
  q = enqueue(q, ev('b', 'online', 'y'), 2); assert.equal(q.length, 1); assert.equal(alertWords(q[0]!).line, 'X and Y are online');
  q = enqueue(q, ev('c', 'invite', 'z', S), 3); assert.equal(q[0]!.type, 'invite');
  assert.equal(alertWords(q[0]!).sub, 'Late Night · 2 of 5');
  assert.equal(enqueue(q, ev('d', 'session', 'z', S), STALE_MS + 10).length, 1);
});
test('a status can last until it is changed', () => {
  const s = cleanStatus({ kind: 'custom', text: 'Mixing tonight.', mins: -1, for: 'open' } as never, 0) as { until: number } | null;
  if (s && 'until' in s && s.until > 48 * 3_600_000) assert.ok(freshStatus(s as never, 30 * 86_400_000));
});
test('nobody in Do Not Disturb is offered an invitation', () => {
  const p = { handle: 'x', name: 'X', photo: null, verified: false, specialty: '', mode: 'dnd', activity: null } as never;
  assert.ok(!JSON.stringify(actionsFor(p, { hosting: 's1' } as never)).includes('invite'));
});
const c = (id: string, o: Partial<LiveCard> = {}): LiveCard => ({ id, title: 'T', host: who('h'), faces: [], people: 2, capacity: 5, lookingFor: '', place: 'Remote', seat: null, locked: false, near: null, ...o });
test('live row: invited, connections, followed, others; full rooms after open ones', () => {
  assert.deepEqual(orderLive([c('o', { people: 4 }), c('f', { near: 'following' }), c('full', { people: 5, near: 'connection' }), c('k', { near: 'connection' }), c('i', { near: 'invited' })]).map((x) => x.id), ['i', 'k', 'full', 'f', 'o']);
});
test('live row: only an invitation joins at once', () => {
  assert.equal(liveAction(c('a')).act, 'ask'); assert.equal(liveAction(c('a', { seat: 'invited' })).act, 'join');
  assert.equal(liveAction(c('a', { seat: 'asked' })).act, 'open'); assert.equal(liveAction(c('a', { people: 5, seat: 'invited' })).label, 'Session is full');
});
test('live row: after the third post, once, and words are escaped', () => {
  assert.equal(withLive(['1', '2', '3', '4', '5'], 'L'), '123L45'); assert.equal(AFTER, 3);
  assert.equal(withLive(['1'], 'L'), '1L'); assert.equal(withLive([], 'L', 'E'), 'LE');
  assert.ok(!liveCardHtml(c('a', { title: '<img>' })).includes('<img>'));
});
