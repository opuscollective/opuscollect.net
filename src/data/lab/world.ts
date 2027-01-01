/**
 * Example people for previewing World at different sizes (Bogo 2027-01-01: "Use realistic fixture data only in private
 * previews"): `/world?people=none|1|50|many`. Preview and local builds only: `worldFixture` answers null on production, so
 * nothing here can reach the live site or its counts. Names are invented; the pictures are labelled placeholder photographs
 * (public/images/placeholders/SOURCES.md). Everyone stands at their city's public centre, like a real member.
 */
import { CITIES } from '../cities.ts';
import type { Listing, MusicianListing, StudioListing } from '../../types/directory';
import type { Specialty } from '../specialties.ts';
import type { HapRow } from '../../server/happening';
import type { Population } from '../../lib/population.ts';

const FIRST = ['Maya', 'Dre', 'Amara', 'Theo', 'Kira', 'Jules', 'Noor', 'Eli', 'Priya', 'Marcus', 'Cora', 'Tobi', 'Lena', 'Sam', 'Ines', 'Kofi', 'Ana', 'Devin', 'Yuki', 'Rafael', 'Zuri', 'Miles', 'Hana', 'Owen', 'Imani'];
const LAST = ['Okafor', 'Halston', 'Reyes', 'Marsh', 'Bell', 'Tran', 'Haddad', 'Brooks', 'Nair', 'Lee', 'James', 'Adeyemi', 'Voss', 'Whitfield', 'Duarte', 'Mensah', 'Castillo', 'Price', 'Tanaka', 'Lima', 'Wanjiru', 'Carter', 'Sato', 'Grant', 'Cole'];
const ROLES: Specialty[] = ['producer', 'recording-artist', 'photographer', 'vocalist', 'producer', 'songwriter', 'mixing-engineer', 'recording-artist', 'graphic-designer', 'producer', 'videographer', 'dj', 'recording-artist', 'instrumentalist'];
/** How many of the first fifty are in each city. Birmingham has one on purpose, and five keep their city to themselves. */
const FIFTY: [string, number][] = [['Birmingham', 1], ['Atlanta', 9], ['Los Angeles', 6], ['New York', 6], ['London', 5], ['Lagos', 4], ['Toronto', 3], ['Tokyo', 2], ['Paris', 2], ['Houston', 2], ['Accra', 2], ['São Paulo', 1], ['Seoul', 1], ['Sydney', 1]];
const DAY = 86_400_000;

/** One in five has no picture yet, as on Opus. Among the first fifty no face is used twice; a larger world has to use them again. */
const FACES = 42;
const face = (i: number) => (i % 5 === 3 ? 0 : (i - Math.floor((i + 1) / 5)) % FACES + 1);

function person(i: number, city: string): MusicianListing {
  const c = CITIES.find((x) => x.name === city), pic = face(i);
  return {
    id: `fx-${i}`, kind: 'musician', slug: `example-${i}`, name: i === 13 ? 'Alexandria Montgomery-Washington' : `${FIRST[i % 25]} ${LAST[(i * 3 + Math.floor(i / 25)) % 25]}`,
    photo: pic ? `/images/placeholders/people/${String(pic).padStart(2, '0')}.jpg` : undefined,
    location: c ? { city: c.name, region: c.region, country: c.country, countryName: c.countryName, lat: c.lat, lng: c.lng, precision: 'approximate' } : { city: '', country: '', lat: 0, lng: 0, precision: 'hidden' },
    onMap: !!c, joined: Date.now() - i * (DAY / 3) - DAY / 8, primarySpecialty: ROLES[i % ROLES.length]!, specialties: [], genres: [['R&B', 'Soul'], ['Hip-Hop'], ['Afrobeats'], ['Electronic', 'House'], ['Indie']][i % 5]!,
    verification: i % 9 === 4 ? 'verified' : 'none', isSample: true, quiet: true,
  };
}
function studio(i: number, name: string, city: string): StudioListing {
  const c = CITIES.find((x) => x.name === city)!;
  return {
    id: `fx-${i}`, kind: 'studio', slug: `example-${i}`, name, location: { city: c.name, region: c.region, country: c.country, countryName: c.countryName, lat: c.lat, lng: c.lng, precision: 'approximate' },
    studioType: 'commercial', services: ['Recording', 'Mixing'], equipment: [], verification: 'none', plan: 'none', acceptsBookingRequests: true, isSample: true, quiet: true,
  };
}
/** The cities in turn, so the newest members come from everywhere. */
const mix = (left: [string, number][]) => { const out: string[] = []; for (let any = true; any;) { any = false; for (const e of left) if (e[1]-- > 0) { out.push(e[0]); any = true; } } return out; };

function people(asked: string): Listing[] | null {
  if (asked === 'none') return [];
  if (asked === '1') return [person(0, 'Birmingham')];
  const studios = [studio(9001, 'Red Mountain Sound', 'Birmingham'), studio(9002, 'Westside Room', 'Atlanta'), studio(9003, 'Lantern Studios', 'London'), studio(9004, 'Marina Tracking', 'Lagos')];
  // The larger world begins with the same fifty, so one example person is the same person in all of them (and in their preview).
  const fifty = mix([...FIFTY, ['', 5]].map((e) => [...e] as [string, number])).map((c, i) => person(i, c));
  if (asked === '50') return [...fifty, ...studios];
  if (asked === 'many') return [...fifty, ...Array.from({ length: 1248 - fifty.length }, (_, k) => { const i = k + fifty.length; return person(i, CITIES[(i * i + i * 5) % CITIES.length]!.name); }), ...studios];
  return null;
}

/** The example World asked for by `?people=`, or null when this build may not show examples (production) or none was asked. */
export function worldFixture(siteEnv: string | undefined, asked: string | null): { listings: Listing[]; population: Population } | null {
  if (!asked || (siteEnv !== 'preview' && siteEnv !== 'development')) return null;
  const listings = people(asked);
  if (!listings) return null;
  const cities = new Map<string, Population['cities'][number]>();
  const who = listings.filter((l) => l.kind === 'musician');
  for (const { location: l } of who) {
    if (!l.city) continue;
    const at = cities.get(l.city + l.country) ?? { id: 'example-' + l.city, name: l.city, ...(l.region ? { region: l.region } : {}), countryName: l.countryName ?? l.country, lat: l.lat, lng: l.lng, n: 0 };
    at.n++; cities.set(l.city + l.country, at);
  }
  return { listings, population: { world: who.length, cities: [...cities.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)) } };
}
/** One example listing by id, for its preview card. */
export const fixtureListing = (siteEnv: string | undefined, id: string): Listing | null =>
  worldFixture(siteEnv, 'many')?.listings.find((l) => l.id === id) ?? null;

/** Live Sessions hosted by the example people, for the strip above the directory. Each says it is an example when pressed. */
export function exampleSessions(siteEnv: string | undefined, asked: string): (HapRow & { example: true })[] | null {
  const who = worldFixture(siteEnv, asked)?.listings.filter((l) => l.kind === 'musician' && l.photo && l.location.city);
  if (!who || who.length < 10) return null;
  const made: [number, string, string, number, number][] = [[0, 'Hook ideas for a summer record', 'a vocalist', 3, 6], [2, 'Finishing the second verse', 'a songwriter', 2, 4], [4, 'Drums and bass, from scratch', '', 4, 8], [7, 'Mix notes, live', 'a mixing engineer', 2, 2], [9, 'Afrobeats writing room', 'a producer', 5, 8]];
  return made.map(([i, title, need, taken, spots], k) => ({
    kind: 'session', key: 'example:' + k, when: 'up', at: Date.now() - (k + 1) * 11 * 60_000, href: '#', title, sub: '', host: who[i]!.name, city: who[i]!.location.city, image: who[i]!.photo!,
    faces: who.slice(i + 1, i + 1 + Math.min(3, taken)).map((l) => l.photo ?? null), ...(need ? { need } : {}), taken, spots, remote: true, round: true, tag: 'Session', live: true, example: true,
  }));
}
