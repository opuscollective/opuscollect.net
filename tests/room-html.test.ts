import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roomHtml } from '../src/lib/room-html.ts';
import type { RoomView } from '../src/lib/room-view.ts';

const EVIL = '"><img src=x onerror=alert(1)>';
const face = (id: string, name = id) => ({ id, handle: id, name, photo: null });
const person = (id: string, o = {}) => ({ ...face(id), host: false, you: false, call: true, muted: false, deaf: false, hushed: false, ...o });
const view = (o: Partial<RoomView> = {}): RoomView => ({
  id: 's', href: '/sessions/s', title: 'Late Night', note: '', lookingFor: '', when: 'Now', startAt: 0, endAt: null, timezone: 'America/Chicago', state: 'live', role: 'host', signedIn: true, remote: true, private: false, locked: false,
  city: '', studio: null, address: null, host: face('ana'), people: [person('ana', { host: true, you: true }), person('ben')], guests: [], count: 2, capacity: 5, callKnown: true, asking: [], invited: [],
  room: true, own: true, noRoom: false, open: false, join: { url: 'https://discord.gg/x', app: null }, needs: null, sound: null, lacks: [], ...o,
});

test('nothing a person typed becomes markup', () => {
  const v = view({ title: EVIL, note: EVIL, lookingFor: EVIL, people: [person('ana', { host: true, you: true, name: EVIL }), person('b', { name: EVIL, handle: EVIL, photo: EVIL })], guests: [{ id: '1', name: EVIL, muted: false, hushed: false }], asking: [face('c', EVIL)], sound: { title: EVIL, href: '/sounds/x' } });
  for (const role of ['host', 'in', null] as const) assert.ok(!roomHtml({ ...v, role }, 60_000).includes('<img src=x'));
});
test('only the host is handed the controls', () => {
  for (const x of ['lock', 'size', 'end']) assert.ok(roomHtml(view(), 0).includes(`data-do="${x}"`), x);
  const guest = roomHtml(view({ role: 'in', people: [person('ana', { host: true }), person('ben', { you: true })] }), 0);
  for (const x of ['lock', 'unlock', 'size', 'end', 'rename']) assert.ok(!guest.includes(`data-do="${x}"`), x);
});
test('an ended Session offers no controls', () => { const h = roomHtml(view({ state: 'ended', join: null }), 0); for (const x of ['lock', 'size', 'join']) assert.ok(!h.includes(`data-do="${x}"`), x); });
