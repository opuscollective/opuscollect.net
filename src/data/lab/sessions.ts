/** Example people and rooms for the Sessions playground. Never read by a product page. */
import type { RoomPerson, RoomView } from '@/lib/room-view';
const pic = (n: string) => `/images/placeholders/${n}.jpg`;
export const ME = { id: 'me', handle: 'example', name: 'Marlon Reyes', photo: pic('recording-artist') };
export const PEOPLE = [
  { handle: 'example-1', name: 'Ines Carter', photo: pic('vocalist'), on: true }, { handle: 'example-2', name: 'Theo Banks', photo: pic('producer'), on: true },
  { handle: 'example-3', name: 'Ada Quinn', photo: pic('songwriter'), on: false }, { handle: 'example-4', name: 'Jonah Reed', photo: pic('mixing-engineer'), on: false }, { handle: 'example-5', name: 'Kit Moreno', photo: pic('dj'), on: false },
];
const p = (i: number, o: Partial<RoomPerson> = {}): RoomPerson => ({ id: 'p' + i, ...PEOPLE[i]!, host: false, you: false, call: true, muted: false, deaf: false, hushed: false, ...o });
export const STATES = [['alone', 'Just opened'], ['four', 'Four people'], ['full', 'Full'], ['knock', 'Locked, someone knocking'], ['member', 'As a guest of the host'], ['outside', 'From outside'], ['ended', 'Ended']] as const;
export type LabState = (typeof STATES)[number][0];
export function labRoom(s: LabState, at: number): RoomView {
  const host = (you: boolean): RoomPerson => ({ ...ME, host: true, you, call: true, muted: false, deaf: false, hushed: false });
  const v: RoomView = { id: 'example', href: '/lab/sessions', title: 'Late Night Session', note: '', lookingFor: '', when: 'Now', startAt: at - (s === 'alone' ? 5_000 : 42 * 60_000), endAt: null, timezone: 'America/Chicago', state: 'live', role: 'host', signedIn: true, hosted: 'opus', access: 'open', remote: true, private: false, locked: false, city: 'Birmingham', studio: null, address: null,
    host: ME, people: [host(true)], guests: [], count: 1, capacity: 6, callKnown: true, asking: [], invited: [], room: true, own: true, noRoom: false, open: false, join: { url: '#', app: null }, needs: null, sound: null, lacks: [] };
  if (s === 'alone') return { ...v, people: [{ ...host(true), call: false }] };
  if (s === 'four') return { ...v, people: [host(true), p(0), p(1, { muted: true }), p(2, { call: false })], guests: [{ id: '1', name: 'nightowl', photo: null, handle: '', muted: false, hushed: false }], count: 5 };
  if (s === 'full') return { ...v, people: [host(true), p(0), p(1), p(2, { muted: true }), p(3), p(4)], count: 6, guests: [] };
  if (s === 'knock') return { ...v, locked: true, access: 'ask', people: [host(true), p(0), p(1)], count: 3, asking: [{ id: 'p2', ...PEOPLE[2]! }] };
  if (s === 'member') return { ...v, role: 'in', people: [host(false), p(0, { you: true }), p(1)], count: 3 };
  if (s === 'outside') return { ...v, role: null, lookingFor: 'R&B vocalists', people: [host(false), p(1, { call: false })], count: 3, room: false, join: null };
  return { ...v, state: 'ended', people: [host(true), p(0), p(1)], count: 3 };
}
