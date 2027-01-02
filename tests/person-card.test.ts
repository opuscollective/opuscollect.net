import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actsFor, glanceHtml, mutualWords, nowWords, previewHtml, roomArt, sessionAct, type Person, type SheetSession } from '../src/lib/person-card.ts';

const room = (x: Partial<SheetSession> = {}): SheetSession => ({ id: 's1', title: 'Blue hour', hosting: true, people: 2, spots: 6, place: 'Remote', need: '', faces: [], seat: null, locked: false, masked: false, ...x });
const person = (x: Partial<Person> = {}): Person => ({ handle: 'sam', name: 'Sam', photo: null, verified: false, role: 'Producer', more: [], place: '', bio: '', banner: null, stage: '', state: 'online', mode: '', line: 'Online', rel: 'connected', relId: '', follows: false, followsYou: false, works: 0, followers: 0, connections: 0, mutual: 0, faces: [], session: null, work: null, hosting: '', alerts: false, listen: null, ...x });
const first = (p: Person) => actsFor(p)[0]?.do, all = (p: Person) => actsFor(p).map((a) => a.do);

test('a Session has one action, by where the reader stands', () => {
  assert.equal(sessionAct(room())?.do, 'ask');
  assert.equal(sessionAct(room({ seat: 'invited' }))?.do, 'join');
  assert.equal(sessionAct(room({ seat: 'asked' }))?.do, 'unask');
  assert.equal(sessionAct(room({ seat: 'in' }))?.do, 'open');
  assert.equal(sessionAct(room({ people: 6 }))?.off, true);
  assert.equal(sessionAct(room({ people: 6, seat: 'in' }))?.do, 'open');
  assert.equal(sessionAct(room({ masked: true })), null);
});
test('the first action is the best next thing, and quiet is respected', () => {
  assert.equal(first(person()), 'start');
  assert.equal(first(person({ mode: 'dnd' })), 'message');
  assert.equal(first(person({ state: 'away' })), 'message');
  assert.equal(first(person({ state: '' })), 'message');
  assert.equal(first(person({ hosting: 'mine' })), 'invite');
  assert.equal(first(person({ rel: 'none', state: '' })), 'connect');
  assert.equal(first(person({ rel: 'received', state: '' })), 'accept');
  assert.deepEqual(all(person({ rel: 'blocked', session: room() })), []);
});
test('following is never part of connecting', () => { for (const rel of ['none', 'sent', 'received', 'connected'] as const) assert.ok(!all(person({ rel })).some((d) => /follow/.test(d))); });
test('a private Session says only that it is happening', () => {
  const p = person({ state: 'session', session: room({ id: '', title: 'Secret', need: 'a singer', masked: true }) });
  assert.equal(nowWords(p), 'In a private Session');
  for (const html of [glanceHtml(p, true), previewHtml(p)]) { assert.ok(!html.includes('Secret')); assert.ok(!html.includes('singer')); assert.ok(!html.includes('data-ps-do="ask"')); }
});
test('a name can never become markup', () => assert.ok(!glanceHtml(person({ name: '<img src=x>' }), true).includes('<img')));
test('people both know, in words', () => {
  assert.equal(mutualWords(0, []), '');
  assert.equal(mutualWords(2, [{ name: 'A' }, { name: 'B' }]), 'You both know A and B');
  assert.equal(mutualWords(4, [{ name: 'A' }, { name: 'B' }]), 'You both know A and 3 others');
});
test('a Session always has a picture, and the same one', () => { assert.ok(roomArt('x', []).includes('drawn')); assert.equal(roomArt('x', []), roomArt('x', [])); assert.ok(roomArt('x', ['/a.jpg', null, '/b.jpg']).includes('data-n="2"')); });
