/** The Sessions playground: the product's own start screen and room, with answers made up here. Nothing leaves the page. */
import { mountRoom, type RoomApi } from '@/scripts/session-room';
import { mountStart, type StartApi } from '@/scripts/session-start';
import { PEOPLE, labRoom, type LabState } from '@/data/lab/sessions';
import type { RoomView } from '@/lib/room-view';

const page = document.querySelector<HTMLElement>('.rm')!;
let v: RoomView = labRoom((page.dataset.lab as LabState) || 'alone', Date.now());
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const face = (h: string) => { const p = PEOPLE.find((x) => x.handle === h)!; return { id: 'p' + PEOPLE.indexOf(p), handle: p.handle, name: p.name, photo: p.photo }; };
const seat = (id: string) => ({ ...face('example-' + (Number(id.slice(1)) + 1)), host: false, you: false, call: true, muted: false, deaf: false, hushed: false });
const api: StartApi & RoomApi = {
  live: false,
  async look() { return v; },
  async act(_id, b) {
    await wait(220);
    const id = String(b.userId ?? ''), one = (f: (p: RoomView['people'][number]) => RoomView['people'][number]) => v.people.map((p) => (p.id === id ? f(p) : p));
    const next: Record<string, () => Partial<RoomView>> = {
      lock: () => ({ locked: true, access: 'ask' as const }), unlock: () => ({ locked: false, access: 'open' as const }), describe: () => ({ note: String(b.note) }), rename: () => ({ title: String(b.title) }), capacity: () => ({ capacity: Number(b.people) }),
      mute: () => ({ people: one((p) => ({ ...p, muted: true, hushed: true })) }), unmute: () => ({ people: one((p) => ({ ...p, muted: false, hushed: false })) }),
      remove: () => ({ people: v.people.filter((p) => p.id !== id), count: v.count - 1 }), decline: () => ({ asking: [] }),
      accept: () => ({ asking: v.asking.filter((p) => p.id !== id), people: [...v.people, seat(id)], count: v.count + 1 }),
      invite: () => ({ invited: [...v.invited, face(id)] }), uninvite: () => ({ invited: v.invited.filter((p) => p.id !== id) }),
      host: () => ({ role: 'in' as const, people: v.people.map((p) => ({ ...p, host: p.id === id })).sort((a, z) => Number(z.host) - Number(a.host)) }),
      cancel: () => ({ state: 'ended' as const, asking: [], invited: [] }), leave: () => ({ role: null, room: false, join: null, people: v.people.filter((p) => !p.you), count: Math.max(1, v.count - 1) }), join: () => ({ role: 'asked' as const }),
    };
    v = { ...v, ...(next[String(b.action)]?.() ?? {}) };
    return { ok: true, status: 200, room: v };
  },
  async likely() { return PEOPLE; }, async find(q) { return PEOPLE.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())); }, async studios() { return []; }, async studio() { return null; }, async card() { return { role: 'Producer', verified: false, tie: 'none' as const }; }, async connect() { return { ok: true }; },
  async create(b) { await wait(420); v = { ...labRoom('alone', Date.now()), startAt: Date.now(), title: String(b.title), capacity: Number(b.spots) + 1, private: b.access === 'private', access: (b.access as 'open' | 'ask' | 'private') || 'ask', locked: b.access !== 'open', invited: (b.invite as string[]).map(face) }; return { ok: true, href: '/lab/sessions', room: v }; },
};
const form = page.querySelector<HTMLFormElement>('form[data-start]'), room = page.querySelector<HTMLElement>('.rm__room');
if (form) mountStart(form, api); else if (room) mountRoom(room, v, api, true);
document.querySelector<HTMLSelectElement>('[data-lab-state]')?.addEventListener('change', (e) => { const u = new URL(location.href); u.searchParams.set('s', (e.target as HTMLSelectElement).value); location.href = u.href; });
