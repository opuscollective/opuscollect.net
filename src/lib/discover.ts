/**
 * Discover: the rules, with no database in them (tests/discover.test.ts).
 *
 * Discover is where a member goes to see what is happening on Opus that is relevant to them, regardless of place
 * (World is "who and what is where"). Bogo 2026-12-12: musically driven, actionable, not an engagement feed; "the
 * objective is meaningful creative outcomes, not maximizing scrolling time". So:
 *  - the feed is finite: a handful of blocks, each a different presentation, then an honest end;
 *  - ranking is a few plain points from first-party signals the member can see and change: what they said they are
 *    looking for, their specialty, city, genres and connections. No learning, no tracking of what they tap, nothing
 *    from private Demos, messages or files;
 *  - every item carries the one true reason it is there (`why`), and can be hidden;
 *  - nothing is invented. A quiet Opus gets a shorter feed and real things to do, never padding.
 */

/** What a member can say they are looking for (Lorenzo's idea, Bogo 2026-12-12). Set in Your interests (and seeded from the
 * intention asked once on /start, `lookingFromIntent`); never asked inside the feed (Bogo 2026-12-14, mobile pass). */
export interface Looking {
  key: string;
  /** As the answer to "What are you looking for right now?". */
  label: string;
  /** In a sentence: "You’re looking for a producer". */
  noun: string;
  /** Primary specialties that answer it. */
  specialties?: string[];
  /** Which block it brings forward. */
  block?: BlockKey;
  /** Only offered once that part of Opus has real content. */
  needs?: 'offers';
}
export const LOOKING: Looking[] = [
  { key: 'producer', label: 'A producer', noun: 'a producer', specialties: ['producer', 'composer'], block: 'people' },
  { key: 'engineer', label: 'An audio engineer', noun: 'an audio engineer', specialties: ['audio-engineer', 'mixing-engineer', 'mastering-engineer'], block: 'people' },
  { key: 'vocalist', label: 'A featured vocalist', noun: 'a featured vocalist', specialties: ['vocalist', 'recording-artist'], block: 'people' },
  { key: 'studio', label: 'A recording studio', noun: 'a recording studio', block: 'studios' },
  { key: 'demos', label: 'Unfinished music to collaborate on', noun: 'unfinished music to work on', block: 'demos' },
  { key: 'paid', label: 'Professional opportunities', noun: 'paid work', block: 'opportunities', needs: 'offers' },
  { key: 'explore', label: 'Just exploring', noun: 'nothing in particular' },
];
const LOOKING_BY = new Map(LOOKING.map((l) => [l.key, l]));
export const lookingOf = (k: string) => LOOKING_BY.get(k) ?? null;
/** Stored keys to known keys, in the catalogue's order. "Just exploring" stands alone: it clears the rest. */
export function parseLooking(v: unknown): string[] {
  const set = new Set(Array.isArray(v) ? v.map(String) : []);
  const keys = LOOKING.map((l) => l.key).filter((k) => set.has(k));
  return keys.includes('explore') && keys.length > 1 ? keys.filter((k) => k !== 'explore') : keys;
}

/** What the member has told Discover. Kept per member, private, in one small record. */
export interface Prefs { looking: string[]; /** When they last answered the question (0 = never). */ askedAt: number; /** "Not now" in a row since their last answer. */ passes: number; /** Keys of items they hid, oldest first. */ hidden: string[] }
export const NO_PREFS: Prefs = { looking: [], askedAt: 0, passes: 0, hidden: [] };
export const HIDDEN_MAX = 400;
const KEY_RE = /^(demo|person|session|work|studio|service|opportunity):[A-Za-z0-9_-]{1,64}$/;
export const isItemKey = (k: unknown): k is string => typeof k === 'string' && KEY_RE.test(k);
export function parsePrefs(raw: unknown): Prefs {
  let o: Record<string, unknown> = {};
  try { o = (typeof raw === 'string' ? JSON.parse(raw) : raw) ?? {}; } catch { /* a damaged record reads as empty */ }
  if (typeof o !== 'object') o = {};
  return { looking: parseLooking(o.looking), askedAt: Number(o.askedAt) > 0 ? Number(o.askedAt) : 0, passes: Math.min(PASSES_MAX, Math.max(0, Math.floor(Number(o.passes)) || 0)), hidden: (Array.isArray(o.hidden) ? o.hidden : []).filter(isItemKey).slice(-HIDDEN_MAX) };
}
export const withHidden = (p: Prefs, key: string, on: boolean): Prefs => ({ ...p, hidden: [...p.hidden.filter((k) => k !== key), ...(on ? [key] : [])].slice(-HIDDEN_MAX) });

/**
 * When Discover may nudge the member to revisit their interests (Bogo 2026-12-13: two weeks is a minimum cooldown, not
 * a schedule; contextual; respect dismissals; no unnecessary interruptions). Since the 2026-12-14 mobile pass the
 * question is never drawn inside the feed: a due nudge is only a quiet dot on the Your interests button.
 * 'first' = never answered (and nothing seeded from /start). 'again' = only when there is a reason: they answered and
 * nothing on the page serves that answer any more, or they said "just exploring" or passed. Never inside the cooldown.
 * Closing the sheet without saving while the dot shows is a "Not now": each doubles the wait (2, 4, 8 weeks) and after
 * three in a row it never shows again. The answers can always be changed in Your interests, which never waits.
 */
export const ASK_AGAIN_MS = 14 * 86_400_000;
export const PASSES_MAX = 3;
export type Ask = false | 'first' | 'again';
export function askDue(p: Prefs, t: number, served: boolean): Ask {
  if (!p.askedAt) return 'first';
  if (p.passes >= PASSES_MAX) return false;
  if (t - p.askedAt <= ASK_AGAIN_MS * 2 ** p.passes) return false;
  const specific = p.looking.some((k) => k !== 'explore');
  return specific && served ? false : 'again';
}
/**
 * The intention asked once on /start (src/lib/intent.ts) is the first answer to "what are you looking for", so nobody
 * is asked twice. Only intentions with a clear match set an answer; the rest count as answered with nothing specific.
 */
const FROM_INTENT: Record<string, string[]> = { finish: ['demos'], studio: ['studio'], explore: ['explore'] };
export const lookingFromIntent = (intent: string) => parseLooking(FROM_INTENT[intent] ?? []);
/** Seed a never-answered record from the intention; anything already answered is left alone. */
export function seedFromIntent(p: Prefs, intent: string | null | undefined, t: number): Prefs | null {
  if (p.askedAt || !intent) return null;
  return { ...p, looking: lookingFromIntent(intent), askedAt: t, passes: 0 };
}
/** Is anything on the page for what they said they want? `people` = the specialties of the people shown. */
export function served(looking: string[], counts: Partial<Record<BlockKey, number>>, people: string[]): boolean {
  return looking.some((k) => {
    const l = lookingOf(k);
    if (!l?.block) return false;
    if (l.specialties) return people.some((s) => l.specialties!.includes(s));
    return (counts[l.block] ?? 0) + (l.block === 'demos' ? counts.lead ?? 0 : 0) > 0;
  });
}

/** What Discover knows about the member it is drawn for. All of it is on their own profile or said to Discover. */
export interface Viewer {
  userId: string;
  /** Primary specialty key, then the others. */
  specialties: string[];
  genres: string[];
  city: string;
  /** User ids: accepted connections, and anyone with a request open either way. */
  connected: Set<string>;
  pending: Set<string>;
  looking: string[];
}

/** What a Demo can need (src/lib/demos.ts NEEDS) that each specialty can give. */
export const GIVES: Record<string, string[]> = {
  producer: ['production'], composer: ['production', 'instrumentation'], arranger: ['instrumentation'], instrumentalist: ['instrumentation'],
  'recording-artist': ['feature', 'vocals'], vocalist: ['vocals', 'feature'], songwriter: ['songwriting'],
  'audio-engineer': ['engineering'], 'mixing-engineer': ['mixing'], 'mastering-engineer': ['mastering'],
};
export const givesOf = (specialties: string[]) => [...new Set(specialties.flatMap((s) => GIVES[s] ?? []))];

/** `why` is the one true reason, kept short; '' when the only reason would be "it is on Opus" (nothing is drawn then). */
export interface Ranked<T> { item: T; score: number; why: string }
const lower = (s: string) => s.trim().toLowerCase();
const sameCity = (a: string, b: string) => !!a && !!b && lower(a) === lower(b);
const wants = (v: Viewer, k: string) => v.looking.includes(k);
/** Highest score first; the newest breaks a tie, then the key, so the order never shuffles between two loads. */
function order<T extends { key: string; at: number }>(rows: Ranked<T>[]): Ranked<T>[] {
  return rows.sort((a, b) => b.score - a.score || b.item.at - a.item.at || (a.item.key < b.item.key ? -1 : 1));
}

// ---- Demos ---------------------------------------------------------------------------------------------------------
export interface DemoFacts { key: string; at: number; ownerId: string; ownerName: string; ownerCity: string; needs: string[]; needLabels: Record<string, string>; genre: string }
/** Points: it needs what you do 5; you said you want unfinished music 2; from a connection 2; your city 2; a genre you make 1. */
export function rankDemos<T extends DemoFacts>(demos: T[], v: Viewer): Ranked<T>[] {
  const gives = givesOf(v.specialties), genres = new Set(v.genres.map(lower));
  return order(demos.map((d) => {
    const match = d.needs.find((n) => gives.includes(n));
    const known = v.connected.has(d.ownerId), near = sameCity(d.ownerCity, v.city), genre = !!d.genre && genres.has(lower(d.genre));
    const open = d.needs.includes('feedback') || d.needs.includes('collab');
    const score = (match ? 5 : 0) + (wants(v, 'demos') ? 2 : 0) + (known ? 2 : 0) + (near ? 2 : 0) + (genre ? 1 : 0) + (open && !match ? 1 : 0);
    const why = match ? `Needs ${lower(d.needLabels[match] ?? match)}, which you do`
      : known ? 'Your connection'
      : near ? 'Your city'
      : genre ? `${d.genre}, your genre`
      : wants(v, 'demos') ? 'What you’re looking for'
      : d.needs.includes('feedback') ? 'Open for feedback' : '';
    return { item: d, score, why };
  }));
}

// ---- People --------------------------------------------------------------------------------------------------------
export interface PersonFacts { key: string; at: number; userId: string; specialty: string; specialtyLabel: string; genres: string[]; city: string; mutual: number }
const MONTH = 30 * 86_400_000;
/**
 * Points: the kind of person you said you're looking for 5; your city 3; each mutual connection 2 (up to 3); each
 * shared genre 1 (up to 2); a different specialty from yours 1 (people look for what they are not). People already
 * connected or asked are left out. Someone with no reason at all appears only as one of the newest members, and
 * only to fill a short row: a small Opus still has people worth meeting.
 */
export function rankPeople<T extends PersonFacts>(people: T[], v: Viewer, t: number, fill = 4): Ranked<T>[] {
  const genres = new Set(v.genres.map(lower));
  const sought = LOOKING.filter((l) => l.specialties && wants(v, l.key));
  const rows = people.filter((p) => p.userId !== v.userId && !v.connected.has(p.userId) && !v.pending.has(p.userId)).map((p) => {
    const hit = sought.find((l) => l.specialties!.includes(p.specialty));
    const near = sameCity(p.city, v.city), shared = p.genres.filter((g) => genres.has(lower(g)));
    const mutual = Math.max(0, p.mutual);
    const score = (hit ? 5 : 0) + (near ? 3 : 0) + Math.min(mutual, 3) * 2 + Math.min(shared.length, 2) + (hit || near || mutual || shared.length ? Number(!!v.specialties[0] && p.specialty !== v.specialties[0]) : 0);
    const why = hit ? `You’re looking for ${hit.noun}`
      : mutual ? `${mutual} mutual ${mutual === 1 ? 'connection' : 'connections'}`
      : near ? 'Your city'
      : shared.length ? `Also makes ${shared[0]}`
      : t - p.at < MONTH ? 'New on Opus' : '';
    return { item: p, score, why };
  });
  const ranked = order(rows.filter((r) => r.score > 0));
  if (ranked.length >= fill) return ranked;
  const rest = rows.filter((r) => r.score === 0).sort((a, b) => b.item.at - a.item.at || (a.item.key < b.item.key ? -1 : 1));
  return [...ranked, ...rest.slice(0, fill - ranked.length)];
}

// ---- Sessions ------------------------------------------------------------------------------------------------------
export interface SessionFacts { key: string; at: number; hostId: string; hostName: string; city: string; remote: boolean; lookingFor: string; live: boolean }
/** Words a host might type in "Looking for" for each specialty. */
const SOUGHT_WORDS: Record<string, string[]> = {
  producer: ['producer', 'beat', 'production'], composer: ['composer'], vocalist: ['vocal', 'singer', 'feature'], 'recording-artist': ['artist', 'rapper', 'feature', 'verse'],
  songwriter: ['writer', 'topline', 'songwrit'], 'audio-engineer': ['engineer'], 'mixing-engineer': ['mix', 'engineer'], 'mastering-engineer': ['master'],
  instrumentalist: ['guitar', 'bass', 'keys', 'drum', 'player', 'instrument'], dj: ['dj'],
};
/** Points: it is looking for what you do 4; hosted by a connection 3; in your city 2 (a remote one is open to everyone, 1). */
export function rankSessions<T extends SessionFacts>(sessions: T[], v: Viewer): Ranked<T>[] {
  return sessions.filter((s) => s.hostId !== v.userId).map((s) => {
    const text = lower(s.lookingFor);
    const match = !!text && v.specialties.some((sp) => (SOUGHT_WORDS[sp] ?? []).some((w) => text.includes(w)));
    const known = v.connected.has(s.hostId), near = sameCity(s.city, v.city) && !s.remote;
    const score = (match ? 4 : 0) + (known ? 3 : 0) + (near ? 2 : 0) + (s.remote ? 1 : 0);
    const why = match ? `Looking for ${s.lookingFor.trim()}` : known ? 'Your connection hosts' : near ? 'Your city' : s.remote ? 'Open to anyone' : '';
    return { item: s, score, why };
    // Live ones are ordered by relevance; upcoming ones by relevance, then the soonest.
  }).sort((a, b) => b.score - a.score || (a.item.live ? b.item.at - a.item.at : a.item.at - b.item.at) || (a.item.key < b.item.key ? -1 : 1));
}

// ---- Works, studios, offers ----------------------------------------------------------------------------------------
export interface WorkFacts { key: string; at: number; ownerId: string; ownerName: string }
/** Finished music: from people you know first, then the newest. */
export function rankWorks<T extends WorkFacts>(works: T[], v: Viewer): Ranked<T>[] {
  return order(works.filter((w) => w.ownerId !== v.userId).map((w) => {
    const known = v.connected.has(w.ownerId);
    return { item: w, score: known ? 3 : 0, why: known ? 'Your connection' : '' };
  }));
}
export interface StudioFacts { key: string; at: number; city: string }
/** Studios: your city first. */
export function rankStudios<T extends StudioFacts>(studios: T[], v: Viewer): Ranked<T>[] {
  return order(studios.map((s) => {
    const near = sameCity(s.city, v.city);
    return { item: s, score: (near ? 5 : 0), why: near ? 'Your city' : wants(v, 'studio') ? 'What you’re looking for' : '' };
  }));
}
export interface OfferFacts { key: string; at: number; kind: 'service' | 'opportunity'; personId: string; personName: string; category?: string; city?: string; remote?: boolean }
/**
 * Paid things, filled by the Services work (src/server/discover-sources.ts). A service is ranked by what the member
 * said they are looking for; an opportunity by whether it needs what the member does. Points: that match 5; a
 * connection 2; your city 2.
 */
export function rankOffers<T extends OfferFacts>(offers: T[], v: Viewer): Ranked<T>[] {
  const gives = givesOf(v.specialties);
  const soughtNeeds = new Set(LOOKING.filter((l) => l.specialties && wants(v, l.key)).flatMap((l) => givesOf(l.specialties!)));
  return order(offers.filter((o) => o.personId !== v.userId).map((o) => {
    const match = !!o.category && (o.kind === 'opportunity' ? gives.includes(o.category) : soughtNeeds.has(o.category));
    const known = v.connected.has(o.personId), near = !!o.city && sameCity(o.city, v.city);
    const why = match ? (o.kind === 'opportunity' ? 'In what you do' : 'What you’re looking for') : known ? 'Your connection' : near ? 'Your city' : '';
    return { item: o, score: (match ? 5 : 0) + (known ? 2 : 0) + (near ? 2 : 0), why };
  }));
}

// ---- The page: which blocks, in what order -------------------------------------------------------------------------
export type BlockKey = 'live' | 'lead' | 'people' | 'demos' | 'upcoming' | 'services' | 'opportunities' | 'works' | 'studios';
/** The usual order: what is happening now, something to hear, someone to meet, then the rest. */
const BASE: BlockKey[] = ['live', 'lead', 'people', 'demos', 'upcoming', 'opportunities', 'services', 'works', 'studios'];
export interface Plan {
  /** Blocks that have something real in them, in the order they are drawn. */
  blocks: BlockKey[];
  /** Few real things in total: the end says so plainly. */
  thin: boolean;
  empty: boolean;
}
export const THIN_UNDER = 6;
/**
 * `counts` = how many real items each block has. Empty blocks are dropped. What the member is looking for comes
 * forward (right after anything live). The question is no longer placed in the feed (see `askDue`).
 */
export function plan(counts: Partial<Record<BlockKey, number>>, looking: string[]): Plan {
  const has = BASE.filter((b) => (counts[b] ?? 0) > 0);
  const front = new Set<BlockKey>();
  for (const k of looking) { const b = lookingOf(k)?.block; if (b) { front.add(b); if (b === 'demos') front.add('lead'); } }
  const rank = (b: BlockKey) => (b === 'live' ? 0 : front.has(b) ? 1 : 2);
  const blocks = has.map((b, i) => ({ b, i })).sort((x, y) => rank(x.b) - rank(y.b) || x.i - y.i).map((x) => x.b);
  const total = has.reduce((n, b) => n + (counts[b] ?? 0), 0);
  return { blocks, thin: total < THIN_UNDER, empty: total === 0 };
}

/** "A producer and a recording studio", for the line that says what the feed is tuned for. */
export function lookingLine(looking: string[]): string {
  const nouns = looking.map((k) => lookingOf(k)).filter((l): l is Looking => !!l && l.key !== 'explore').map((l) => l.noun);
  if (!nouns.length) return '';
  return nouns.length === 1 ? nouns[0]! : nouns.slice(0, -1).join(', ') + ' and ' + nouns[nouns.length - 1];
}
