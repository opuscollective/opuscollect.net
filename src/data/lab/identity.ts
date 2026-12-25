/** Example content for the identity playground (/lab/identity). Preview and local builds only; the pictures are the
 *  repo's labelled placeholder photographs and Bogo's own artwork. Nothing here is a member or an event. */
import type { EntryLike } from '../../lib/feed-html.ts';
import type { InviteCard, InviteState } from '../../lib/session-invite.ts';

const P = '/images/placeholders/', MIN = 60_000, HOUR = 60 * MIN;
export const FACES = ['producer', 'vocalist', 'songwriter', 'mixing-engineer', 'dj', 'recording-artist'].map((n) => P + n + '.jpg');
const who = (name: string, i: number, verified = false, specialty = '') => ({ handle: '', name, photo: FACES[i] ?? null, verified, specialty });
/** The shape of a measured recording, for a sound that is only an example. */
const wave = (n: number, s: number) => Array.from({ length: n }, (_, i) => { const x = i / n, swell = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, x * 1.25)) ** 0.6, beat = 0.45 + 0.55 * Math.abs(Math.sin(i * 0.785 + s)) ** 3; return Math.round(100 * swell * beat * (0.7 + 0.3 * Math.abs(Math.sin(i * 12.9898 + s)))); });

export function posts(t: number, src: string): EntryLike[] {
  const base = { href: '#', pics: [] as string[], audio: null, ref: null, likes: 0, comments: 0, reposts: 0, liked: false, saved: false, reposted: false, mine: false, following: true };
  const e = (key: string, post: Partial<EntryLike['post']> & Pick<EntryLike['post'], 'body' | 'by' | 'at'>): EntryLike => ({ key, via: null, viaMine: false, why: '', post: { ...base, id: key, ...post } });
  return [
    e('x1', { at: t - 24 * MIN, by: who('Dre Halston', 0, true, 'Producer'), body: 'Rough bounce from last night. The drums are pulled back so the vocal has room.', likes: 18, comments: 4, reposts: 2, liked: true,
      audio: { src, ms: 24_000, peaks: wave(160, 1), title: 'Late Night (rough)' } }),
    e('x2', { at: t - 2 * HOUR, by: who('Maya Okafor', 1, false, 'Vocalist'), body: 'Birmingham, I have the room until ten. Come write.', pics: ['/images/scenic-room.jpg'], likes: 41, comments: 9, reposts: 1 }),
    e('x4', { at: t - 3 * HOUR, by: who('Theo Marsh', 4, false, 'DJ'), body: 'This one again.', likes: 7,
      ref: { kind: 'release', href: '#', title: 'Scenic', sub: 'Bogo · Album', cover: '/images/scenic-cover.jpg', audio: { src: src + '#2', ms: 24_000, peaks: wave(160, 2.2), title: 'Scenic' } } }),
    e('x3', { at: t - 5 * HOUR, by: who('Alexandria Montgomery-Whitfield', 2, false, 'Songwriter'), body: 'Spent a year convinced the bridge was the problem. It was the second verse the whole time. If you are stuck on a song, mute everything but the vocal and listen to it walking around the block. It tells you.', likes: 126, comments: 22, reposts: 14, following: false }),
  ];
}

const S = (o: Partial<NonNullable<InviteCard['session']>>, c: Partial<InviteCard> = {}): InviteCard => ({
  href: '#', title: 'Late Night Recording', sub: 'Hosted by Dre Halston',
  session: { state: 'live', host: 'Dre Halston', faces: FACES.slice(0, 3), count: 3, spots: 6, seat: 'invited', when: 'Tonight, 9 PM', private: false, ...o }, ...c,
});
/** Every state an invitation can be in. `force` is for the two that only happen in the browser, after a press. */
export const INVITES: { name: string; card: InviteCard; force?: InviteState }[] = [
  { name: 'Live, invited', card: S({}) },
  { name: 'Live, open to requests', card: S({ seat: null, faces: FACES.slice(0, 5), count: 7, spots: 8 }) },
  { name: 'Joining', card: S({}), force: 'joining' },
  { name: 'Already in', card: S({ seat: 'accepted', faces: FACES.slice(2, 6), count: 4 }) },
  { name: 'Asked to join', card: S({ seat: 'requested' }) },
  { name: 'Not this time', card: S({ seat: 'declined' }) },
  { name: 'Locked by the host', card: S({ seat: null, locked: true }) },
  { name: 'Full', card: S({ seat: null, count: 6, faces: FACES }) },
  { name: 'Coming up', card: S({ state: 'upcoming', count: 2, faces: FACES.slice(0, 2) }) },
  { name: 'Private, long title', card: S({ private: true, faces: [FACES[3]!, null] , count: 2, spots: 2 + 2 }, { title: 'Vocals, harmonies and the last pass on the bridge before Friday', sub: 'Hosted by Alexandria Montgomery-Whitfield' }) },
  { name: 'Connection failure', card: S({}), force: 'failed' },
  { name: 'Ended', card: S({ state: 'ended', seat: 'accepted', count: 5 }) },
  { name: 'Expired', card: S({ state: 'ended', count: 5 }) },
  { name: 'Access unavailable', card: { href: '', title: '', sub: '', gone: true } },
];

/** Seven identities on one profile layout: the interface has to hold still while the person changes. */
export const IDENTITIES: { key: string; label: string; name: string; role: string; city: string; bio: string; photo: string | null; cover: string | null; tone?: string; works: string[] }[] = [
  { key: 'white', label: 'Bright white', name: 'Maya Okafor', role: 'Vocalist', city: 'Atlanta, Georgia', bio: 'Voice first. Everything else is a frame.', photo: FACES[1]!, cover: null, tone: 'linear-gradient(120deg,#fdfdfb,#e9e7e2)', works: [] },
  { key: 'red', label: 'Deep red', name: 'Theo Marsh', role: 'DJ', city: 'Chicago, Illinois', bio: 'House, late.', photo: FACES[4]!, cover: null, tone: 'radial-gradient(90% 140% at 20% 0,#b0161c,#4a060b 60%,#1c0204)', works: [] },
  { key: 'blue', label: 'Dark blue', name: 'Kira Bell', role: 'Mixing Engineer', city: 'Birmingham, Alabama', bio: 'Low end you can walk around in.', photo: FACES[3]!, cover: null, tone: 'radial-gradient(100% 160% at 80% 10%,#274b9c,#0b1a45 58%,#050a1c)', works: [] },
  { key: 'mono', label: 'Monochrome', name: 'Jules Tran', role: 'Songwriter', city: 'Nashville, Tennessee', bio: 'Three chords and an argument.', photo: FACES[2]!, cover: null, tone: 'linear-gradient(160deg,#c9c9c9,#5b5b5b 45%,#161616)', works: [] },
  { key: 'vivid', label: 'High saturation', name: 'Bogo', role: 'Recording Artist', city: 'Birmingham, Alabama', bio: 'Scenic, out now.', photo: '/images/scenic-cover.jpg', cover: '/images/scenic-room.jpg', works: [] },
  { key: 'minimal', label: 'Minimal', name: 'Ana', role: 'Producer', city: 'Lagos, Nigeria', bio: '', photo: FACES[5]!, cover: null, works: [] },
  { key: 'none', label: 'No imagery', name: 'Alexandria Montgomery-Whitfield', role: 'Recording Engineer', city: 'London, United Kingdom', bio: 'Tape, mostly.', photo: null, cover: null, works: [] },
];
