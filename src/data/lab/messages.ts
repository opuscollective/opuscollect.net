/**
 * Example conversations for looking at Messages with nobody's real mail in it: `/messages?sample=0|1|5|25|50|200`.
 * Preview and local builds only: `sampleMessages` answers null in production, so none of this can reach the live site
 * or a database. Everyone here is invented; the pictures are the repo's labelled placeholder photographs. Nothing sent
 * in an example leaves the browser.
 */
import type { InboxRow, Msg, MsgCard, Who } from '@/lib/chat';
import type { LiveMsg } from '@/lib/chat-html';
import type { DmData, GrpData, SampleData } from '@/scripts/chat/net';
import type { GMsg } from '@/scripts/chat/store';
import { compose, type OnlinePerson } from '@/lib/online';
import { previewLine } from '@/lib/chat';
import night from '@/assets/lab/audio/night.mp3?url';

const PICS = ['producer', 'vocalist', 'songwriter', 'mixing-engineer', 'dj', 'recording-artist'];
const FIRST = ['Dre', 'Maya', 'Jules', 'Kira', 'Theo', 'Ana', 'Sam', 'Noor', 'Eli', 'Priya', 'Marcus', 'Cora', 'Ola', 'Beatriz', 'Finn', 'Zuri', 'Hana', 'Luca', 'Imani', 'Rafael'];
const LAST = ['Halston', 'Okafor', 'Tran', 'Bell', 'Marsh', 'Reyes', 'Whitfield', 'Haddad', 'Brooks', 'Nair', 'Lee', 'James', 'Lindqvist', 'Montgomery-Washington', 'Ito'];
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const O = 'https://opuscollect.net';
const wave = (n: number, k: number) => Array.from({ length: n }, (_, i) => Math.round(28 + 60 * Math.abs(Math.sin(i * 0.31 * k) * Math.cos(i * 0.07 + k)) + 12 * Math.abs(Math.sin(i * 1.7))));

const LINES: [string, boolean][] = [
  ['That second verse is the one. Don’t touch it.', false], ['Sent you the stems, check the low end on the hook', true], ['Can you do Thursday after 7?', false], ['Bet', true],
  ['I bounced a version with the drums pulled back so the vocal has room. Let me know if it feels too empty before the drop, I can bring the hats back in.', false],
  ['🔥🔥', false], ['Who mixed this?', true], ['We’re at the studio until midnight if you want to come through', false], ['Loved the reference. Same tempo, half the reverb.', true], [O + '/sounds/late-night-a1b2c3d4', false],
  ['Just got the masters back', false], [O + '/sessions/example01', false], ['On my way', true], ['https://example.com/reference-playlist', false], ['Happy to feature on it. What’s the timeline?', false],
];
const sound: MsgCard = { kind: 'sound', href: '/sounds', title: 'Late Night (rough)', sub: 'Dre Halston', cover: '/images/scenic-cover.jpg', audio: { src: night, ms: 24_000, peaks: wave(160, 1) } };
const session = (state: 'live' | 'upcoming' | 'ended'): MsgCard => ({ kind: 'session', href: '/world?show=sessions', title: 'Late Night Recording', sub: 'Hosted by Dre Halston', cover: null, session: { state, host: 'Dre Halston', faces: PICS.slice(0, 3).map((p) => '/images/placeholders/' + p + '.jpg'), count: 3, spots: 6, seat: state === 'live' ? 'invited' : null, when: 'Tonight, 9:00 PM', private: false } });

function person(i: number): Who {
  const first = FIRST[i % FIRST.length], last = LAST[(i * 7 + Math.floor(i / FIRST.length)) % LAST.length];
  return { handle: (first + '.' + last.split('-')[0]).toLowerCase() + (i >= 20 ? i : ''), name: i % 11 === 7 ? first : first + ' ' + last, photo: i % 6 === 5 ? null : '/images/placeholders/' + PICS[i % PICS.length] + '.jpg', city: null, verified: i % 9 === 0 };
}

function talk(t: number, w: Who): LiveMsg[] {
  let id = 100;
  const m = (ago: number, mine: boolean, body: string, more: Partial<Msg> = {}): LiveMsg => ({ id: ++id, at: t - ago, mine, body, ...more });
  const list = [
    m(3 * DAY + 2 * HOUR, false, 'Yo, heard the snippet you posted. Who produced that?'), m(3 * DAY + 2 * HOUR - MIN, true, 'Me and Kira. Still rough.'), m(3 * DAY + 2 * HOUR - 2 * MIN, true, 'You want the open verse?'),
    m(3 * DAY + HOUR, false, 'Send it'), m(3 * DAY + HOUR - MIN, false, '👀'),
    m(DAY + 5 * HOUR, true, O + '/sounds/late-night-a1b2c3d4', { card: sound, reactions: [{ emoji: '🔥', n: 1, mine: false }] }),
    m(DAY + 4 * HOUR, false, 'I bounced a version with the drums pulled back so the vocal has room. Let me know if it feels too empty before the drop, I can bring the hats back in.'),
    m(DAY + 4 * HOUR - MIN, false, 'The bridge is crazy though'), m(DAY + 3 * HOUR, true, 'That’s the one part I almost cut'),
    m(50 * MIN, false, 'We’re live if you want to finish it tonight'), m(49 * MIN, false, O + '/sessions/example01', { card: session('live') }),
    m(20 * MIN, true, 'Give me ten minutes'),
  ];
  list[8].reply = { id: list[7].id, body: list[7].body, mine: false };
  list.push(m(4 * MIN, false, 'Room’s open. ' + w.name.split(' ')[0] + ' out.'));
  return list;
}
const NEVER = ['', '0', '1', '5', '25', '50', '200'];

export function sampleMessages(env: { SITE_ENV?: string }, asked: string | null, t: number): { data: SampleData; global: GMsg[]; online: OnlinePerson[] } | null {
  if (env.SITE_ENV !== 'preview' || !asked || !NEVER.includes(asked)) return null;
  const n = Number(asked), rows: InboxRow[] = [], threads: Record<string, DmData | GrpData> = {};
  const add = (i: number, w: Who, request: DmData['request'] = null) => {
    const id = 'example-' + (request ? 'r' : '') + String(i).padStart(3, '0'), key = 'dm:' + id;
    const [body, mine] = i === 0 && !request ? ['Room’s open. ' + w.name.split(' ')[0] + ' out.', false] : request ? ['Hey, found you through World. I’m working on an EP and your drums are exactly what it’s missing. Open to talking?', false] : LINES[i % LINES.length];
    const ago = i === 0 ? 4 * MIN : i < 4 ? i * 23 * MIN : i < 9 ? i * 2 * HOUR : i < 30 ? (i - 7) * DAY * 0.8 : i * DAY * 1.6;
    rows.push({ key, kind: 'dm', id, href: '/messages/' + id, name: w.name, photo: w.photo, handle: w.handle, verified: w.verified, tag: '', preview: previewLine(body, mine), fromMe: mine, at: t - ago, unread: !mine && (i % 4 === 0 || !!request) && i < 40, pinned: !request && i === 2 && n > 5, muted: i === 6, archived: i === 13 });
    threads[key] = { key, kind: 'dm', id, with: w, messages: i === 0 && !request ? talk(t, w) : [{ id: 10, body, mine, at: t - ago, card: body.includes('/sounds/') ? sound : body.includes('/sessions/') ? session('ended') : null }], more: false, canSend: true, closed: '', connected: !request, rel: request ? (i === 1 ? { conn: 'received', connId: 'example-c1', following: false, followsYou: true } : { conn: 'none', connId: '', following: false, followsYou: false }) : null, theirReadAt: i % 2 ? t : 0, readAt: i === 0 ? t - 30 * MIN : 0, request, muted: i === 6, pinned: i === 2 && n > 5, plus: true };
  };
  for (let i = 0; i < n; i++) add(i, person(i));
  if (n >= 5) { add(1, person(203), 'from-them'); add(2, person(217), 'from-them'); }
  if (n >= 25) {
    const w = person(3), key = 'grp:example-g01';
    rows.push({ key, kind: 'grp', id: 'example-g01', href: '/messages/g/example-g01', name: 'The Night Shift', photo: '/images/scenic-cover.jpg', handle: '', verified: false, tag: 'Group', preview: 'Kira: Rehearsal moved to 6', fromMe: false, at: t - 70 * MIN, unread: true, pinned: false, muted: false, archived: false });
    threads[key] = { key, kind: 'grp', id: 'example-g01', room: { name: 'The Night Shift', handle: '', photo: '/images/scenic-cover.jpg', members: 4 }, more: false, admin: true, canSend: true, closed: '', muted: false, pinned: false, plus: true, messages: [
      { id: 1, body: 'Set list is in the folder', at: t - 5 * HOUR, mine: false, by: person(1) }, { id: 2, body: 'Opening with the new one?', at: t - 5 * HOUR + MIN, mine: true, by: person(0) },
      { id: 3, body: 'If the drums are ready', at: t - 72 * MIN, mine: false, by: w }, { id: 4, body: 'Rehearsal moved to 6', at: t - 70 * MIN, mine: false, by: w } ] };
  }
  rows.sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.at ?? 0) - (a.at ?? 0));
  const here = [0, 1, 2, 3, 4, 8].slice(0, Math.min(6, n)).map((i, k) => { const w = person(i); return compose({ pid: '', handle: w.handle, name: w.name, photo: w.photo, verified: w.verified }, { session: k === 0 ? { id: 'example', title: 'Late Night Recording', hosting: true, people: 3, private: false, locked: false } : k === 3 ? { id: '', title: '', hosting: false, people: 0, private: true, locked: false } : null, status: null, listening: null }); });
  const g = person(12);
  return {
    data: { rows, threads, people: Array.from({ length: n ? 12 : 0 }, (_, i) => ({ ...person(230 + i), connected: i < 8 })), plus: true, shares: { sessions: [{ kind: 'session', id: 'example01', href: '/sessions/example01', title: 'Late Night Recording', sub: 'Live now', cover: null, closed: '' }], sounds: [{ kind: 'sound', id: 'a1', href: '/sounds/late-night-a1b2c3d4', title: 'Late Night (rough)', sub: 'Sound', cover: '/images/scenic-cover.jpg', closed: '' }, { kind: 'sound', id: 'a2', href: '/sounds/unheard-a1b2c3d5', title: 'Untitled 4', sub: 'They can’t hear this one yet', cover: null, closed: 'Change who can hear it first.' }], releases: [] } },
    global: [{ id: 1, body: 'Anyone in Atlanta running a session this weekend?', at: t - 12 * MIN, author: g }],
    online: here,
  };
}
