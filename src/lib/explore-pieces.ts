/**
 * Explore, second round: what it is made of (Bogo 2026-12-28: "People are the foundation of Opus. Their creativity is the
 * content. Everything else is an extension of that"). The unit is a piece: one thing somebody made, with that somebody
 * attached. A live Session, a release or an event is only ever one more piece, so nothing is missing when there is none.
 * Pure (tests: tests/explore-pieces.test.ts). Drawn by explore-surface.ts.
 *
 * Nothing here needs to be new. A photograph from March is as worth finding as one from today to somebody who has never
 * met the photographer, which is what lets a small Opus stay full.
 */
import { DISCIPLINES, SPECIALTY_BY_ID } from '../data/taxonomy.ts';
import { complements, daily, type Me, type Tie, type XSession, type XSound } from './explore.ts';

export type Medium = 'photo' | 'film' | 'art' | 'sound' | 'words' | 'work' | 'room' | 'place';
/** `w` and `h` are the file's own pixels: how large a picture may be drawn is a fact about the picture. */
export interface Shot { src: string; w: number; h: number; alt: string }
export interface Maker {
  handle: string; name: string; href: string; photo: string | null; role: string; roleKey: string; city: string; genres: string[]; verified: boolean;
  tie: Tie; follows: boolean; /** First names of people the reader knows who know them, only those who show their connections. */ through: string[]; bio: string; at: number;
}
export interface Piece {
  id: string; href: string; medium: Medium; by: Maker; title: string; body: string; shots: Shot[]; at: number; genres: string[];
  sound?: XSound; room?: XSession; /** What this maker did on somebody else's record: "Mixed". */ part?: string; /** An official release, which is contextual. */ release?: boolean;
}

// ---------- pictures as they really are ----------

/** The widest a picture may be drawn, in CSS pixels. A screen draws finer than one pixel per pixel, so a small file stays small instead of going soft. */
export const widest = (s: Pick<Shot, 'w'>) => Math.round(s.w / 1.25);
/** Good enough, and the right shape, to be drawn across the page. Everything else keeps an ordinary place. */
export const cinematic = (s: Pick<Shot, 'w' | 'h'>) => s.w >= 1400 && s.w / s.h >= 1.45 && s.w / s.h <= 2.6;
/** Good enough to lead: large on a phone and beside words on a desk. */
export const leading = (s: Pick<Shot, 'w' | 'h'>) => s.w >= 800;

// ---------- the categories ----------

export type Cat = 'all' | 'people' | 'visual' | 'sound' | 'words';
/** Kinds of making, not kinds of post: a "post" can be any of them, and nobody goes looking for a container. */
export const CATS: [Cat, string][] = [['all', 'For you'], ['people', 'People'], ['visual', 'Visual'], ['sound', 'Sound'], ['words', 'Words']];
const IN: Record<Medium, Cat | null> = { photo: 'visual', film: 'visual', art: 'visual', sound: 'sound', words: 'words', work: 'visual', room: null, place: null };
export const inCat = (p: Piece, c: Cat) => c === 'all' || IN[p.medium] === c;

/** The discipline somebody works in: Music, Photography, Film and video. Specialties are too many to stand in a row. */
export const craftOf = (roleKey: string): string => { const d = SPECIALTY_BY_ID.get(roleKey)?.disciplines[0]; return DISCIPLINES.find((x) => x.id === d)?.label ?? 'Other'; };

// ---------- what this visit is about ----------

/** What the reader did in this visit, kept in the page and gone with it: it only bends what comes next. */
export type Lean = Record<string, number>;
const keysOf = (p: Piece) => ['m:' + p.medium, 'r:' + p.by.roleKey, ...p.genres.map((g) => 'g:' + g.toLowerCase())];
export function leanTo(l: Lean, p: Piece, by = 1): Lean { const n = { ...l }; for (const k of keysOf(p)) n[k] = Math.min(4, (n[k] ?? 0) + by); return n; }

/** How much a piece is worth to this reader. A maker they don't know yet comes before one they do; being recent is worth little. */
export function worth(p: Piece, me: Me, lean: Lean, t: number): number {
  const mine = new Set(me.genres.map((g) => g.toLowerCase())), b = p.by;
  return (me.roles.some((r) => complements(r, b.roleKey)) ? 2 : 0) + Math.min(b.through.length, 3) * 1.2 + (me.seeks.includes(b.roleKey) ? 3 : 0) + (me.city && b.city === me.city ? 1.5 : 0) + (p.genres.some((g) => mine.has(g.toLowerCase())) ? 1.2 : 0)
    + (t - p.at < 14 * 86_400_000 ? 0.8 : 0) + (t - b.at < 30 * 86_400_000 ? 1 : 0) + (p.shots[0] && leading(p.shots[0]) ? 1.2 : 0) + keysOf(p).reduce((n, k) => n + (lean[k] ?? 0) * 0.9, 0) + daily(p.id, t) * 2.5 - (b.tie === 'connected' ? 5 : b.tie === 'pending' ? 1 : 0);
}

/**
 * The running order. Best first, and then variety decides: a maker is not met again until others have been, two pieces of
 * one medium are not neighbours while there is another to put between them, and the first screenful always holds a
 * picture, a sound and some words when there are any, because that is what says what this place is. Disciplines take turns
 * the same way, so a page read by a musician is not a page of musicians. A Session or a release never opens it.
 */
export function weave(pieces: Piece[], me: Me, t: number, lean: Lean = {}, before: Piece[] = []): Piece[] {
  const left = pieces.map((p) => ({ p, s: worth(p, me, lean, t) })).sort((a, b) => b.s - a.s || a.p.id.localeCompare(b.p.id)), out: Piece[] = [], said = [...before];
  const kind = (p: Piece) => IN[p.medium] ?? 'other', total = new Map<string, number>(); for (const { p } of left) total.set(kind(p), (total.get(kind(p)) ?? 0) + 1);
  while (left.length) {
    const at = said.length, near = said.slice(-7).map((p) => p.by.handle), last = said.slice(-1).map(kind)[0], two = said.slice(-2).map(kind), crafts = said.slice(-3).map((p) => craftOf(p.by.roleKey)), seen = new Set(said.slice(0, 4).map(kind));
    let best = 0, top = -Infinity;
    left.forEach(({ p, s }, i) => {
      const k = kind(p), again = near.lastIndexOf(p.by.handle);
      const v = s - (again < 0 ? 0 : 12 + again) - (k === last ? 3 : 0) - (two.length === 2 && two.every((x) => x === k) ? 5 : 0) + (at > 0 && at < 4 && !seen.has(k) ? 8 : 0)
        - (crafts.includes(craftOf(p.by.roleKey)) ? 2.6 : 0) - (at < 6 && (p.medium === 'room' || p.release) ? 100 : 0)
        // Two people on one record are two reasons to see it, not two of the same picture on one screen.
        - (p.title && said.slice(-12).some((x) => x.title === p.title) ? 7 : 0)
        // A kind there is little of is spread through the page instead of being used up at the top.
        + (total.get(k)! / Math.max(1, left.length)) * 3;
      if (v > top) { top = v; best = i; }
    });
    const [g] = left.splice(best, 1); total.set(kind(g!.p), total.get(kind(g!.p))! - 1); out.push(g!.p); said.push(g!.p);
  }
  return out;
}

/** What to look at after this one: the same maker first is on the piece itself, so this is other people, closest first. */
export function close(p: Piece, all: Piece[], max = 6): Piece[] {
  const k = new Set(keysOf(p)), who = new Set([p.by.handle]), out: Piece[] = [];
  for (const { q } of all.filter((q) => q.by.handle !== p.by.handle && q.medium !== 'room' && !(q.title && q.title === p.title)).map((q) => ({ q, n: keysOf(q).filter((x) => k.has(x)).length * 2 + (complements(p.by.roleKey, q.by.roleKey) ? 1.5 : 0) + (q.by.city === p.by.city ? 0.5 : 0) })).sort((a, b) => b.n - a.n || a.q.id.localeCompare(b.q.id))) if (out.length < max && !who.has(q.by.handle)) { who.add(q.by.handle); out.push(q); }
  return out;
}

/** People and what they made, in the order their work was woven. Somebody with nothing up yet is not left out: they are `bare`. */
export function byMaker(order: Piece[], people: Maker[]): { shown: { by: Maker; pieces: Piece[] }[]; bare: Maker[] } {
  const m = new Map<string, Piece[]>(); for (const p of order) if (p.medium !== 'room' && p.medium !== 'place') (m.get(p.by.handle) ?? m.set(p.by.handle, []).get(p.by.handle)!).push(p);
  const who = new Map(people.map((x) => [x.handle, x]));
  return { shown: [...m].filter(([h]) => who.has(h)).map(([h, pieces]) => ({ by: who.get(h)!, pieces: pieces.sort((a, b) => Number(a.medium === 'words') - Number(b.medium === 'words')) })), bare: people.filter((p) => !m.has(p.handle)) };
}
const listed = (a: string[]) => (a.length < 2 ? a[0] ?? '' : a.length === 2 ? a.join(' and ') : a[0] + ', ' + a[1] + ' and ' + (a.length - 2) + ' more');
/** The one true reason to meet somebody, the most human first. Nothing when there is none. */
export function reason(b: Maker, me: Me, t: number): string {
  if (b.tie === 'connected') return 'In your network';
  if (b.through.length) return listed(b.through) + (b.through.length === 1 ? ' knows them' : ' know them');
  if (me.city && b.city === me.city) return 'Also in ' + me.city;
  const g = b.genres.find((x) => me.genres.some((y) => y.toLowerCase() === x.toLowerCase())); if (g) return 'You both make ' + g;
  return t - b.at < 30 * 86_400_000 ? 'New on Opus' : '';
}
