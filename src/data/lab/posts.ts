/**
 * What the posts playground shows (/lab/posts). Never read by a product page.
 * Real: Bogo's Christmas Eve post, word for word, and the two releases. Example: every other person, post, sound and number.
 * The page says so. `proposed` marks what Opus cannot do today (src/lib/posts.ts): uploaded video, more than 500 characters,
 * an answer pinned to a moment. They are only drawn with the playground's "Show proposed" on.
 */
import peaks from '@/assets/lab/posts/audio/peaks.json';
import video from '@/assets/lab/posts/showing.mp4?url';
import lookaway from '@/assets/lab/profile/bogo-lookaway.jpg';
import scenicShot from '@/assets/lab/profile/bogo-scenic.jpg';
import seated from '@/assets/lab/profile/bogo-seated.jpg';
import standing from '@/assets/lab/profile/bogo-standing.jpg';
import denim from '@/assets/lab/profile/bogo-denim.jpg';
import studioRoom from '@/assets/lab/profile/scenic-room.jpg';

interface Img { src: string; width: number; height: number }
const F = import.meta.glob<Img>('/src/assets/lab/posts/*.webp', { eager: true, import: 'default' });
const S = import.meta.glob<string>('/src/assets/lab/posts/audio/*.mp3', { eager: true, query: '?url', import: 'default' });
const f = (n: string) => F['/src/assets/lab/posts/' + n + '.webp']!;

export interface Who { handle: string; name: string; photo: string; verified?: boolean; role: string }
export interface Shot { src: string; w: number; h: number; alt: string }
export interface Sound { id: string; title: string; by: string; src: string; ms: number; peaks: number[]; cover?: string; meta: string[] }
export interface Release { title: string; by: string; kind: string; year: number; cover: string; tracks: { title: string; len: string; sound?: Sound }[]; on?: string }
export interface Answer { by: Who; text: string; when: string; likes: number; /** Proposed: 0 to 1 along the work, or the picture it is about. */ at?: number }
export interface Post {
  id: string; by: Who; when: string; date: string; month: string; text: string;
  shots?: Shot[]; sound?: Sound; release?: Release; video?: { src: string; poster: string; w: number; h: number; secs: number; title: string };
  via?: Who; likes: number; liked?: boolean; answers: Answer[]; proposed?: string;
}
const shot = (n: string, alt: string): Shot => { const i = f(n); return { src: i.src, w: i.width, h: i.height, alt }; };
const own = (i: Img, alt: string): Shot => ({ src: i.src, w: i.width, h: i.height, alt });
const P = peaks as Record<string, { ms: number; peaks: number[] }>;
const sound = (id: string, file: string, title: string, by: string, meta: string[], cover?: string): Sound => ({ id, title, by, meta, cover, src: S['/src/assets/lab/posts/audio/' + file + '.mp3']!, ...P[file]! });
const who = (handle: string, name: string, role: string, verified = false): Who => ({ handle, name, role, verified, photo: f('p-' + handle).src });

export const ME: Who = { handle: 'bogo', name: 'Bogo', role: 'Recording Artist', verified: true, photo: lookaway.src };
const ada = who('ada', 'Ada Quinn', 'Songwriter'), dre = who('dre', 'Dre Halston', 'Producer'), imani = who('imani', 'Imani Cole', 'Vocalist', true), noa = who('noa', 'Noa Calder', 'Photographer'), ines = who('ines', 'Ines Carter', 'Dancer'), theo = who('theo', 'Theo Banks', 'Mixing Engineer', true), marlon = who('marlon', 'Marlon Reyes', 'Drummer'), jonah = who('jonah', 'Jonah Reed', 'Filmmaker'), sol = who('sol', 'Sol Avery', 'Recording Artist'), wren = who('wren', 'Wren Abara', 'Cover Designer');
const a = (by: Who, text: string, when: string, likes = 0, at?: number): Answer => ({ by, text, when, likes, at });

const EVE: Post = {
  id: 'eve', by: ME, when: 'Dec 25', date: 'December 25, 2026, 12:29 AM', month: 'December 2026', likes: 0, answers: [], shots: [shot('eve', 'Bogo at a table in a warehouse office at night, under warm lamps')],
  text: 'Christmas Eve, 2026.\n\nFinished up a six-hour session at the office working on this.\n\nA big part of the vision I’ve always had for this community is becoming a reality.\n\nDeeply focused, fully devoted, and steady in motion.\n\n2027 is our year.',
};
EVE.likes = 31; EVE.answers = [a(imani, 'Six hours on Christmas Eve. That is the whole story right there.', '6d', 9), a(theo, 'The lamps. Whoever lit that room knew what they were doing.', '6d', 4), a(marlon, '2027. Say less.', '5d', 2)];

const KITCHEN = sound('kitchen', 'memo', 'Kitchen take', 'Imani Cole', ['Demo', 'C minor']);
const NIGHT = sound('night', 'swell', 'Night School', 'Imani Cole', ['Rough mix', 'D minor'], f('c_night').src);
const DRUMS = sound('drums', 'kitdrums', 'Kitchen drums, dry', 'Marlon Reyes', ['Drum loop', '92 BPM']);
const TROUBLE: Release = { title: 'Good Trouble', by: 'Sol Avery', kind: 'EP', year: 2026, cover: f('c_oil').src, tracks: [
  { title: 'Carousel', len: '3:41', sound: sound('t1', 'house', 'Carousel', 'Sol Avery', [], f('c_oil').src) },
  { title: 'Halo', len: '2:58', sound: sound('t2', 'snippet', 'Halo', 'Sol Avery', [], f('c_oil').src) },
  { title: 'Good Trouble', len: '4:12', sound: sound('t3', 'kitdrums', 'Good Trouble', 'Sol Avery', [], f('c_oil').src) },
  { title: 'Everybody Out', len: '5:06', sound: sound('t4', 'swell', 'Everybody Out', 'Sol Avery', [], f('c_oil').src) } ] };
const SCENIC: Release = { title: 'Scenic', by: 'Bogo', kind: 'Mixtape', year: 2026, cover: '/images/scenic-cover.jpg', on: 'Spotify', tracks: ([['Presonence', '4:08'], ['Neverland', '2:13'], ['Daydream', '3:18'], ['Amazing', '2:55'], ['Scenic Interlude', '2:52'], ['Draw the Line', '4:33'], ['Put It on Me', '4:13'], ['Waiting on You', '4:14'], ['I Think It’s Over', '4:48']] as [string, string][]).map(([title, len]) => ({ title, len })) };
const AMAZING: Release = { title: 'Amazing', by: 'Bogo', kind: 'Single', year: 2026, cover: '/images/amazing-cover.jpg', on: 'Spotify', tracks: [{ title: 'Amazing', len: '2:55' }] };
const post = (id: string, by: Who, when: string, text: string, likes: number, o: Partial<Post> = {}): Post => ({ id, by, when, date: 'December 2026', month: 'December 2026', text, likes, answers: [], ...o });

const FEED: Post[] = [
  EVE,
  post('kitchen', imani, '2h', 'Phone on the counter. You can hear the fridge.', 48, { sound: KITCHEN, answers: [a(ada, 'Do not re-record this.', '1h', 12, 0.31), a(dre, 'That second breath is the song.', '1h', 7, 0.62), a(theo, 'I can take the fridge out. I don’t think I should.', '40m', 15, 0.9)] }),
  post('hour', noa, '5h', 'The last hour. One friend, one afternoon, no plan.', 126, { shots: [shot('red', 'A woman with red hair against a red wall'), shot('sun', 'A woman laughing in dusty sunlight'), shot('road', 'A woman standing on an empty forest road')], liked: true, answers: [a(wren, 'The first one is a cover. Somebody call somebody.', '4h', 11, 0), a(jonah, 'What time was the second one?', '3h', 1, 1), a(noa, '4:40. People ask what camera. Ask what time.', '3h', 23, 1)] }),
  post('bridge', ada, '9h', 'Finished the bridge at 3am. It was the first line I ever wrote for it.\n\nGo back to your first take.', 212, { via: theo, answers: [a(imani, 'Every single time.', '8h', 6), a(sol, 'Printing this.', '7h', 3)] }),
  post('trouble', sol, '1d', 'It’s out. Four songs, one summer, no skips.', 340, { release: TROUBLE, answers: [a(dre, 'Everybody Out is going to ruin my neighbours.', '22h', 18, 0.85), a(wren, 'Paint, water, a hair dryer. Proud of this cover.', '20h', 31)] }),
  post('ghost', marlon, '1d', 'Ghost notes are the whole job.', 89, { answers: [a(theo, 'Tell the mixer that.', '1d', 5)] }),
  post('desert', jonah, '2d', 'Location scouting. This is the opening shot now.', 77, { shots: [shot('desert', 'An empty road through red hills')], answers: [a(noa, 'Go back at six in the morning.', '2d', 4)] }),
  post('nightschool', imani, '2d', '', 164, { sound: NIGHT, answers: [a(sol, 'The low end at the turn. Leave it.', '2d', 8, 0.55), a(ines, 'I have a dance for this already.', '1d', 10, 0.2)] }),
  post('vocal', theo, '3d', 'Turn the vocal up.\n\nNo, more than that. You are hiding it because you know every word and you are tired of hearing yourself say them. Nobody else has heard them yet.\n\nPrint the mix, leave the building, and play it on the worst speaker you own. If you can still follow the story, you are done. If you can’t, it was never the reverb.', 405, { answers: [a(ada, 'The worst speaker I own is my car.', '3d', 14), a(imani, 'You told me this in person and I still needed it.', '2d', 9)] }),
  post('dance', ines, '3d', 'Nine seconds of this took nine weeks.', 198, { shots: [shot('dance', 'A dancer in white on a dark stage')], via: imani, answers: [a(marlon, 'I can hear the count.', '3d', 3)] }),
  post('drums', marlon, '4d', 'One microphone. Take what you like.', 71, { sound: DRUMS, answers: [a(dre, 'Taking the third bar.', '4d', 6, 0.42)] }),
  post('lamp', theo, '5d', 'New room. One lamp until the rest arrives.', 58, { shots: [shot('onelamp', 'A dark room lit by one lamp')] }),
  post('crowd', sol, '6d', 'Sound check, doors, last song.', 233, { shots: [shot('duo', 'A band under blue stage light'), shot('haze', 'A crowd in front of stage lights'), shot('stage', 'A guitarist on a dark stage')] }),
  post('mural', wren, '6d', 'Somebody painted this and didn’t sign it.', 92, { shots: [shot('mural', 'A large painted mural of a face')] }),
];
const PROPOSED: Post[] = [
  post('showing', jonah, '3h', 'Last Showing. Four minutes, one location, two takes. The cinema closed the week after.', 119, { proposed: 'Uploaded video', video: { src: video, poster: f('cinema').src, w: 1280, h: 720, secs: 9, title: 'Last Showing' }, answers: [a(noa, 'The pink. Wow.', '2h', 5, 0.3)] }),
  post('essay', theo, '6h', 'What I learned from forty bad mixes\n\nThe first ten were too bright. I had new monitors and I trusted them more than I trusted the song.\n\nThe next ten were too polite. I had been told my work was harsh, so I sanded everything until nothing could hurt you, and nothing could reach you either. A mix that offends nobody is a mix that nobody remembers asking for.\n\nSomewhere in the twenties I started leaving the room. I would print a version, walk to the corner, and come back as somebody else. That person was always right, and always faster than I was.\n\nThe last ten were not bad. They were unfinished, which from the inside feels exactly the same. I kept a folder of them called No. I open it when I want to remember that the distance between a bad mix and a good one is usually a single decision I was afraid to make, and it is almost always about the vocal.\n\nSo here is the only advice I have. Make the brave decision in the first hour, while you still have the nerve. Spend the rest of the day protecting it.', 512, { proposed: 'More than 500 characters', answers: [a(ada, 'A folder called No. I am starting one tonight.', '5h', 40)] }),
];
/** His page: the Christmas Eve post is real; the rest is laid out with his own pictures, releases and lines, as an example. */
const MINE: Post[] = [
  EVE,
  post('m-talent', ME, 'Dec 24', 'Talent is everywhere. Access isn’t.\n\nOpus Collective exists to change that.', 84, { answers: [a(imani, 'This one.', '7d', 5)] }),
  post('m-scenic', ME, 'Dec 20', 'Scenic', 142, { release: SCENIC, answers: [a(dre, 'Draw the Line, every morning.', '11d', 12)] }),
  post('m-stand', ME, 'Dec 18', '', 66, { shots: [own(standing, 'Bogo standing'), own(seated, 'Bogo seated'), own(denim, 'Bogo in denim')] }),
  post('m-memo', ME, 'Dec 9', 'Before I lose it.', 39, { sound: sound('m-memo', 'snippet', 'Voice memo, Dec 9', 'Bogo', ['Demo']), answers: [a(theo, 'Send me the stem.', '3w', 2, 0.5)] }),
  post('m-blueprint', ME, 'Dec 2', 'You bring the talent. We provide the blueprint.', 97, {}),
  post('m-field', ME, 'Nov 21', '', 88, { month: 'November 2026', shots: [own(scenicShot, 'Bogo outdoors')] }),
  post('m-night', imani, 'Nov 18', '', 164, { month: 'November 2026', sound: NIGHT, via: ME, answers: [a(sol, 'The low end at the turn. Leave it.', '2d', 8, 0.55)] }),
  post('m-room', ME, 'Nov 9', 'Scenic, the room it was made in.', 51, { month: 'November 2026', shots: [own(studioRoom, 'A studio room')] }),
  post('m-amazing', ME, 'Nov 2', 'Amazing', 73, { month: 'November 2026', release: AMAZING }),
];
const PROFILE_PROPOSED = PROPOSED.slice(0, 1).map((p) => ({ ...p, id: 'm-showing', via: ME, when: 'Dec 22' }));
export type Count = 'full' | '1' | '2' | '3' | 'words';
const bare = (p: Post) => !p.shots && !p.release && !p.video;
export function postsOf(view: 'home' | 'profile', n: Count, proposed: boolean): Post[] {
  const all = view === 'home' ? [...FEED] : [...MINE];
  if (proposed) { if (view === 'home') { all.splice(2, 0, PROPOSED[0]!); all.splice(6, 0, PROPOSED[1]!); } else all.splice(2, 0, PROFILE_PROPOSED[0]!); }
  if (n === 'words') return all.filter(bare);
  return n === 'full' ? all : all.slice(0, Number(n));
}
/** Every post there is, by id, for an address that names one. */
export const findPost = (id: string): Post | undefined => [...FEED, ...PROPOSED, ...MINE, ...PROFILE_PROPOSED].find((p) => p.id === id);
