/**
 * What the second round of Explore (/lab/explore?x=d|e|f) shows. Never read by a product page.
 * Real: three releases from Opus Collective's own catalogue, with their own artists and covers. The member looking is Bogo.
 * Example: every other person and everything they made (src/assets/lab/explore/SOURCES.md). The page says so.
 *
 * It is cast the way members really arrive: selfies, two logos, two pictures of 64 and 90 pixels, four people with no
 * picture, phone photographs of a desk, sounds with no cover, people who only write, people with nothing up yet.
 *   full    a community at work: one live Session and three releases stand among everything else
 *   still   the same people, with nobody live, nothing released and nothing coming up
 *   early   eleven people and what they have managed to put up so far
 */
import { CATALOGUE, labDocs } from './explore';
import { bySpecialty, roleLabel, type XPage, type XPerson, type XSession, type XSound } from '@/lib/explore';
import { stateName, type XDoc } from '@/lib/explore-search';
import type { Maker, Medium, Piece, Shot } from '@/lib/explore-pieces';
import { kindLabel } from '@/lib/sounds';
import { needLabel } from '@/lib/demos';
import { unpackPeaks } from '@/lib/sound';
import old from '@/assets/lab/audio/peaks.json';
import fresh from '@/assets/lab/explore/audio/peaks.json';
import studio from '@/assets/lab/explore/studio.webp';
import theoPic from '@/assets/lab/explore/theo.webp';
import marlonPic from '@/assets/lab/explore/marlon.webp';
import jonahPic from '@/assets/lab/explore/jonah.webp';
import solPic from '@/assets/lab/explore/sol.webp';
import imaniPic from '@/assets/lab/explore/imani.webp';

export type State = 'full' | 'still' | 'early';
interface Img { src: string; width: number; height: number }
const FILES = import.meta.glob<Img>('/src/assets/lab/explore/round2/*.webp', { eager: true, import: 'default' });
const SOUNDS = import.meta.glob<string>(['/src/assets/lab/explore/audio/*.mp3', '/src/assets/lab/audio/*.mp3'], { eager: true, query: '?url', import: 'default' });
const file = (n: string) => FILES['/src/assets/lab/explore/round2/' + n + '.webp']!;
const shot = (n: string, alt: string): Shot => { const f = file(n); return { src: f.src, w: f.width, h: f.height, alt }; };
export const img = (f: Img, alt: string): Shot => ({ src: f.src, w: f.width, h: f.height, alt });

export const DAY = 86_400_000, T = Date.UTC(2026, 11, 28);
const REGION: Record<string, string> = { Birmingham: 'AL', Atlanta: 'GA', Nashville: 'TN', Chicago: 'IL', Seattle: 'WA', 'Los Angeles': 'CA', 'New York': 'NY' };
export const who = (handle: string, name: string, roleKey: string, city: string, photo: string | null, bio: string, o: Partial<Maker> = {}): Maker => ({ handle, name, href: '/' + handle, photo, role: roleLabel(roleKey), roleKey, city, bio, genres: [], verified: false, tie: 'none', follows: false, through: [], at: T - 90 * DAY, ...o });
export const W = {
  noa: who('noa', 'Noa Calder', 'photographer', 'Seattle', file('f_noa').src, 'People, mostly outside, mostly late in the day.', { through: ['Ada'] }),
  dre: who('dre', 'Dre Halston', 'producer', 'Birmingham', null, 'Drums first.', { genres: ['Hip-Hop', 'R&B'] }),
  ada: who('ada', 'Ada Quinn', 'songwriter', 'Nashville', file('f_june').src, 'I write the second verse too.', { genres: ['Pop', 'R&B'], through: ['Theo', 'Imani', 'Sol'] }),
  theo: who('theo', 'Theo Banks', 'mixing-engineer', 'Nashville', theoPic.src, 'Mixing in a room with one window.', { genres: ['Pop', 'R&B'], through: ['Ada'], verified: true }),
  imani: who('imani', 'Imani Cole', 'vocalist', 'Atlanta', imaniPic.src, 'Soul, harmonies, long phone calls.', { genres: ['Soul', 'R&B'] }),
  wren: who('wren', 'Wren Abara', 'album-cover-designer', 'Chicago', file('l_wren').src, 'Covers and type.', { through: ['Imani', 'Sol'] }),
  jonah: who('jonah', 'Jonah Reed', 'filmmaker', 'Los Angeles', jonahPic.src, 'Short films and long takes.', { at: T - 11 * DAY }),
  marlon: who('marlon', 'Marlon Reyes', 'drummer', 'Birmingham', marlonPic.src, 'Drums, percussion, kitchen tables.', { genres: ['Hip-Hop'], through: ['Dre'] }),
  june: who('june', 'June Okafor', 'concert-photographer', 'Atlanta', null, 'Front of house, no flash.', { through: ['Imani'] }),
  priya: who('priya', 'Priya Nand', 'stylist', 'New York', file('f_priya').src, 'Colour before anything.', {}),
  cass: who('cass', 'Cass Whitlock', 'creative-director', 'New York', file('f_cass').src, 'I help records look like themselves.', { through: ['Wren', 'Priya'] }),
  sol: who('sol', 'Sol Avery', 'recording-artist', 'Los Angeles', solPic.src, 'House, mostly.', { genres: ['House'] }),
  teo: who('teo', 'Teo Brandt', 'film-composer', 'Chicago', file('f_teo').src, 'Slow music for pictures.', { genres: ['Ambient'], at: T - 6 * DAY }),
  ines: who('ines', 'Ines Carter', 'singer-songwriter', 'Birmingham', file('f_ines').src, '', { genres: ['Folk'], at: T - 3 * DAY }),
  eli: who('eli', 'Eli Marsh', 'mastering-engineer', 'Nashville', file('f_eli').src, 'The last pair of ears.', { through: ['Theo'] }),
  slow: who('slow-hours', 'Slow Hours', 'curator', 'Chicago', file('l_slow').src, 'A listening night, once a month.', {}),
  mae: who('mae', 'Mae Lindqvist', 'makeup-artist', 'Atlanta', file('f_mae').src, '', { at: T - 9 * DAY }),
  kit: who('kit', 'Kit Moreno', 'dj', 'Chicago', null, '', { genres: ['House'], through: ['Sol'] }),
  rosa: who('rosa', 'Rosa Venn', 'lyricist', 'Birmingham', null, '', { at: T - 2 * DAY }),
  owen: who('owen', 'Owen Pike', 'guitarist', 'Atlanta', null, '', { at: T - 5 * DAY }),
};
export type Who = keyof typeof W;

const O = old as Record<string, { duration: number; peaks: string }>, N = fresh as Record<string, { ms: number; peaks: number[] }>;
const heard = (k: string): { src: string; ms: number; peaks: number[] } => {
  if (N[k]) return { src: SOUNDS['/src/assets/lab/explore/audio/' + k + '.mp3']!, ...N[k]! };
  const p = unpackPeaks(O[k]!.peaks), top = Math.max(...p.rms, 0.01);
  return { src: SOUNDS['/src/assets/lab/audio/' + k + '.mp3']!, ms: Math.round(O[k]!.duration * 1000), peaks: Array.from({ length: 160 }, (_, i) => Math.round((Math.max(...[...p.rms.slice(Math.floor((i * p.n) / 160), Math.floor(((i + 1) * p.n) / 160))]) / top) * 100)) };
};
export const base = (id: string, medium: Medium, w: Who, days: number, o: Partial<Piece>): Piece => ({ id: 'ex-' + id, href: '/p/ex-' + id, medium, by: W[w], title: '', body: '', shots: [], at: T - days * DAY, genres: [], ...o });
export const words = (id: string, w: Who, days: number, body: string, o: Partial<Piece> = {}) => base(id, 'words', w, days, { body, ...o });
export const photo = (id: string, w: Who, days: number, shots: Shot[], title = '', body = '') => base(id, 'photo', w, days, { shots, title, body });
export const sound = (id: string, w: Who, days: number, audio: string, title: string, kind: string, o: { bpm?: number; mkey?: string; genre?: string; needs?: string[]; cover?: Shot; body?: string } = {}): Piece => {
  const m = heard(audio), k = o.needs ?? [];
  const s: XSound & { kindKey: string; needKeys: string[] } = { id: 'ex-' + id, href: '/sounds/ex-' + id, title, by: W[w].name, byHref: W[w].href, kind: kindLabel(kind), kindKey: kind, cover: o.cover?.src ?? '', drawn: false, ...m, bpm: o.bpm ?? null, mkey: o.mkey ?? '', genre: o.genre ?? '', needs: k.map(needLabel).filter(Boolean), needKeys: k, saved: false };
  return base(id, 'sound', w, days, { href: s.href, title, body: o.body ?? '', sound: s, shots: o.cover ? [o.cover] : [], genres: o.genre ? [o.genre] : [] });
};
const night = shot('c_night', 'Cover of Night School by Imani Cole'), salt = shot('c_salt', 'Cover of salt by Ada Quinn'), oil = shot('c_oil', 'Cover of Good Trouble by Sol Avery');

export const ALL: Piece[] = [
  photo('red', 'noa', 41, [shot('red', 'A woman with red hair against a red wall'), shot('sun', 'A woman laughing in dusty sunlight'), shot('road', 'A woman standing on an empty forest road')], 'The last hour', 'One friend, one afternoon, no plan. We stopped when the light did.'),
  sound('tape', 'dre', 9, 'drive', 'Tape Season', 'beat', { bpm: 104, mkey: 'A minor', genre: 'Hip-Hop', needs: ['vocals'], body: 'Made this on a borrowed sampler. It wants a voice.' }),
  words('bridge', 'ada', 2, 'Finished the bridge at 3am. It was the first line I ever wrote for it. Go back to your first take.'),
  base('night-art', 'art', 'wren', 60, { shots: [night], title: 'Night School', body: 'Cover for Imani Cole. The corridor is real, the light is not.', href: '/r/ex-night' }),
  base('cinema', 'film', 'jonah', 8, { shots: [shot('cinema', 'A cinema front at night, lit pink')], title: 'Last Showing', body: 'Four minutes, one location, two takes. The cinema closed the week after.' }),
  sound('kitchen', 'imani', 5, 'memo', 'Kitchen take', 'demo', { mkey: 'C minor', genre: 'Soul', needs: ['production'], body: 'Phone on the counter. You can hear the fridge.' }),
  photo('stage', 'june', 77, [shot('stage', 'A guitarist on a dark stage'), shot('haze', 'A crowd in front of stage lights')], 'Third song, no flash', 'You get three songs in the pit. This was the last frame of the last one.'),
  base('night-mix', 'work', 'theo', 60, { shots: [night], title: 'Night School', part: 'Mixed', body: 'Imani Cole. Mixed over four nights with the vocal up and everything else in the way of nothing.', href: '/r/ex-night', genres: ['Soul', 'R&B'] }),
  words('hands', 'marlon', 1, 'Ghost notes are the whole job.'),
  photo('yellow', 'priya', 23, [shot('yellow', 'A model in yellow on a sea wall'), shot('teal', 'A model in a red shirt against a teal sky'), shot('stripe', 'A model in striped trousers against a green wall')], 'One colour each', 'Three looks, three thrift shops, one afternoon each.'),
  photo('desk', 'dre', 4, [shot('desk', 'Synthesizers and headphones on a studio desk')], '', 'Everything I own that makes a noise.'),
  sound('swell', 'teo', 6, 'swell', 'For a scene with no words', 'demo', { mkey: 'D minor', genre: 'Ambient', body: 'Looking for a film that needs this.' }),
  words('piano', 'imani', 12, 'Looking for a room in Atlanta with a real piano. Not a plugin. A piano.'),
  base('salt-art', 'art', 'wren', 120, { shots: [salt], title: 'salt', body: 'Cover for Ada Quinn. She asked for “nothing, but on purpose”.', href: '/r/ex-salt' }),
  photo('road', 'jonah', 31, [shot('desert', 'An empty road through red hills')], '', 'Location scouting. This is the opening shot now.'),
  sound('drums', 'marlon', 3, 'kitdrums', 'Kitchen drums, dry', 'drums', { bpm: 92, genre: 'Hip-Hop', body: 'One microphone. Take what you like.' }),
  words('direction', 'cass', 15, 'A cover is not a picture of the music.\nIt is the first ten seconds of it. If I can’t hum your artwork, we are not finished yet.'),
  photo('notes', 'ada', 18, [shot('notes', 'A notebook and a pen on a wooden table')], '', 'Page one of a new one.'),
  base('salt-mix', 'work', 'eli', 120, { shots: [salt], title: 'salt', part: 'Mastered', body: 'Ada Quinn. Mastered quietly, because it is quiet.', href: '/r/ex-salt', genres: ['Pop'] }),
  sound('carousel', 'sol', 7, 'house', 'Carousel', 'remix', { bpm: 124, mkey: 'E minor', genre: 'House', needs: ['production'], cover: oil, body: 'The stems are in here. Do something rude to it.' }),
  photo('palette', 'mae', 9, [shot('palette', 'Makeup laid out on a marble table')], '', 'First kit I ever bought myself.'),
  words('vocal', 'theo', 20, 'Turn the vocal up. No, more than that.'),
  photo('room', 'teo', 5, [shot('room', 'Guitars and a desk by a tall window')], '', 'New room. Bad acoustics, good window.'),
  sound('halo', 'ada', 10, 'snippet', 'Halo, just the chorus', 'demo', { bpm: 88, mkey: 'F major', genre: 'Pop', needs: ['production'], body: 'Eighteen seconds is all there is so far.' }),
  photo('kit', 'marlon', 14, [shot('kit', 'Drumsticks resting on a snare')], '', 'Same sticks since 2019.'),
  base('beam', 'film', 'jonah', 50, { shots: [shot('beam', 'An old projector throwing light')], title: 'Projectionist', body: 'A portrait of a man who has watched every film twice.' }),
  base('duo', 'photo', 'june', 96, { shots: [shot('duo', 'A band under blue stage light')], title: '', body: 'Sound check, forty minutes before doors.' }),
  words('night', 'slow', 11, 'Twelve people, one record, both sides, phones in a bowl by the door. Next one is in January.'),
  photo('rack', 'priya', 55, [shot('rack', 'White clothes on a rail'), shot('knit', 'A knitted poncho on a hanger')], '', 'Everything in one tone. Harder than it looks.'),
  sound('low', 'dre', 26, 'low', 'Lowlight', 'beat', { bpm: 64, mkey: 'D minor', genre: 'R&B', body: 'Slow one.' }),
  photo('ridge', 'noa', 70, [shot('ridge', 'A photographer on a ridge above clouds')], '', 'Woke up at four for this. Worth it, never again.'),
  words('first', 'ines', 1, 'hi, I’m new. I write sad songs on a loud guitar'),
  base('trouble-art', 'art', 'wren', 30, { shots: [oil], title: 'Good Trouble', body: 'Cover for Sol Avery. Paint, water, a hair dryer.', href: '/r/ex-trouble' }),
  photo('piano', 'imani', 33, [shot('piano', 'The keys of an old upright piano')], '', 'Found one. It’s out of tune and I love it.'),
  sound('scenic', 'sol', 44, 'bright', 'Sunday, faster', 'demo', { bpm: 118, mkey: 'A minor', genre: 'House', body: 'Wrote it on the way home.' }),
  words('light', 'noa', 28, 'People ask what camera. Ask what time.'),
  base('harbor', 'place', 'eli', 200, { shots: [img(studio, 'A studio control room')], title: 'Harbor Room', body: 'Recording and mixing in Seattle.', href: '/studios/ex-harbor', by: { ...W.eli, handle: 'harbor', name: 'Harbor Room', href: '/studios/ex-harbor', photo: null, role: 'Studio', roleKey: 'studio', city: 'Seattle', through: [], bio: 'Recording, mixing' } }),
];
export const ROOM: XSession = { id: 'ex-late', href: '/sessions/ex-late', title: 'Drums and nothing else', host: { name: 'Marlon Reyes', href: '/marlon', photo: marlonPic.src }, city: '', remote: true, lookingFor: 'anyone with a loop', live: true, startAt: T, when: 'Now', spots: 6, left: 3, faces: [marlonPic.src, solPic.src, theoPic.src], seat: 'none' };
/** Real releases. Their artists are named as the catalogue names them; whether they are members is not claimed. */
export const RELEASES: Piece[] = ['luciaism', 'dream', 'grace'].map((k, i) => { const r = CATALOGUE.find((x) => x.id === 'ex-' + k)!; return { ...base('rel-' + k, 'work', 'sol', 3 + i, {}), id: r.id, href: r.href, title: r.title, release: true, shots: [{ src: r.cover!, w: 520, h: 520, alt: 'Cover of ' + r.title }], by: { ...who(k, r.artist, 'recording-artist', '', null, ''), href: r.href } }; });

export const EARLY = ['dre', 'ada', 'marlon', 'teo', 'ines', 'wren', 'mae', 'imani', 'rosa', 'owen', 'kit'] as Who[], UP = ['tape', 'desk', 'bridge', 'notes', 'hands', 'drums', 'swell', 'room', 'first', 'night-art', 'salt-art', 'palette', 'kitchen', 'piano'];
/** Round two's own people: round three adds to W. */
const OWN = Object.values(W);
export function labSet(state: State): { pieces: Piece[]; people: Maker[] } {
  if (state === 'early') { const only = (m: Maker): Maker => ({ ...m, through: m.through.filter((n) => EARLY.some((h) => W[h].name.startsWith(n))).slice(0, 1) }); return { pieces: ALL.filter((p) => UP.includes(p.id.slice(3)) && EARLY.some((h) => W[h].handle === p.by.handle)).map((p) => ({ ...p, by: only(p.by) })), people: EARLY.map((h) => only(W[h])) }; }
  return { pieces: state === 'full' ? [...ALL, ...RELEASES, base('live', 'room', 'marlon', 0, { title: ROOM.title, href: ROOM.href, room: ROOM, genres: ['Hip-Hop'] })] : ALL, people: OWN };
}
export const LAB_ME = { roles: ['recording-artist'], genres: ['Hip-Hop', 'R&B'], city: 'Birmingham', seeks: [] };
export const LAB_T = T;

/** The same people and pieces as the page object the search half of Explore reads. */
export function labPage2(state: State): XPage {
  const { pieces, people } = labSet(state), snd = pieces.flatMap((p) => (p.sound ? [p.sound] : []));
  const ppl = people.map((m): XPerson => ({ pid: 'ex-' + m.handle, name: m.name, handle: m.handle, href: m.href, photo: m.photo, role: m.role, roleKey: m.roleKey, city: m.city, region: stateName(REGION[m.city] ?? ''), genres: m.genres, verified: m.verified, why: '', tie: m.tie, follows: false, mutual: m.through.length, hire: null, works: [], sound: snd.find((s) => s.by === m.name) ?? null, live: null }));
  return { me: { uid: 'lab', first: 'Bogo', city: 'Birmingham' }, people: ppl, live: state === 'full' ? [ROOM] : [], soon: [], releases: state === 'full' ? CATALOGUE.filter((w) => w.artist !== 'Bogo') : [], sounds: snd, posts: pieces.filter((p) => p.medium === 'words' || p.medium === 'photo').map((p) => ({ id: p.id, href: p.href, body: p.body, pic: p.shots[0]?.src ?? null, at: p.at, by: { name: p.by.name, href: p.by.href, photo: p.by.photo } })), offers: [], studios: state === 'early' ? [] : [{ href: '/studios/ex-harbor', name: 'Harbor Room', city: 'Seattle', photo: studio.src, line: 'Recording, mixing' }], disciplines: bySpecialty(ppl), around: null };
}
export const labDocs2 = (state: State): XDoc[] => labDocs(labPage2(state), state === 'full');
