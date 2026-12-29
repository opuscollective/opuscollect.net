/**
 * Explore, the rules: "Home is where I see what the people I know are doing. Explore is where I find the people I
 * should know" (Bogo 2026-12-28). Its atom is a person with their work attached, never a loose piece of artwork.
 * Pure (tests: tests/explore.test.ts); what is real is gathered by src/server/explore.ts.
 */
import { GIVES } from './discover.ts';
import { SPECIALTY_BY_ID, familyOf } from '../data/taxonomy.ts';

export interface XWork { id: string; href: string; title: string; artist: string; kind: string; year: string; cover: string | null; music: boolean; saved: boolean }
export interface XSound {
  id: string; href: string; title: string; by: string; byHref: string | null; kind: string; cover: string; drawn: boolean; src: string; ms: number; peaks: number[] | null;
  bpm: number | null; mkey: string; genre: string; needs: string[]; saved: boolean;
}
export interface XSession {
  id: string; href: string; title: string; host: { name: string; href: string | null; photo: string | null }; city: string; remote: boolean; lookingFor: string; live: boolean; startAt: number; when: string;
  spots: number; left: number; faces: (string | null)[]; seat: Seat;
}
export type Seat = 'none' | 'asked' | 'in' | 'invited' | 'full';
/** `asked`: they asked this member, and are waiting for the answer. */
export type Tie = 'none' | 'pending' | 'asked' | 'connected';
export interface XPerson {
  pid: string; name: string; handle: string; href: string; /** Their own photograph; null when they have none. */ photo: string | null; role: string; roleKey: string; city: string; region: string; genres: string[]; verified: boolean;
  why: string; tie: Tie; follows: boolean; mutual: number; hire: { href: string; title: string; price: string } | null;
  works: XWork[]; sound: XSound | null; live: XSession | null;
}
export interface XPost { id: string; href: string; body: string; pic: string | null; by: { name: string; href: string; photo: string | null }; at: number }
export interface XOffer { key: string; href: string; title: string; line: string; price: string; by: string; photo: string | null; wanted: boolean }
export interface XStudio { href: string; name: string; city: string; photo: string | null; line: string }
export interface XDiscipline { id: string; label: string; n: number; q: string }
export interface XPage {
  me: { uid: string; first: string; city: string };
  people: XPerson[]; live: XSession[]; soon: XSession[]; releases: XWork[]; sounds: XSound[]; posts: XPost[]; offers: XOffer[]; studios: XStudio[]; disciplines: XDiscipline[];
  /** People in the member's own city, or the nearest ones when there are none (`near`). Null when the member shows no city or nobody shares one. */
  around: { city: string; href: string; near: boolean; people: XPerson[] } | null;
}

export interface Rankable { key: string; at: number; roleKey: string; genres: string[]; city: string; mutual: number; tie: Tie; verified: boolean; photo: boolean; plays: boolean; live: boolean; hire: boolean }
export interface Me { roles: string[]; genres: string[]; city: string; seeks: string[] }

const MONTH = 30 * 86_400_000;
const low = (s: string) => s.toLowerCase();

/** Roles that need one another to finish a record. Symmetric; the same role is not complementary to itself. */
const PAIRS: [string, string[]][] = [
  ['recording-artist', ['producer', 'songwriter', 'mixing-engineer', 'mastering-engineer', 'photographer', 'videographer', 'composer', 'graphic-designer', 'dj', 'instrumentalist']],
  ['vocalist', ['producer', 'songwriter', 'composer', 'mixing-engineer', 'instrumentalist']],
  ['producer', ['vocalist', 'songwriter', 'mixing-engineer', 'instrumentalist', 'dj']],
  ['songwriter', ['producer', 'composer', 'instrumentalist']],
  ['photographer', ['model', 'stylist', 'makeup-artist', 'graphic-designer']],
];
export function complements(a: string, b: string): boolean {
  const x = familyOf(a), y = familyOf(b);
  return x !== y && PAIRS.some(([k, v]) => (k === x && v.includes(y)) || (k === y && v.includes(x)));
}
/** A small steady shuffle: the same all day, different tomorrow, so nobody holds a place only by being first. */
export function daily(key: string, t: number): number {
  let h = 2166136261;
  for (const c of key + ':' + Math.floor(t / 86_400_000)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h / 4294967296;
}

/**
 * Who to meet, best first. Someone in an open Session leads; then what makes a person worth stopping for: something to
 * hear, a craft that completes yours, people in common, your city, your sound. New members get a hand up. No follower
 * counts, no verified boost beyond a tie-break. People already in the member's network come after everyone else:
 * Explore looks outward, but a small Opus should never be an empty one.
 */
export function rankPeople<T extends Rankable>(people: T[], me: Me, t: number): { item: T; why: string; score: number }[] {
  const mine = new Set(me.genres.map(low));
  return people.map((p) => {
    const shared = p.genres.filter((g) => mine.has(low(g))), pairs = me.roles.some((r) => complements(r, p.roleKey)), near = !!me.city && p.city === me.city, sought = me.seeks.includes(p.roleKey), fresh = t - p.at < MONTH;
    const score = (p.live ? 9 : 0) + (sought ? 5 : 0) + (p.plays ? 4 : 0) + (pairs ? 3 : 0) + Math.min(p.mutual, 3) * 1.5 + (near ? 3 : 0) + Math.min(shared.length, 2) * 1.5 + (p.photo ? 2 : 0) + (fresh ? 1.5 : 0) + (p.hire ? 0.5 : 0) + (p.verified ? 0.25 : 0)
      + daily(p.key, t) - (p.tie === 'connected' ? 40 : p.tie === 'pending' ? 20 : 0);
    // One reason, the most human one. Nothing when there is none: never a made-up compliment.
    const why = p.tie === 'connected' ? 'In your network' : p.tie === 'asked' ? 'Asked to connect with you' : p.mutual ? (p.mutual === 1 ? '1 mutual connection' : p.mutual + ' mutual connections') : near ? 'In ' + me.city + ', like you' : sought ? 'What you’re looking for'
      : shared.length ? (shared.length > 1 ? 'You both make ' + shared[0] + ' and ' + shared[1] : 'You both make ' + shared[0]) : fresh ? 'New on Opus' : '';
    return { item: p, why, score };
  }).sort((a, b) => b.score - a.score);
}

/** One from each maker before a second from anyone, newest first within each: twenty singles by one person are one voice. */
export function takeTurns<T>(items: T[], who: (x: T) => string, max: number): T[] {
  const lines = new Map<string, T[]>();
  for (const x of items) (lines.get(who(x)) ?? lines.set(who(x), []).get(who(x))!).push(x);
  const out: T[] = [];
  for (let i = 0; out.length < max; i++) {
    let any = false;
    for (const l of lines.values()) if (l[i] !== undefined && out.length < max) { out.push(l[i]!); any = true; }
    if (!any) break;
  }
  return out;
}

/** Sounds asking for something this member can give come first, then the newest. */
export function rankSounds<T extends { needs: string[]; at: number }>(sounds: T[], me: Me): T[] {
  const give = new Set(me.roles.flatMap((r) => GIVES[r] ?? []));
  return [...sounds].sort((a, b) => Number(b.needs.some((n) => give.has(n))) - Number(a.needs.some((n) => give.has(n))) || Number(!!b.needs.length) - Number(!!a.needs.length) || b.at - a.at);
}

export const kmApart = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
export const roleLabel = (k: string) => SPECIALTY_BY_ID.get(k)?.label ?? '';
/** A specialty in the plural, as people say it: "Producers", not "Music Producers". */
export const manyOf = (r: string) => { const s = r.replace(/^Music (?=Producer)/, ''); return /(s|x|ch)$/.test(s) ? s : s.replace(/y$/, 'ie') + 's'; };
/** The specialties somebody here works in, most people first. A word opens those people, so none of them opens nothing. */
export function bySpecialty(people: { roleKey: string; role: string }[], max = 14): XDiscipline[] {
  const n = new Map<string, XDiscipline>();
  for (const p of people) if (p.roleKey && p.role) { const d = n.get(p.roleKey); if (d) d.n++; else n.set(p.roleKey, { id: p.roleKey, label: manyOf(p.role), n: 1, q: manyOf(p.role) }); }
  return [...n.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, max);
}
/** What pressing a Session does, said plainly. */
export const seatLabel = (s: Pick<XSession, 'seat' | 'live'>) => (s.seat === 'in' ? 'Open session' : s.seat === 'invited' ? 'Answer invite' : s.seat === 'asked' ? 'Asked to join' : s.seat === 'full' ? 'Session is full' : 'Ask to join');
export const roomLine = (s: XSession) => [s.remote ? 'Remote' : s.city, s.left > 0 ? s.left + (s.left === 1 ? ' place left' : ' places left') : 'Full'].filter(Boolean).join(' · ');
