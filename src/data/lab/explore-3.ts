/**
 * What the third round of Explore (/lab/explore?x=g|h|i) shows. Never read by a product page; the page says "Example".
 * Everything in explore-pieces.ts, and what was missing from it: painters, a type designer, a choreographer, a poet, a
 * lighting designer; and the way work really arrives (a lyric in a phone's notes, a shaky video still from a gig, a
 * screenshot, a flyer made in a hurry, a crooked selfie, a storyboard under a lamp, one-line thoughts in lower case).
 *   full    a community at work, with one live Session and three real releases among everything else
 *   plain   no photograph, no film, no release and no Session: only drawings, sound and words
 *   early   fourteen people and what they have put up so far
 */
import { ALL, base, DAY, EARLY, LAB_ME, LAB_T as T, labPage2, photo, RELEASES, ROOM, sound, W, who, words, type Who } from './explore-pieces';
import { labDocs } from './explore';
import { bySpecialty, type XPage, type XPerson } from '@/lib/explore';
import type { Edit, Piece3 } from '@/lib/explore-3';
import type { Maker, Shot } from '@/lib/explore-pieces';
import TONES from './explore-3-tones.json';
import dreP from '@/assets/lab/explore/dre.webp';
import lenaP from '@/assets/lab/explore/lena.webp';

export type State3 = 'full' | 'plain' | 'early';
const FILES = import.meta.glob<{ src: string; width: number; height: number }>('/src/assets/lab/explore/round3/*.webp', { eager: true, import: 'default' });
const shot = (n: string, alt: string): Shot => { const f = FILES['/src/assets/lab/explore/round3/' + n + '.webp']!; return { src: f.src, w: f.width, h: f.height, alt }; };

// The ones who are not musicians. They stand in the same table, so `photo('dance', 'bex', ...)` reads like the rest.
const N = {
  bex: who('bex', 'Bex Adeyemi', 'choreographer', 'New York', lenaP.src, 'I count in nines.', { through: ['Cass'] }),
  ruth: who('ruth', 'Ruth Amadi', 'painter', 'Atlanta', null, 'Oil, mostly. Loud, mostly.', { through: ['Imani'] }),
  tomas: who('tomas', 'Tomás Vale', 'type-designer', 'Chicago', null, 'Drawing letters until they stop arguing.', { through: ['Wren'] }),
  hana: who('hana', 'Hana Ito', 'illustrator', 'Seattle', shot('figures', '').src, 'Flat colour, big shapes.', {}),
  leo: who('leo', 'Leo Fontaine', 'textile-designer', 'Nashville', null, 'Prints you can wear.', { at: T - 8 * DAY }),
  omar: who('omar', 'Omar Haddad', 'lighting-designer', 'Chicago', dreP.src, 'Mostly darkness, on purpose.', { through: ['June'] }),
  nell: who('nell', 'Nell Gray', 'poet', 'Birmingham', null, '', { at: T - 4 * DAY }),
  vic: who('vic', 'Vic Sorrel', 'storyboard-artist', 'Los Angeles', null, 'I draw the film before you ruin it.', { through: ['Jonah'] }),
  kez: who('kez', 'Kez Obi', 'muralist', 'Atlanta', null, 'Walls.', {}),
  juno: who('juno', 'Juno Park', 'music-video-director', 'Los Angeles', shot('slate', '').src, 'Small crews, long nights.', { through: ['Sol', 'Jonah'] }),
};
Object.assign(W, N);
const w = (k: keyof typeof N | Who) => k as Who, say = (k: keyof typeof N | Who, body: string) => ({ by: (W as Record<string, Maker>)[k]!, body });
const art = (id: string, k: keyof typeof N | Who, days: number, s: Shot, title: string, body: string, more: Partial<Piece3> = {}): Piece3 => ({ ...base(id, 'art', w(k), days, { shots: [s], title, body }), ...more });
const plus = (p: Piece3, more: Partial<Piece3>): Piece3 => ({ ...p, ...more });

const NEW: Piece3[] = [
  plus(words('ask-vocal', 'theo', 1, 'What do you do to a vocal before anything else?'), { says: [say('eli', 'Nothing. I listen to it once with my hands off the desk.'), say('imani', 'Clip gain. Every breath, by hand.'), say('ada', 'I ask who sang it if they were happy that day.'), say('dre', 'cut 300')], replies: 14 }),
  plus(words('ask-stuck', 'nell' as Who, 0, 'how do you know when something is finished and not just abandoned'), { says: [say('ruth', 'When touching it again would be for me and not for it.'), say('tomas', 'You don’t. You ship the first cut and draw the second.'), say('marlon', 'the deadline')], replies: 9 }),
  plus(words('ask-price', 'hana' as Who, 3, 'What did you charge for your first real job? I’ll start: £40 and a sandwich.'), { says: [say('june', 'Free entry. To a gig I was already on the list for.'), say('wren', '$75, and I redrew it eleven times.')], replies: 21 }),
  plus(words('want-dancer', 'juno' as Who, 2, 'I need two dancers in Los Angeles for one night in January. Paid. No experience on camera needed.'), { want: { need: 'Two dancers', role: 'dancer', paid: true, act: 'I can do this' } }),
  plus(words('want-cover', 'ines', 1, 'does anyone want to draw a cover for a song that isn’t finished yet? I can trade a song'), { want: { need: 'A cover', role: 'illustrator', paid: false, act: 'I can draw this' } }),
  plus(words('want-poet', 'bex' as Who, 4, 'Looking for four minutes of spoken word to choreograph to. Yours, not famous.'), { want: { need: 'Spoken word', role: 'poet', paid: false, act: 'I have something' } }),
  art('notesapp', 'ada', 7, shot('notesapp', 'A lyric in a phone’s notes, with a line crossed out'), 'verse 2 (use this one)', 'Porchlight, second verse. The crossed out line was better, I know.', { says: [say('theo', 'the crossed out line WAS better')], replies: 6 }),
  art('daw', 'theo', 7, shot('daw', 'An arrangement open in audio software'), 'Porchlight, v14', 'Thirteen tracks. It started at sixty.'),
  art('flyer', 'kit', 6, shot('flyer', 'A lime green flyer that says Open Decks'), 'Open decks', 'made this in 10 mins dont @ me'),
  art('type', 'tomas', 12, shot('type', 'A capital Q and a small a in a heavy typeface'), 'Marrow, heavy', 'First cut. The Q took a week and I would do it again.', { says: [say('wren', 'That tail.')], replies: 5 }),
  art('poster', 'wren', 25, shot('poster', 'A poster of broken orange rings'), 'No encore', 'Poster for a listening night that starts on time and ends on time.'),
  art('board', 'vic', 8, shot('board', 'A storyboard in blue biro, lit by a lamp'), 'Last Showing, scenes 1 to 6', 'Scene six is me giving up on perspective.'),
  art('plot', 'omar', 16, shot('plot', 'A lighting plot drawn as a blueprint'), 'Rev C', 'Warm front, no haze. The singer has asthma, so we make the air out of light.'),
  art('paths', 'bex', 19, shot('paths', 'Lines showing where five dancers walk'), 'Where everybody goes', 'Five people, four minutes. Orange is the one who never stops.'),
  art('print', 'leo', 5, shot('print', 'A repeating print of coloured leaves'), 'Repeat 04', 'Block print, eleven inch repeat. It wants to be a shirt.'),
  art('figures', 'hana', 10, shot('figures', 'A figure holding a microphone against a red sun'), 'Soundcheck', 'For nobody. I just like the hat.'),
  art('marks', 'tomas', 45, shot('marks', 'Nine black symbols on white'), 'Nine that didn’t make it', 'Every rejected logo from this year. I still like number five.'),
  art('paint', 'ruth', 14, shot('paint', 'Thick paint in yellow, red and teal'), 'August', 'Oil on board, 40 by 50. Not dry yet, which is most of the story.'),
  photo('dance', w('bex'), 21, [shot('dance', 'A dancer in white on a dark stage')], 'Run eleven', 'We only got it once.'),
  photo('street', w('bex'), 2, [shot('street', 'A blurred phone picture of a dancer in the street at night')], '', 'phone fell over right after this'),
  photo('yellow2', w('bex'), 37, [shot('yellow2', 'A dancer leaning back under coloured light')], 'Side light', 'Omar moved one lamp and it became a different dance.'),
  photo('mural', w('kez'), 11, [shot('mural', 'A painted face across a wall')], 'Nine days, one ladder', 'Corner of the market. People brought me lunch.'),
  photo('brushes', w('ruth'), 14, [shot('brushes', 'Brushes thick with old paint')], '', 'don’t clean them'),
  photo('cut', w('leo'), 5, [shot('cut', 'Scissors and tape on a blue table')], '', 'Everything I need is on this table and I still can’t find the ruler.'),
  photo('gig', w('owen'), 1, [shot('phone_gig', 'A blurry phone picture of a crowd and stage lights')], '', 'back row. still cried'),
  photo('above', w('kit'), 13, [shot('above', 'A crowd photographed from above, small and grainy')], '', 'from the balcony at 1am'),
  photo('hand', w('nell'), 3, [shot('hand', 'Handwriting under a lamp')], '', 'my handwriting only looks like this when I’m lying'),
  photo('onelamp', w('eli'), 17, [shot('onelamp', 'A dark live room with one lamp on')], '', 'Everyone went home. The room was still warm.'),
  photo('mic', w('imani'), 4, [shot('mic', 'A grainy picture of a microphone')], '', 'ready when you are'),
  photo('slate', w('juno'), 20, [shot('slate', 'A film slate held up in a desert')], 'Roadside', 'Day one of two. We lost the light and kept it in.'),
  photo('selfie', w('ines'), 2, [shot('selfie', 'A crooked, overexposed selfie in the snow')], '', 'it’s cold and I finished a song'),
  photo('traffic', w('jonah'), 6, [shot('traffic', 'A blurred car in evening traffic')], '', 'Out of focus. Using it anyway.'),
  sound('scenic', w('teo'), 3, 'scenic', 'Harbour, early', 'demo', { bpm: 74, mkey: 'G major', genre: 'Ambient', needs: ['vocals'], body: 'I hear a voice on this but it isn’t mine.' }),
  sound('sketch', w('rosa'), 1, 'sketch', 'untitled 6', 'verse', { mkey: 'A minor', genre: 'Folk', needs: ['vocals', 'production'], body: 'words are done, tune is not' }),
  sound('loop', w('dre'), 2, 'loop', 'Four bars, take them', 'melody', { bpm: 88, mkey: 'F minor', genre: 'R&B', body: 'Free. Tell me what you make.' }),
  sound('nightbus', w('owen'), 8, 'night', 'Night bus', 'demo', { bpm: 96, mkey: 'D minor', genre: 'R&B', needs: ['vocals'], body: 'Guitar, a door closing, more guitar.' }),
];
const POOL: Piece3[] = [...NEW, ...ALL.filter((p) => p.id !== 'ex-scenic')];
/** Chosen by a person at Opus: a line, and the pieces it holds together. Nothing about who is looking changes it. */
export const EDITS: Edit[] = [
  { id: 'unfinished', by: 'opus', title: 'Before it was finished', line: 'Crossed out lines, first cuts and scene six.', ids: ['notesapp', 'board', 'type', 'halo', 'daw', 'plot', 'palette', 'kitchen', 'notes', 'desk'] },
  { id: 'night', by: 'opus', title: 'Made after midnight', line: 'Nobody waits up. They just forget to sleep.', ids: ['bridge', 'onelamp', 'nightbus', 'street', 'low', 'poster', 'cinema', 'traffic', 'above', 'sketch', 'flyer'] },
];

const EARLY3 = [...EARLY, 'nell', 'tomas', 'leo'] as string[], UP = ['tape', 'desk', 'bridge', 'hands', 'drums', 'swell', 'room', 'first', 'kitchen', 'notesapp', 'type', 'print', 'cut', 'ask-stuck', 'want-cover', 'selfie', 'sketch', 'gig', 'marks', 'flyer', 'poster', 'hand'];
export interface Set3 { pieces: Piece3[]; people: Maker[]; edits: Edit[] }
export function labSet3(state: State3): Set3 {
  const all = Object.values(W) as Maker[], tone = (l: Piece3[]) => l.map((p) => ({ ...p, tone: p.shots[0] ? (TONES as Record<string, string>)[p.shots[0].alt] : undefined }));
  const edits = EDITS.map((e) => ({ ...e, ids: e.ids.map((i) => 'ex-' + i) })), keep = (l: Piece3[]) => { const has = new Set(l.map((p) => p.id)); return edits.map((e) => ({ ...e, ids: e.ids.filter((i) => has.has(i)) })).filter((e) => e.ids.length >= 4); };
  if (state === 'early') { const ppl = all.filter((m) => EARLY3.some((h) => (W as Record<string, Maker>)[h] === m)), only = (m: Maker): Maker => ({ ...m, through: m.through.filter((n) => ppl.some((p) => p.name.startsWith(n))).slice(0, 1) }); const l = tone(POOL.filter((p) => UP.includes(p.id.slice(3)) && ppl.includes(p.by)).map((p) => ({ ...p, by: only(p.by), ...(p.says && { says: p.says.filter((s) => ppl.includes(s.by)), replies: p.says.filter((s) => ppl.includes(s.by)).length }) }))); return { pieces: l, people: ppl.map(only), edits: keep(l) }; }
  if (state === 'plain') { const l = tone(POOL.filter((p) => ['art', 'sound', 'words'].includes(p.medium) && !/^ex-(night|salt|trouble)-art$/.test(p.id)).map((p) => (p.medium === 'sound' ? { ...p, shots: [], sound: { ...p.sound!, cover: '' } } : p))); return { pieces: l, people: all, edits: keep(l) }; }
  const l = tone([...POOL, ...RELEASES, { ...base('live', 'room', 'marlon', 0, { title: ROOM.title, href: ROOM.href, room: ROOM, genres: ['Hip-Hop'] }) }]);
  return { pieces: l, people: all, edits: keep(l) };
}
export { LAB_ME, T as LAB_T };

/** The same, as the page object the search half of Explore reads. */
export function labPage3(state: State3): XPage {
  const { pieces, people } = labSet3(state), was = labPage2(state === 'full' ? 'full' : 'still'), old = new Map(was.people.map((p) => [p.handle, p])), snd = pieces.flatMap((p) => (p.sound ? [p.sound] : []));
  const ppl = people.map((m): XPerson => ({ ...(old.get(m.handle) ?? { pid: 'ex-' + m.handle, region: '', why: '', hire: null, works: [], live: null, tie: 'none', follows: false }), name: m.name, handle: m.handle, href: m.href, photo: m.photo, role: m.role, roleKey: m.roleKey, city: m.city, genres: m.genres, verified: m.verified, mutual: m.through.length, sound: snd.find((s) => s.by === m.name) ?? null }));
  return { ...was, people: ppl, sounds: snd, studios: state === 'full' ? was.studios : [], posts: pieces.filter((p) => ['words', 'photo', 'art'].includes(p.medium)).map((p) => ({ id: p.id, href: p.href, body: p.body, pic: p.shots[0]?.src ?? null, at: p.at, by: { name: p.by.name, href: p.by.href, photo: p.by.photo } })), disciplines: bySpecialty(ppl) };
}
export const labDocs3 = (state: State3) => labDocs(labPage3(state), state === 'full');
