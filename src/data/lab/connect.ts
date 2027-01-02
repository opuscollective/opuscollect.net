/**
 * The people, Sessions and sounds of Home D, Connection Driven (/lab/connect; Bogo 2027-01-02, docs/mobile-first.md).
 * Every one of them is an example; no product page reads this. The pictures are the playground's own
 * (src/assets/lab/posts/SOURCES.md, public/images/placeholders/SOURCES.md) and the waveforms are measured from the files.
 */
import peaks from '@/assets/lab/posts/audio/peaks.json';
import { postsOf, type Post } from './posts';
import { toPost, sized } from './home';
import { postHtml, commentHtml } from '@/lib/feed-html';

interface Img { src: string }
const F = import.meta.glob<Img>('/src/assets/lab/posts/*.webp', { eager: true, import: 'default' });
const S = import.meta.glob<string>('/src/assets/lab/posts/audio/*.mp3', { eager: true, query: '?url', import: 'default' });
const f = (n: string) => F['/src/assets/lab/posts/' + n + '.webp']!.src;
const face = (n: number) => '/images/placeholders/people/' + String(n).padStart(2, '0') + '.jpg';
const ph = (n: string) => '/images/placeholders/' + n + '.jpg';
const PK = peaks as Record<string, { ms: number; peaks: number[] }>;

export interface Snd { id: string; title: string; by: string; src: string; ms: number; peaks: number[]; art: string; kind: string; need?: string; who?: string }
export interface Work { title: string; sub: string; art: string; snd?: Snd; wide?: boolean }
/** `art` of '~beat:seed' is drawn by Opus from the sound's own id (src/lib/sound-art.ts). */
export type NowKind = 'host' | 'in' | 'private' | 'available' | 'doing' | 'listening' | 'online' | 'dnd' | 'off';
export interface Now { k: NowKind; label?: string; s?: string; /** Off: only when they allow it. */ seen?: string }
export type Rel = 'connected' | 'none' | 'sent' | 'received';
export interface Person {
  id: string; name: string; photo: string; v: boolean; role: string; also: string[]; city: string; bio: string; n: [number, number, number]; mutual: string[]; more: number;
  rel: Rel; following: boolean; followsYou: boolean; banner: string; works: Work[]; sounds: Snd[]; credits: [string, string, string, string][]; posts: { art?: string; say?: string; snd?: Snd }[]; now: Now; note?: string; links: string;
}
export interface Room { id: string; title: string; host: string; in: string[]; cap: number; need: string; art: string; seat: 'invited' | 'ask' | 'asked' | 'in' | 'left'; since: string }
export type Amount = 'full' | 'three' | 'new';
export type Mix = 'audio' | 'mixed';

const snd = (id: string, file: string, title: string, by: string, kind: string, art: string, need?: string): Snd => ({ id, title, by, kind, art, need, src: S['/src/assets/lab/posts/audio/' + file + '.mp3']!, ...PK[file]! });
const NIGHT = snd('night', 'swell', 'Night School', 'Imani Cole', 'Rough mix', f('c_night')), KITCHEN = snd('kitchen', 'memo', 'Kitchen take', 'Imani Cole', 'Demo', '~demo:kitchen');
const PORCH = snd('porch', 'house', 'Porch Light', 'Theo Banks', 'Beat · 92 BPM', '~beat:porch-7', 'Open verse'), SLOW = snd('slow', 'kitdrums', 'Slow Exit', 'Theo Banks', 'Beat · 78 BPM', '~beat:slow-exit');
const LATE = snd('late', 'house', 'Late Night, idea 4', 'Dre Halston', 'Beat · 88 BPM', '~beat:late4', 'Needs a vocalist'), GLASS = snd('glass', 'snippet', 'Glass Floor', 'Dre Halston', 'Instrumental', '~instrumental:glass');
const HONEY = snd('honey', 'snippet', 'Honey, Wait', 'Maya Okafor', 'Single', f('c_salt')), STAIRS = snd('stairs', 'memo', 'Stairwell takes', 'Maya Okafor', 'Voice memo', '~voice-memo:stairs');
const DRUMS = snd('drums', 'kitdrums', 'Kitchen drums, dry', 'Marlon Reyes', 'Drum loop · 92 BPM', '~drum-loop:kitchen', 'Take what you like'), TROUBLE = snd('trouble', 'house', 'Carousel', 'Sol Avery', 'From Good Trouble', f('c_oil'));
const BRIDGE = snd('bridge', 'memo', 'Bridge, first take', 'Ada Quinn', 'Demo', '~open-verse:bridge', 'Needs a second voice');

type Seed = Partial<Person> & Pick<Person, 'id' | 'name' | 'photo' | 'role' | 'now'>;
const person = (p: Seed): Person => ({ v: false, also: [], city: 'Birmingham, Alabama', bio: '', n: [6, 120, 38], mutual: ['theo', 'imani'], more: 1, rel: 'connected', following: false, followsYou: false, banner: ph('songwriter'), works: [], sounds: [], credits: [], posts: [], links: '', ...p });

const MAIN: Person[] = [
  person({ id: 'dre', name: 'Dre Halston', photo: f('p-dre'), v: true, role: 'Producer', also: ['Mixing Engineer'], bio: 'Warm low end, slow drums. I keep the room open late on purpose.', n: [24, 1840, 86], mutual: ['imani', 'theo', 'maya'], more: 9, following: true, followsYou: true, banner: f('desk'), now: { k: 'host', s: 'late' },
    works: [{ title: 'Glass Floor', sub: 'Single · 2026', art: '~instrumental:glass', snd: GLASS }, { title: 'Night School', sub: 'Produced · 2026', art: f('c_night'), snd: NIGHT }, { title: 'After Hours', sub: 'EP · 2025', art: '~sound-pack:after' }, { title: 'The Long Room', sub: 'Album · 2024', art: '~loop:longroom' }],
    sounds: [LATE, GLASS], credits: [['Night School', 'Imani Cole', 'Producer', f('c_night')], ['Good Trouble', 'Sol Avery', 'Producer, Mixing', f('c_oil')], ['Salt', 'Ada Quinn', 'Additional production', f('c_salt')]], posts: [{ snd: LATE }, { say: 'The low end is a person. Let it talk.' }, { art: f('desk') }, { snd: GLASS }, { art: f('onelamp') }, { say: 'Room is open until two.' }] }),
  person({ id: 'maya', name: 'Maya Okafor', photo: face(29), role: 'Recording Artist', also: ['Songwriter'], city: 'Atlanta, Georgia', bio: 'Soul, mostly. I write in stairwells because they tell the truth.', n: [9, 2310, 64], mutual: ['dre', 'imani'], more: 4, following: true, banner: f('haze'), now: { k: 'available', label: 'Available to collaborate' }, note: 'Free until ten. Bring me something slow.',
    works: [{ title: 'Honey, Wait', sub: 'Single · 2026', art: f('c_salt'), snd: HONEY }, { title: 'Stairwell', sub: 'EP · 2025', art: '~acapella:stairwell' }], sounds: [HONEY, STAIRS], credits: [['Night School', 'Imani Cole', 'Background vocals', f('c_night')], ['After Hours', 'Dre Halston', 'Featured artist', '~sound-pack:after']], posts: [{ snd: STAIRS }, { art: f('haze') }, { say: 'I don’t need it perfect. I need it at 2am.' }, { snd: HONEY }] }),
  person({ id: 'theo', name: 'Theo Banks', photo: f('p-theo'), v: true, role: 'Music Producer', also: ['Mixing Engineer'], bio: 'Turn the vocal up. No, more than that.', n: [31, 920, 112], mutual: ['dre', 'imani', 'sol'], more: 12, followsYou: true, banner: ph('mixing-engineer'), now: { k: 'doing', label: 'Producing' }, note: 'Third version of the same eight bars.',
    works: [{ title: 'Porch Light', sub: 'Beat · 92 BPM', art: '~beat:porch-7', snd: PORCH }, { title: 'Slow Exit', sub: 'Beat · 78 BPM', art: '~beat:slow-exit', snd: SLOW }, { title: 'Good Trouble', sub: 'Mixed · 2026', art: f('c_oil'), snd: TROUBLE }], sounds: [PORCH, SLOW], credits: [['Good Trouble', 'Sol Avery', 'Mixing Engineer', f('c_oil')], ['Honey, Wait', 'Maya Okafor', 'Producer', f('c_salt')]], posts: [{ snd: PORCH }, { say: 'Play it on the worst speaker you own.' }, { art: f('onelamp') }, { snd: SLOW }] }),
  person({ id: 'imani', name: 'Imani Cole', photo: f('p-imani'), v: true, role: 'Vocalist', also: ['Songwriter'], bio: 'First takes. Kitchens. The breath before the line.', n: [14, 4120, 97], mutual: ['dre', 'maya', 'theo'], more: 11, following: true, followsYou: true, banner: ph('vocalist'), now: { k: 'off', seen: 'Active 2 hours ago' },
    works: [{ title: 'Night School', sub: 'Single · 2026', art: f('c_night'), snd: NIGHT }, { title: 'Kitchen take', sub: 'Demo', art: '~demo:kitchen', snd: KITCHEN }], sounds: [NIGHT, KITCHEN], credits: [['Good Trouble', 'Sol Avery', 'Vocals', f('c_oil')], ['The Long Room', 'Dre Halston', 'Vocals, writing', '~loop:longroom']], posts: [{ snd: KITCHEN }, { snd: NIGHT }, { art: f('p-imani') }, { say: 'Do not re-record it.' }] }),
  person({ id: 'marlon', name: 'Marlon Reyes', photo: f('p-marlon'), role: 'Drummer', bio: 'Ghost notes are the whole job.', n: [18, 640, 71], banner: f('duo'), now: { k: 'host', s: 'swap' }, works: [{ title: 'Kitchen drums, dry', sub: 'Drum loop', art: '~drum-loop:kitchen', snd: DRUMS }], sounds: [DRUMS], credits: [['Good Trouble', 'Sol Avery', 'Drums', f('c_oil')]], posts: [{ snd: DRUMS }, { say: 'Ghost notes are the whole job.' }, { art: f('duo') }] }),
  person({ id: 'sol', name: 'Sol Avery', photo: f('p-sol'), role: 'Recording Artist', city: 'Nashville, Tennessee', bio: 'Four songs, one summer, no skips.', n: [11, 5300, 58], following: true, banner: f('stage'), now: { k: 'in', s: 'late' }, works: [{ title: 'Good Trouble', sub: 'EP · 2026', art: f('c_oil'), snd: TROUBLE }], sounds: [TROUBLE], credits: [['Night School', 'Imani Cole', 'Writing', f('c_night')]], posts: [{ snd: TROUBLE }, { art: f('haze') }, { art: f('stage') }, { art: f('duo') }] }),
  person({ id: 'noa', name: 'Noa Calder', photo: f('p-noa'), role: 'Photographer', bio: 'People ask what camera. Ask what time.', n: [42, 3150, 49], following: true, banner: f('ridge'), now: { k: 'doing', label: 'Editing' }, works: [{ title: 'The last hour', sub: 'Series · 2026', art: f('red'), wide: true }, { title: 'Before six', sub: 'Series · 2026', art: f('desert') }, { title: 'Dust', sub: 'Series · 2025', art: f('sun') }], credits: [['Good Trouble', 'Sol Avery', 'Photography', f('c_oil')]], posts: [{ art: f('red') }, { art: f('sun') }, { art: f('road') }, { art: f('ridge') }, { art: f('desert') }, { say: '4:40. That is the whole trick.' }] }),
  person({ id: 'jonah', name: 'Jonah Reed', photo: f('p-jonah'), role: 'Filmmaker', bio: 'Small stories, one location, two takes.', n: [7, 1180, 33], banner: f('cinema'), now: { k: 'dnd', label: 'Writing' }, works: [{ title: 'Last Showing', sub: 'Short film · 4 min · 2026', art: f('cinema'), wide: true }, { title: 'Opening shot', sub: 'Stills · 2026', art: f('desert') }], credits: [['Good Trouble', 'Sol Avery', 'Music video', f('c_oil')]], posts: [{ art: f('cinema') }, { art: f('desert') }, { say: 'The cinema closed the week after.' }] }),
  person({ id: 'ines', name: 'Ines Carter', photo: f('p-ines'), role: 'Dancer', bio: 'Nine seconds of this took nine weeks.', n: [5, 890, 27], rel: 'none', banner: f('dance'), now: { k: 'online' }, works: [{ title: 'Count', sub: 'Performance · 2026', art: f('dance'), wide: true }], posts: [{ art: f('dance') }, { art: f('yellow2') }] }),
  person({ id: 'ada', name: 'Ada Quinn', photo: f('p-ada'), role: 'Songwriter', also: ['Recording Artist'], bio: 'Go back to your first take.', n: [16, 2040, 61], rel: 'none', mutual: ['imani', 'theo', 'dre'], more: 3, banner: f('room'), now: { k: 'online' }, works: [{ title: 'Salt', sub: 'Album · 2025', art: f('c_salt'), snd: HONEY }], sounds: [BRIDGE], credits: [['Night School', 'Imani Cole', 'Songwriter', f('c_night')]], posts: [{ say: 'It was the first line I ever wrote for it.' }, { snd: BRIDGE }, { art: f('room') }] }),
  person({ id: 'wren', name: 'Wren Abara', photo: face(34), role: 'Cover Designer', bio: 'Paint, water, a hair dryer.', n: [22, 760, 40], rel: 'received', mutual: ['sol', 'noa'], more: 2, banner: f('mural'), now: { k: 'online' }, note: 'I made the Good Trouble cover. I’d like to make yours.', works: [{ title: 'Good Trouble', sub: 'Cover · 2026', art: f('c_oil') }, { title: 'Salt', sub: 'Cover · 2025', art: f('c_salt') }], credits: [['Good Trouble', 'Sol Avery', 'Artwork', f('c_oil')], ['Salt', 'Ada Quinn', 'Artwork', f('c_salt')]], posts: [{ art: f('c_oil') }, { art: f('mural') }, { art: f('c_salt') }] }),
];
const ROLES = ['Producer', 'Vocalist', 'Songwriter', 'Guitarist', 'DJ', 'Mixing Engineer', 'Videographer'];
const more: [string, number, Now][] = [['Kira Bell', 4, { k: 'doing', label: 'Mixing' }], ['Eli Brooks', 8, { k: 'available', label: 'Available to collaborate' }], ['Ana Reyes', 22, { k: 'doing', label: 'Finishing the EP' }], ['Sam Whitfield', 3, { k: 'private' }], ['Priya Nair', 11, { k: 'online' }], ['Alexandria Montgomery-Whitfield', 0, { k: 'doing', label: 'Recording' }], ['Felix Amari', 33, { k: 'listening', label: 'Listening' }], ['Cora James', 18, { k: 'online' }],
  ['Kofi Mensah', 24, { k: 'off', seen: 'Active 20 minutes ago' }], ['Hana Ito', 14, { k: 'off', seen: 'Active an hour ago' }], ['Luca Conti', 28, { k: 'off', seen: 'Active 5 hours ago' }], ['Nia Fox', 31, { k: 'off' }], ['Cal Rivers', 38, { k: 'off', seen: 'Last seen 2 days ago' }], ['Zuri Hale', 36, { k: 'off' }], ['Omar Reyes', 32, { k: 'off' }], ['Joss Kane', 30, { k: 'off' }]];
const EXTRA = more.map(([name, n, now], i) => person({ id: 'x' + i, name, photo: n ? face(n) : '', role: ROLES[i % 7]!, now, banner: [ph('songwriter'), ph('dj'), f('room'), f('onelamp')][i % 4]!, n: [3 + i, 90 + i * 31, 20 + i * 3] }));

const ROOMS: Room[] = [
  { id: 'late', title: 'Late Night Recording', host: 'dre', in: ['dre', 'sol', 'x3'], cap: 6, need: 'a vocalist', art: f('onelamp'), seat: 'ask', since: '40 minutes in' },
  { id: 'swap', title: 'Beat swap', host: 'marlon', in: ['marlon', 'x2'], cap: 8, need: 'producers', art: ph('producer'), seat: 'invited', since: '12 minutes in' },
  { id: 'hook', title: 'Finish this hook', host: 'ada', in: ['ada', 'x4', 'x7', 'x1'], cap: 5, need: 'a second voice', art: f('room'), seat: 'ask', since: 'An hour in' },
];
export interface Cont { id: string; what: string; title: string; sub: string; art: string; snd?: Snd; room?: string; person?: string }
export interface World { me: { name: string; photo: string; city: string }; people: Person[]; rooms: Room[]; cont: Cont[]; needs: Snd[]; meet: string[]; near: { title: string; sub: string; art: string; person?: string }[]; amount: Amount; mix: Mix }

export function worldOf(amount: Amount, mix: Mix): World {
  const people = [...MAIN, ...EXTRA].map((p) => ({ ...p }));
  if (amount !== 'full') for (const p of people) { const keep = amount === 'three' && ['maya', 'theo', 'imani'].includes(p.id); if (!keep) { p.rel = p.id === 'wren' && amount === 'three' ? 'received' : 'none'; p.following = false; } if (amount === 'new') { p.mutual = []; p.more = 0; p.following = false; } else if (amount === 'three') { p.mutual = p.mutual.filter((m) => ['maya', 'theo', 'imani'].includes(m)); p.more = 0; } }
  const rooms = ROOMS.filter((r) => amount === 'full' || r.id === 'late').map((r) => ({ ...r, seat: amount === 'full' ? r.seat : 'ask' as const }));
  const cont: Cont[] = amount === 'new' ? [] : [
    { id: 'c1', what: 'Keep listening', title: 'Porch Light', sub: 'Theo Banks', art: '~beat:porch-7', snd: PORCH },
    { id: 'c2', what: 'Your draft', title: 'Untitled idea', sub: 'Recorded yesterday', art: '~voice-memo:mine' },
    ...(amount === 'full' ? [{ id: 'c3', what: 'You made this together', title: 'Hook, take 2', sub: 'With Maya, Tuesday', art: '~open-verse:hook', person: 'maya' }] : []),
  ];
  const needs = [PORCH, LATE, BRIDGE].map((s, i) => ({ ...s, who: ['theo', 'dre', 'ada'][i]! }));
  const meet = amount === 'full' ? ['ada', 'ines'] : amount === 'three' ? ['dre', 'ada', 'marlon'] : ['dre', 'imani', 'theo', 'maya', 'ada', 'marlon'];
  return { me: { name: 'Bogo', photo: '/images/bogo-lookaway.jpg', city: 'Birmingham' }, people, rooms, cont, needs, meet, amount, mix,
    near: [{ title: 'Red Door Room', sub: 'Studio · Open now', art: f('room') }, mix === 'audio' ? { title: 'Marlon Reyes', sub: 'Drummer', art: f('p-marlon'), person: 'marlon' } : { title: 'Ines Carter', sub: 'Dancer · New here', art: f('p-ines'), person: 'ines' }] };
}
const AUDIO = ['kitchen', 'bridge', 'trouble', 'nightschool', 'drums', 'ghost', 'vocal'], MIXED = ['hour', 'kitchen', 'dance', 'bridge', 'trouble', 'desert', 'drums', 'crowd'], FOLLOWED = ['kitchen', 'hour', 'trouble', 'nightschool', 'crowd'];
/** The posts, drawn by the product's own functions, and their comments for the sheet. */
export function postsFor(amount: Amount, mix: Mix, t: number) {
  const all = postsOf('home', 'full', false), pick = (ids: string[]) => ids.map((id) => all.find((p) => p.id === id)!).filter(Boolean);
  const list = pick(mix === 'audio' ? AUDIO : MIXED).slice(0, amount === 'full' ? 9 : amount === 'three' ? 4 : 3);
  const html = (p: Post) => { const post = toPost(p, t); if (amount === 'new') post.following = false; return sized(postHtml({ key: p.id, post, via: null, viaMine: false, why: '' }, t), p); };
  const talk = Object.fromEntries(list.map((p) => [p.id, p.answers.map((a, i) => { const moment = p.sound && a.at ? Math.round(a.at * p.sound.ms) : null; return { id: p.id + i, parent: null, moment, html: commentHtml({ id: p.id + i, parent: null, body: a.text, at: t - (i + 1) * 3_600_000, moment, by: { handle: a.by.handle, name: a.by.name, photo: a.by.photo, verified: !!a.by.verified }, mine: false, canRemove: false }, t) }; })]));
  return { forYou: list.map(html), following: amount === 'new' ? [] : list.filter((p) => FOLLOWED.includes(p.id)).map(html), talk };
}
