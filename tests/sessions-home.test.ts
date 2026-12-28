import test from 'node:test';
import assert from 'node:assert/strict';
import { actOf, byMonth, activeOf, awayFrom, doorOf, filtersFor, finds, firstPool, invitedTo, poolOf, ranFor, tabOf, tierOf, upcoming, withLine, type Face, type HomeRoom } from '../src/lib/sessions-home.ts';
import { crowdHtml, pastRowHtml, planHtml, rowHtml, tabHtml } from '../src/lib/sessions-home-html.ts';

const NOW = Date.UTC(2026, 11, 27, 2), MIN = 60_000;
const face = (name: string, o: Partial<Face> = {}): Face => ({ name, photo: null, handle: name.toLowerCase(), ...o });
const room = (id: string, o: Partial<HomeRoom> = {}): HomeRoom => ({ id, href: '/sessions/' + id, title: 'Room ' + id, note: '', lookingFor: '', state: 'live', startAt: NOW - 10 * MIN, endAt: null, tz: 'America/Chicago',
  people: [face('Host', { host: true })], count: 1, capacity: 5, remote: true, city: '', cityHref: null, studio: null, private: false, access: 'ask', call: null, away: false, seat: null, waiting: 0, mutual: 0, near: false, fits: false, sound: null, ...o });
const view = { now: NOW, tz: 'America/Chicago' };
const data = (rooms: HomeRoom[], past: HomeRoom[] = []) => ({ me: { name: 'Me', photo: null, tz: 'America/Chicago' }, rooms, past, more: null, circle: [], online: [], requests: 0 });

const friend = [face('Host', { host: true, friend: true })];
test('a Session is in one list only: mine, an invitation, Connections or Public', () => {
  const rooms = [room('open'), room('mutual', { mutual: 2 }), room('conn', { people: friend }), room('inv', { seat: 'invited', people: friend }), room('mine', { seat: 'in', people: friend }), room('soon', { state: 'soon', people: friend })];
  assert.equal(activeOf(rooms)?.id, 'mine'); assert.equal(tierOf(rooms[4]!), 'yours');
  assert.deepEqual(invitedTo(rooms).map((r) => r.id), ['inv']);
  assert.deepEqual(poolOf(rooms, 'connections').map((r) => r.id), ['conn']);
  assert.deepEqual(poolOf(rooms, 'public').map((r) => r.id).sort(), ['mutual', 'open']);
});
test('with no connections live, Public is what opens', () => {
  assert.equal(firstPool([room('a')]), 'public'); assert.equal(firstPool([room('a'), room('b', { people: friend })]), 'connections');
  const h = tabHtml('live', data([room('a')]), view);
  assert.match(h, /data-pool="public" aria-checked="true"/); assert.match(h, /data-room="a"/); assert.ok(!h.includes('data-stage'));
});
test('someone who left the call has a way back and is not shown as in it', () => {
  const r = room('a', { seat: 'in', away: true });
  assert.equal(activeOf([r]), null); assert.deepEqual(awayFrom([r]).map((x) => x.id), ['a']);
  const h = tabHtml('live', data([r]), view); assert.match(h, /Go back/); assert.ok(!h.includes('You’re in'));
});
test('in a Session the room stands beside the list, and looking at another says where you still are', () => {
  const d = data([room('mine', { seat: 'host', title: 'Mine' }), room('b', { people: friend })]);
  assert.match(tabHtml('live', d, view), /data-stage/);
  const h = tabHtml('live', d, { ...view, focus: 'b' });
  assert.ok(!h.includes('data-stage')); assert.match(h, /still in <b>Mine<\/b>/); assert.match(h, /You’re in/);
});
test('search reads names and what a Session is for, only where there are many', () => {
  const r = room('a', { title: 'Late Night', lookingFor: 'R&B vocalists' });
  assert.ok(finds(r, 'late')); assert.ok(finds(r, 'vocalists')); assert.ok(!finds(r, 'drums'));
  assert.ok(!tabHtml('live', data([r]), view).includes('data-q'));
  const many = Array.from({ length: 54 }, (_, i) => room('r' + i)), h = tabHtml('live', data(many), view);
  assert.match(h, /data-q/); assert.equal(h.match(/data-room=/g)!.length, 20); assert.match(h, /data-show="40"/);
});
test('an ended Session never offers a spot, a door or a way in', () => {
  const r = room('e', { state: 'ended', seat: 'in', count: 2, endAt: NOW });
  assert.equal(doorOf(r), null); assert.equal(actOf(r), null);
  const h = pastRowHtml(r, view);
  assert.ok(!/ of 5|spot|Open|Join|left/i.test(h.replace(/open_/g, '')), h);
  assert.match(h, /sessions\/new\?again=e/);
});
test('the one action is one the server would accept', () => {
  assert.equal(actOf(room('a'))?.do, 'ask');
  assert.equal(actOf(room('a', { count: 5 })), null);
  assert.equal(actOf(room('a', { access: 'open' }))?.do, 'enter');
  assert.equal(actOf(room('a', { access: 'locked' })), null);
  assert.equal(actOf(room('a', { seat: 'invited', private: true }))?.do, 'join');
  assert.equal(actOf(room('a', { seat: 'invited', state: 'soon' }))?.do, 'accept');
  assert.equal(actOf(room('a', { seat: 'invited', count: 5 })), null);
  assert.equal(actOf(room('a', { seat: 'host' }))?.label, 'Return');
});
test('people who are not named are only a number', () => {
  const r = room('a', { people: [face('Ines Okafor', { host: true }), face('Theo L')], count: 4 });
  assert.equal(withLine(r), 'with Theo and 2 others');
  assert.match(crowdHtml(r), /\+2/);
  assert.equal(withLine(room('b', { count: 3 })), 'with 2 others');
  assert.equal(withLine(room('c')), '');
});
test('filters stay away until there is enough to look through, and only useful ones appear', () => {
  const many = Array.from({ length: 12 }, (_, i) => room('r' + i, { remote: i > 0 }));
  assert.deepEqual(filtersFor(many.slice(0, 11)), []);
  assert.deepEqual(filtersFor(many), ['all', 'online', 'place']);
  assert.deepEqual(filtersFor(many.map((r) => ({ ...r, remote: true }))), []);
});
test('Upcoming keeps an online Session on the reader’s day and a room on the room’s day', () => {
  const at = Date.UTC(2026, 11, 28, 7); // 1 AM in Chicago on the 28th, 11 PM in Los Angeles on the 27th
  const u = upcoming([room('on', { state: 'soon', seat: 'in', startAt: at, tz: 'America/Los_Angeles' }), room('la', { state: 'soon', seat: 'in', startAt: at, remote: false, tz: 'America/Los_Angeles' })], 'America/Chicago');
  assert.deepEqual(u.days.map((d) => [d.day, d.rooms[0]!.id]), [['2026-12-27', 'la'], ['2026-12-28', 'on']]);
  assert.match(planHtml(room('la', { state: 'soon', startAt: at, remote: false, city: 'Los Angeles', tz: 'America/Los_Angeles' }), view), /your time/);
});
test('how long is said only when an end is known, and only about', () => {
  assert.equal(ranFor(0, null), ''); assert.equal(ranFor(0, 13 * 60 * MIN), '');
  assert.equal(ranFor(0, 5 * MIN), 'A few minutes'); assert.equal(ranFor(0, 34 * MIN), 'About 35 min'); assert.equal(ranFor(0, 92 * MIN), 'About 1.5 hours'); assert.equal(ranFor(0, 60 * MIN), 'About 1 hour');
});
test('Past is by month, newest month first as given', () => assert.deepEqual(byMonth([room('a', { startAt: Date.UTC(2026, 11, 2) }), room('b', { startAt: Date.UTC(2026, 10, 2) })], 'UTC').map((m) => m.month), ['2026-12', '2026-11']));
test('what a member typed is never markup', () => {
  const x = '<img src=x onerror=1>', r = room('a', { title: x, note: x, lookingFor: x, city: x, remote: false, people: [face(x, { host: true })] });
  for (const h of [rowHtml(r, view), planHtml({ ...r, state: 'soon' }, view), pastRowHtml({ ...r, state: 'ended' }, view)]) assert.ok(!h.includes('<img src=x'), h);
});
test('nobody live is said plainly, with nobody invented', () => {
  const h = tabHtml('live', data([]), view);
  assert.match(h, /Quiet right now/); assert.ok(!h.includes('data-room'));
  assert.equal(tabOf('nope'), 'live');
});
