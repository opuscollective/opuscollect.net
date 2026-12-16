/**
 * Data for the profile explorations at /lab/profile (2026-12-16). Design preview only: never imported by a product page.
 * REAL = Bogo's live profile as read on 2026-12-15 with his OK (read-only), plus the Morning Aux video's own title and
 * channel as YouTube shows them. Anything with `ex: true` is INVENTED to show a part of the page his profile does not
 * use yet, and is tagged "Example" on screen. Audio is the playground's synthesised sample audio.
 */
import type { HighlightItem } from '@/lib/highlights';
import photo from '@/assets/lab/profile/bogo-profile.jpg';
import pScenic from '@/assets/lab/profile/bogo-scenic.jpg';
import pSeated from '@/assets/lab/profile/bogo-seated.jpg';
import pStanding from '@/assets/lab/profile/bogo-standing.jpg';
import pLook from '@/assets/lab/profile/bogo-lookaway.jpg';
import pDenim from '@/assets/lab/profile/bogo-denim.jpg';
import pRoom from '@/assets/lab/profile/scenic-room.jpg';
import glowPhoto from '@/assets/lab/profile/glow-bogo-profile.jpg';
import glowScenic from '@/assets/lab/profile/glow-scenic-cover.jpg';
import glowAmazing from '@/assets/lab/profile/glow-amazing-cover.jpg';
import exVocalist from '@/assets/lab/profile/ex-vocalist.jpg';
import exProducer from '@/assets/lab/profile/ex-producer.jpg';
import exSongwriter from '@/assets/lab/profile/ex-songwriter.jpg';
import exMix from '@/assets/lab/profile/ex-mixing-engineer.jpg';
import scenic from '@/assets/lab/covers/scenic.jpg';
import amazing from '@/assets/lab/covers/amazing.jpg';
import aScenic from '@/assets/lab/audio/scenic.mp3?url';
import aNight from '@/assets/lab/audio/night.mp3?url';
import aSketch from '@/assets/lab/audio/sketch.mp3?url';
import aLoop from '@/assets/lab/audio/loop.mp3?url';
import measured from '@/assets/lab/audio/peaks.json';

export interface LabRelease { id: string; title: string; kind: string; year: number; date: string; cover: string | null; glow: string | null; tracks: [string, string][]; length: string; count: number; on: string[]; roles: string[]; label?: string; explicit?: boolean }
export interface LabCredit { ex?: boolean; title: string; artist: string; year: number; roles: string[]; standing: 'Confirmed' | 'Self-reported' }
export interface LabPerson { ex?: boolean; name: string; role: string; city: string; photo: string; works: number }
/** A sound as the signature player takes it (`peaks` is the packed measurement; the page unpacks it). */
export interface LabSound { ex?: boolean; id: string; src: string; title: string; by: string; art: string | null; kind?: string; duration: number; peaks: string; meta: string[]; note?: string; loop?: boolean; looking?: string }
export interface LabHighlight extends HighlightItem { ex?: boolean; cover?: string }
export interface LabProfile {
  id: 'real' | 'full' | 'limited'; example?: boolean;
  name: string; handle: string; role: string; city: string; cityName: string; bio: string; verified: boolean; founder: boolean;
  photo: string | null; photoGlow: string | null; photos: string[];
  links: { k: 'instagram' | 'spotify' | 'soundcloud'; label: string; handle: string; url: string }[];
  specialties: string[]; onOpus: string; since: { v: number; ex?: boolean } | null; genres: { v: string; ex?: boolean }[];
  featured: string | null; releases: LabRelease[]; credits: LabCredit[]; highlights: LabHighlight[]; sounds: LabSound[];
  collaborators: LabPerson[]; groups: { ex?: boolean; name: string; kind: string; city: string; members: number }[];
  connections: number; connectionsEx?: boolean; mutual: { name: string; photo: string }[];
  availability: { ex?: boolean; status: string; kinds: string; next: string } | null;
  live: { ex?: boolean; title: string; kind: string; people: number; faces: string[] } | null;
  cities: string[];
}

const m = measured as Record<string, { duration: number; peaks: string }>;
const SCENIC: [string, string][] = [['Presonence', '4:08'], ['Neverland', '2:13'], ['Daydream', '3:18'], ['Amazing', '2:55'], ['Scenic Interlude', '2:52'], ['Draw the Line', '4:33'], ['Put It on Me', '4:13'], ['Waiting on You', '4:14'], ["I Think It's Over", '4:48']];

/** REAL: his one highlight, exactly as saved (title and address). Its YouTube title is "Time Capsule (w/ @ballerbogo) | Episode 215 | The Morning Aux Livestream", streamed October 26, 2026. */
export const MORNING_AUX: LabHighlight = { title: 'Morning Aux', url: 'https://www.youtube.com/live/29JN6ZOXIrw' };

const real: LabProfile = {
  id: 'real', name: 'Bogo', handle: 'bogo', role: 'Recording Artist', city: 'Birmingham, Alabama', cityName: 'Birmingham',
  bio: 'still becoming.', verified: true, founder: true,
  photo: photo.src, photoGlow: glowPhoto.src, photos: [pScenic.src, pSeated.src, pStanding.src, pLook.src, pDenim.src, photo.src],
  links: [
    { k: 'instagram', label: 'Instagram', handle: '@lenymbogo', url: 'https://instagram.com/lenymbogo' },
    { k: 'spotify', label: 'Spotify', handle: 'Bogo', url: 'https://open.spotify.com/artist/78Fu1wyS6a6eimw9KNKmMK' },
    { k: 'soundcloud', label: 'SoundCloud', handle: 'ballerbogo', url: 'https://soundcloud.com/ballerbogo' },
  ],
  specialties: ['Recording Artist', 'Producer', 'Songwriter', 'Vocalist', 'Audio Engineer', 'Photographer'],
  onOpus: 'December 2026', since: null, genres: [],
  featured: 'scenic',
  releases: [
    { id: 'scenic', title: 'Scenic', kind: 'Mixtape', year: 2026, date: 'October 26, 2026', cover: scenic.src, glow: glowScenic.src, tracks: SCENIC, length: '33 min', count: 9, label: 'Opus Collective', explicit: true, on: ['Spotify'],
      roles: ['Primary Artist', 'Co-Producer', 'Songwriter', 'Vocalist', 'Arranger', 'Recording Engineer', 'Mixing Engineer', 'Mastering Engineer', 'Executive Producer', 'Artwork'] },
    { id: 'amazing', title: 'Amazing', kind: 'Single', year: 2026, date: 'October 16, 2026', cover: amazing.src, glow: glowAmazing.src, tracks: [['Amazing', '2:55']], length: '3 min', count: 1, label: 'Opus Collective', explicit: true, on: ['Spotify'], roles: ['Primary Artist'] },
    { id: 'ascend', title: 'Ascend', kind: 'Mixtape', year: 2022, date: 'November 18, 2022', cover: null, glow: null, tracks: [], length: '', count: 0, on: ['SoundCloud'], roles: ['Primary Artist', 'Vocalist', 'Arranger', 'Executive Producer', 'Artwork'] },
  ],
  credits: [], highlights: [MORNING_AUX], sounds: [],
  collaborators: [], groups: [], connections: 0, mutual: [], availability: null, live: null, cities: ['Birmingham'],
};

const sound = (id: string, key: string, src: string, title: string, art: string | null, meta: string[], more: Partial<LabSound> = {}): LabSound =>
  ({ ex: true, id, src, title, by: 'Bogo', art, duration: m[key]!.duration, peaks: m[key]!.peaks, meta, ...more });

/** The same profile once the newer parts of Opus are in use. Every addition is `ex: true`. */
const full: LabProfile = {
  ...real, id: 'full',
  since: { v: 2019, ex: true }, genres: [{ v: 'Hip-Hop', ex: true }, { v: 'R&B', ex: true }],
  sounds: [
    sound('s-scenic-b', 'scenic', aScenic, 'Scenic · B-side', scenic.src, ['Hip-Hop', '84 BPM', 'F major'], { kind: 'demo', looking: 'Looking for a vocalist' }),
    sound('s-late', 'night', aNight, 'Late Light', null, ['Ambient', '72 BPM'], { kind: 'demo', looking: 'Feedback' }),
    sound('s-memo', 'sketch', aSketch, 'Voice memo, Dec 9', null, [], { kind: 'voice-memo', note: 'Only you' }),
    sound('s-loop', 'loop', aLoop, 'Dust kit 92', null, ['100 BPM', 'Loop'], { kind: 'drum-loop', loop: true }),
  ],
  credits: [
    { ex: true, title: 'Porchlight', artist: 'Noa Calder', year: 2026, roles: ['Producer', 'Mixing Engineer'], standing: 'Confirmed' },
    { ex: true, title: 'Slow Tide', artist: 'Imani Cole', year: 2025, roles: ['Songwriter'], standing: 'Confirmed' },
    { ex: true, title: 'Red Clay Radio', artist: 'Dre Halston', year: 2025, roles: ['Recording Engineer'], standing: 'Self-reported' },
  ],
  highlights: [
    { ...MORNING_AUX, pinned: true },
    { ex: true, title: 'Scenic, the room it was made in', url: 'https://example.com/press/scenic', caption: 'A press piece, shown with a picture the artist chose.', cover: pRoom.src },
    { ex: true, title: 'Behind the cover', url: 'https://www.instagram.com/lenymbogo/', caption: 'Behind the scenes.', cover: pScenic.src },
    { ex: true, title: 'On making Scenic', url: 'https://open.spotify.com/episode/example', caption: 'A podcast conversation.', cover: pSeated.src },
  ],
  collaborators: [
    { ex: true, name: 'Noa Calder', role: 'Vocalist', city: 'Atlanta', photo: exVocalist.src, works: 2 },
    { ex: true, name: 'Dre Halston', role: 'Producer', city: 'Birmingham', photo: exProducer.src, works: 1 },
    { ex: true, name: 'Imani Cole', role: 'Songwriter', city: 'Nashville', photo: exSongwriter.src, works: 1 },
    { ex: true, name: 'Theo Marsh', role: 'Mixing Engineer', city: 'London', photo: exMix.src, works: 1 },
  ],
  groups: [{ ex: true, name: 'Opus Collective', kind: 'Collective', city: 'Birmingham', members: 12 }],
  connections: 48, connectionsEx: true,
  mutual: [{ name: 'Noa Calder', photo: exVocalist.src }, { name: 'Dre Halston', photo: exProducer.src }],
  availability: { ex: true, status: 'Open to sessions', kinds: 'Remote and in person · Recording, Production', next: 'Tue 10:00 AM' },
  live: { ex: true, title: 'Scenic B-sides', kind: 'Remote Session', people: 3, faces: [exVocalist.src, exProducer.src] },
  cities: ['Birmingham', 'Atlanta', 'Nashville', 'London'],
};

/** A creative with very little on their profile: credits only, no photo, no releases. Entirely invented and labelled. */
const limited: LabProfile = {
  id: 'limited', example: true, name: 'Tessa Lane', handle: 'tessalane', role: 'Mixing Engineer', city: 'Nashville, Tennessee', cityName: 'Nashville',
  bio: '', verified: false, founder: false, photo: null, photoGlow: null, photos: [], links: [], specialties: ['Mixing Engineer'], onOpus: 'December 2026', since: null, genres: [],
  featured: null, releases: [],
  credits: [{ title: 'Paper Harbor', artist: 'June Avery', year: 2026, roles: ['Mixing Engineer'], standing: 'Self-reported' }],
  highlights: [], sounds: [], collaborators: [], groups: [], connections: 0, mutual: [], availability: null, live: null, cities: ['Nashville'],
};

export const LAB_PROFILES = { real, full, limited } as const;
