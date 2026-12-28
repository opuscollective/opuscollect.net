/**
 * Explore's search: one engine for the page, the quick panel (Cmd/Ctrl+K) and the playground. Pure (tests:
 * tests/explore-search.test.ts). It is handed a catalogue of things this member may already be shown
 * (src/server/explore.ts applies blocks, audiences and the confirmed-members rule) and returns plain rows.
 *
 * How a sentence is read ("Mixing engineers available for hire", "Open verses at 120 BPM"):
 *  1. known facts are taken out (a role, a place, a genre, a tempo, a key, a kind of thing, "for hire", "mutual
 *     connections", "live now", "produced by <name>"); each becomes a chip that can be taken away;
 *  2. whatever is left are plain words, and every one of them must be found;
 *  3. a word nothing on Opus starts with is corrected to the nearest one that exists, and the answer says so.
 * Order: an exact name, then a name that starts with it, then a name that holds it, then what else it says.
 * When nothing has everything asked for, the closest are offered as exactly that. Nothing typed is stored.
 */
import { GENRES } from '../data/genres.ts';
import { CREDIT_ROLES } from '../data/music.ts';
import { DISCIPLINES, TAXONOMY, familyMembers, type DisciplineId } from '../data/taxonomy.ts';
import { parseSoundQuery, sameKey, type SoundFacts } from './sounds.ts';

export const TYPES = ['person', 'sound', 'release', 'session', 'studio', 'group', 'service', 'opportunity', 'post', 'place'] as const;
export type XType = (typeof TYPES)[number];
export const TYPE_LABEL: Record<XType, string> = {
  person: 'People', sound: 'Sounds', release: 'Releases', session: 'Sessions', studio: 'Studios', group: 'Groups', service: 'Services', opportunity: 'Paid work', post: 'Posts', place: 'Places',
};
export const isType = (v: unknown): v is XType => (TYPES as readonly unknown[]).includes(v);

/** One thing search can find. `owner` is a user id and never leaves the server (see `rowOf`). */
export interface XDoc {
  key: string; type: XType; title: string; sub: string; href: string; img: string | null; at: number; owner?: string;
  handle?: string; roles?: string[]; genres?: string[]; city?: string; region?: string; country?: string;
  /** Who made it, for people's work: found by name too. */
  by?: string;
  /** People credited on a release, by name, with the credit role's key. */
  credits?: { name: string; role: string }[];
  /** Anything else it says, found last. */
  text?: string;
  kind?: string; bpm?: number | null; mkey?: string; mood?: string; instrument?: string; needs?: string[];
  live?: boolean; remote?: boolean; verified?: boolean; hire?: boolean; price?: number | null; paid?: boolean;
  /** For this viewer only. */
  mutual?: number; mine?: boolean; connected?: boolean; pending?: boolean;
  /** Something to press without leaving: a work's id (Apple's preview) or a sound's own audio. */
  play?: { work?: string; src?: string; ms?: number; /** A person's own sound: its name and picture. */ title?: string; img?: string | null };
}
export interface XRow {
  key: string; type: XType; title: string; sub: string; href: string; img: string | null; round: boolean; live?: boolean; verified?: boolean; paid?: boolean; handle?: string; connected?: boolean; /** Someone this member can ask to connect with. */ meet?: boolean;
  /** The one true reason it was found, when the row itself does not already say it. */
  why?: string; play?: XDoc['play'];
}
export interface XFacts {
  role?: string[]; discipline?: string; roleLabel?: string; place?: Place; genre?: string; types?: XType[]; hire?: boolean; mutual?: boolean; live?: boolean; remote?: boolean; verified?: boolean;
  credit?: { roles: string[]; name: string }; sound?: SoundFacts; priceMax?: number;
}
export interface Place { label: string; city?: string; region?: string; country?: string }
export interface Chip { label: string; /** What the field says without it. */ without: string }
export interface Section { type: XType; label: string; total: number; rows: XRow[] }
export interface XResult {
  q: string; /** What was looked for instead, when a word was corrected. */ fixed: string | null; chips: Chip[]; top: XRow | null; sections: Section[]; total: number;
  /** Nothing, or next to nothing, had everything asked for: these are the nearest, and `missing` says what they lack. */ near: { missing: string; rows: XRow[] } | null;
  /** Filters worth offering for exactly these results. */ filters: { key: string; label: string; n: number }[];
}
export interface XView { city?: string }

export const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
export const wordsOf = (s: string) => fold(s).replace(/['’]/g, '').split(/[^a-z0-9&+#]+/).filter(Boolean);
const MAX_Q = 120;

// ---------- what can be recognised ----------

const US: Record<string, string> = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
export const stateName = (r?: string) => (r && US[r]) || r || '';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const flex = (s: string) => esc(fold(s)).replace(/(?:\\-|\s)+/g, '[- ]?');

/** Roles people type, longest first, each with the specialties it stands for. "artist" and "engineer" stand for several. */
/** A genre is a genre, whoever makes it: "hip-hop" is not another word for a rapper. */
const GENRE_WORDS = new Set(GENRES.map((g) => fold(g).replace(/-/g, ' ')));
const ROLE_LIST: { re: string; label: string; ids: string[]; discipline?: string }[] = (() => {
  const used = new Map<string, number>();
  for (const s of TAXONOMY) for (const w of new Set([fold(s.label), ...s.words])) used.set(w, (used.get(w) ?? 0) + 1);
  const soundy = (w: string) => { const r = parseSoundQuery(w); return !r.rest && !!(r.facts.kinds || r.facts.instrument); };
  const out: { words: string[]; label: string; ids: string[]; discipline?: string }[] = [
    { words: ['producer', 'beatmaker', 'beat maker'], label: 'Music Producers', ids: familyMembers('producer') },
    { words: ['engineer'], label: 'Engineers', ids: TAXONOMY.filter((s) => /engineer/i.test(s.label)).map((s) => s.id) },
    { words: ['designer'], label: 'Designers', ids: TAXONOMY.filter((s) => /designer/i.test(s.label)).map((s) => s.id) },
    { words: ['singer', 'vocalist'], label: 'Vocalists', ids: familyMembers('vocalist') },
    { words: ['musician'], label: 'Musicians', ids: TAXONOMY.filter((s) => s.disciplines[0] === 'music').map((s) => s.id), discipline: 'music' },
  ];
  const have = new Set(out.flatMap((o) => o.words));
  for (const s of TAXONOMY) {
    if (s.id === 'creative') continue;
    const words = [fold(s.label), fold(s.plural), ...s.words.filter((w) => used.get(w) === 1 && w.length > 2 && !soundy(w) && !GENRE_WORDS.has(w.replace(/-/g, ' ')))].filter((w) => !have.has(w));
    if (words.length) out.push({ words, label: s.plural, ids: familyMembers(s.id) });
  }
  return out.flatMap((o) => o.words.map((w) => ({ re: w, label: o.label, ids: o.ids, discipline: o.discipline }))).sort((a, b) => b.re.length - a.re.length);
})();

const TYPE_WORDS: [string, XType[]][] = [
  ['recording studios?|studios?', ['studio']], ['live sessions?|sessions?', ['session']], ['songs?|tracks?|albums?|eps|singles?|mixtapes?|releases?', ['release']], ['posts?', ['post']],
  ['bands?|collectives?|crews?|labels?|groups?|organi[sz]ations?', ['group']], ['services?|gigs?', ['service']], ['paid work|jobs?|opportunit(?:y|ies)', ['opportunity']], ['sounds?|audio', ['sound']], ['people|creatives?|members?', ['person']],
];
const CREDIT_WORDS: [string, string[], string][] = [
  ['produced', ['producer', 'co-producer', 'executive-producer'], 'Produced by'], ['mixed', ['mixing-engineer'], 'Mixed by'], ['mastered', ['mastering-engineer'], 'Mastered by'], ['recorded|engineered', ['recording-engineer'], 'Recorded by'],
  ['written', ['songwriter'], 'Written by'], ['featuring|feat|ft', ['featured-artist'], 'Featuring'],
];

interface Vocab { places: { re: string; place: Place }[]; words: Set<string>; /** Words most likely meant when two are equally near: core roles, and the places people here are in. */ core: Set<string> }
const vocabs = new WeakMap<readonly XDoc[], Vocab>();
/** Places and words that exist in this catalogue, worked out once per catalogue. */
function vocab(docs: readonly XDoc[]): Vocab {
  const known = vocabs.get(docs);
  if (known) return known;
  const places = new Map<string, Place>(), words = new Set<string>();
  const add = (name: string | undefined, place: Place) => { if (name && name.length > 1 && !places.has(fold(name))) places.set(fold(name), place); };
  for (const d of docs) {
    if (d.city) add(d.city, { label: d.city, city: d.city });
    for (const w of [...wordsOf(d.title), ...wordsOf(d.by ?? ''), ...wordsOf(d.handle ?? ''), ...(d.genres ?? []).flatMap(wordsOf), ...wordsOf(d.city ?? ''), ...(d.credits ?? []).flatMap((c) => wordsOf(c.name)), ...wordsOf(d.text ?? '')]) words.add(w);
  }
  for (const [k, n] of Object.entries(US)) add(n === 'New York' ? 'New York State' : n, { label: n, region: k });
  for (const d of docs) if (d.country) add(d.country, { label: d.country, country: d.country });
  for (const [a, b] of [['usa', 'United States'], ['us', 'United States'], ['uk', 'United Kingdom'], ['nyc', 'New York'], ['la', 'Los Angeles'], ['atl', 'Atlanta'], ['philly', 'Philadelphia'], ['nola', 'New Orleans'], ['sf', 'San Francisco'], ['brooklyn', 'New York']] as const) {
    const p = places.get(fold(b));
    if (p) add(a, p); else if (!/United/.test(b)) add(a, { label: b, city: b });
  }
  for (const r of ROLE_LIST) for (const w of r.re.split(/[ -]/)) { words.add(w); words.add(w + 's'); }
  for (const g of GENRES) for (const w of wordsOf(g)) words.add(w);
  for (const p of places.keys()) for (const w of wordsOf(p)) words.add(w);
  for (const w of 'available for hire open verse verses beat beats loop loops sample samples stems instrumental instrumentals remix bpm live now remote near me mutual connections verified studio studios session sessions album albums song songs release releases service services with major minor people sounds produced mixed mastered written featuring recording by the and'.split(' ')) words.add(w);
  const core = new Set([...TAXONOMY.filter((s) => s.core).flatMap((s) => [...wordsOf(s.label), ...wordsOf(s.plural)]), ...docs.flatMap((d) => wordsOf(d.city ?? ''))]);
  const v = { core, places: [...places].map(([re, place]) => ({ re, place })).sort((a, b) => b.re.length - a.re.length), words };
  vocabs.set(docs, v);
  return v;
}

/** Letters to change, counting a swap of two neighbours as one; gives up past `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      cur[j] = v; low = Math.min(low, v);
    }
    if (low > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length]!;
}

/** The sentence with each unknown word changed to the nearest known one, or null when nothing needed it. */
function correct(q: string, { words, core }: Vocab): string | null {
  let changed = false;
  const out = q.replace(/[\p{L}\p{N}&’']+/gu, (raw) => {
    const w = wordsOf(raw).join('');
    if (w.length < 4 || /\d/.test(w) || words.has(w)) return raw;
    let best = '', score = 99;
    const max = w.length >= 8 ? 2 : 1;
    for (const k of words) {
      if (k.startsWith(w)) return raw; // still being typed
      if (k.length < 4) continue;
      const d = distance(w, k, max) + (k[0] === w[0] ? 0 : 0.5) + (core.has(k) ? 0 : 0.1);
      if (d <= max + 0.6 && d < score) { score = d; best = k; }
    }
    if (!best) return raw;
    changed = true;
    return best;
  });
  return changed ? out : null;
}

export interface Reading { facts: XFacts; rest: string[]; chips: Chip[]; /** The facts by name, in the order they are given up when nothing has them all. */ given: { key: keyof XFacts; label: string }[] }

/** Takes the facts out of a typed sentence. Pure words stay in `rest`. */
export function read(qRaw: string, docs: readonly XDoc[], view: XView = {}): Reading {
  const src = qRaw.slice(0, MAX_Q);
  let work = fold(src).length === src.length ? fold(src) : src.toLowerCase();
  const facts: XFacts = {}, cuts: { at: number; n: number; label: string }[] = [], given: Reading['given'] = [];
  const take = (re: RegExp, make: (m: RegExpExecArray) => string | null, key?: keyof XFacts): boolean => {
    const m = re.exec(work);
    if (!m || !m[0]) return false;
    const label = make(m);
    if (label === null) return false;
    cuts.push({ at: m.index, n: m[0].length, label });
    if (key) given.push({ key, label });
    work = work.slice(0, m.index) + ' '.repeat(m[0].length) + work.slice(m.index + m[0].length);
    return true;
  };
  const v = vocab(docs);

  take(/\b(?:who(?:'s| is| are)?\s+)?(?:available\s+(?:for|to)\s+hire|for hire|hireable|available for work)\b/, () => ((facts.hire = true), 'For hire'), 'hire');
  take(/\b(?:with|who(?:'ve| have)?)?\s*(?:mutual(?:\s+(?:connections?|friends?))?|connections? in common)\b/, () => ((facts.mutual = true), 'Mutual connections'), 'mutual');
  for (const [w, roles, label] of CREDIT_WORDS) if (take(new RegExp('\\b(?:songs?\\s+|tracks?\\s+)?(?:' + w + ')\\.?\\s+(?:by\\s+)?([^,]+)$'), (m) => { facts.credit = { roles, name: m[1]!.trim() }; return label + ' ' + src.slice(m.index + m[0].length - m[1]!.length, m.index + m[0].length).trim(); }, 'credit')) break;
  take(/\b(?:near me|around me|nearby)\b/, () => (view.city ? ((facts.place = { label: view.city, city: view.city }), 'Near ' + view.city) : null), 'place');

  // A place after "in", "from" or "near" always counts. On its own it counts only once something else has been read.
  const place = (lead: boolean) => { for (const p of v.places) if (!facts.place && take(new RegExp((lead ? '\\b(?:in|from|near|around)\\s+' : '\\b') + '(?:the\\s+)?' + flex(p.re) + '\\b(?:\\s*,\\s*[a-z]{2}\\b)?'), () => ((facts.place = p.place), p.place.label), 'place')) return; };
  place(true);
  take(/\b(?:live|happening|right)\s+now\b|\blive(?=\s+sessions?\b)/, () => ((facts.live = true), 'Live now'), 'live');
  take(/\bverified\b/, () => ((facts.verified = true), 'Verified'), 'verified');
  take(/\bremote\b/, () => ((facts.remote = true), 'Remote'), 'remote');
  // A studio is a place before it is a job title.
  const type = (re: string, t: XType[]) => take(new RegExp('\\b(?:' + re + ')\\b'), () => ((facts.types = t), TYPE_LABEL[t[0]!]), 'types');
  type('recording studios?', ['studio']);
  for (const r of ROLE_LIST) {
    if (!work.includes(r.re.slice(0, 3))) continue;
    if (take(new RegExp('\\b' + flex(r.re) + '(?:s|es)?\\b'), () => { facts.role = r.ids; facts.roleLabel = r.label; if (r.discipline) facts.discipline = r.discipline; return r.label; }, 'role')) break;
  }
  if (!facts.role) for (const d of DISCIPLINES) if (d.id !== 'other' && d.label.split(' ').length === 1 && new RegExp('^\\s*' + flex(d.label) + '\\s*$').test(work)) { take(new RegExp(flex(d.label)), () => { facts.role = TAXONOMY.filter((s) => (s.disciplines as DisciplineId[]).includes(d.id)).map((s) => s.id); facts.discipline = d.id; facts.roleLabel = d.label; return d.label; }, 'role'); break; }

  // What the sound reader knows: kinds, tempo, key, instrument, mood, price. Its genre is read here instead, for people and releases too.
  const s = parseSoundQuery(work, { cities: [], genres: [], specialties: [] });
  const strong = !!(s.facts.kinds || s.facts.bpm || s.facts.key);
  if (strong || (s.facts.instrument && !facts.role && /\b(loops?|sounds?|samples?)\b/.test(work))) {
    facts.sound = { ...s.facts, priceMax: undefined };
    for (const c of s.chips) { const i = work.indexOf(c.words); if (c.words && i >= 0) { cuts.push({ at: i, n: c.words.length, label: c.label }); work = work.slice(0, i) + ' '.repeat(c.words.length) + work.slice(i + c.words.length); } }
    given.push({ key: 'sound', label: s.chips.map((c) => c.label).join(', ') });
  }
  if (s.facts.priceMax != null) take(/\b(?:under|below|less than|up to|max)\s*\$?\s*\d{1,5}\b/, () => ((facts.priceMax = s.facts.priceMax), 'Under $' + s.facts.priceMax), 'priceMax');
  // A genre on its own is a word like any other (it may be a title); beside something else, or alone and whole, it is a fact.
  const genre = [...GENRES].sort((a, b) => b.length - a.length).find((g) => new RegExp('(?<![a-z0-9])' + flex(g) + '(?![a-z0-9])').test(work));
  const only = (re: string) => new RegExp('^\\s*(?:' + re + ')\\s*$').test(work);
  if (genre && (given.length || only(flex(genre)) || TYPE_WORDS.some(([w]) => new RegExp('\\b(?:' + w + ')\\b').test(work)))) take(new RegExp('(?<![a-z0-9])' + flex(genre) + '(?![a-z0-9])'), () => ((facts.genre = genre), genre), 'genre');
  if (!facts.types) for (const [w, t] of TYPE_WORDS) if (given.length || only(w)) if (type(w, t)) break;
  if (given.length) place(false);
  if (!given.length) { const p = v.places.find((x) => !x.place.city && fold(x.re) === work.trim()); if (p) take(new RegExp(flex(p.re)), () => ((facts.place = p.place), p.place.label), 'place'); }

  const STOP = new Set(['in', 'a', 'an', 'the', 'for', 'and', 'with', 'of', 'some', 'to', 'on', 'at', 'near', 'by', 'who', 'are', 'is', 'that', 'from', 'me', 'find', 'show', 'need', 'looking']);
  const rest = wordsOf(work).filter((w) => !given.length || !STOP.has(w));
  const chips = cuts.sort((a, b) => a.at - b.at).map((c) => ({ label: c.label, without: (src.slice(0, c.at) + ' ' + src.slice(c.at + c.n)).replace(/\s+/g, ' ').replace(/^\s*(?:in|with|at|for)\s+|\s+(?:in|with|at|for)\s*$/gi, '').trim() }));
  return { facts, rest, chips, given };
}

// ---------- matching ----------

/** Whether a thing has a fact. A kind of thing that cannot have it does not pass (a release has no tempo; a place is nobody's role). */
function has(d: XDoc, f: XFacts, k: keyof XFacts): boolean {
  switch (k) {
    case 'types': return f.types!.includes(d.type) || (f.types![0] === 'service' && d.type === 'opportunity');
    case 'role': return !!d.roles?.some((r) => f.role!.includes(r));
    case 'place': { const p = f.place!; return p.city ? !!d.city && fold(d.city) === fold(p.city) : p.region ? d.region === p.region : !!d.country && d.country === p.country; }
    case 'genre': return !!d.genres?.some((g) => fold(g) === fold(f.genre!));
    case 'hire': return !!d.hire;
    case 'mutual': return (d.mutual ?? 0) > 0;
    case 'live': return !!d.live;
    case 'remote': return !!d.remote;
    case 'verified': return !!d.verified;
    case 'priceMax': return d.price != null && d.price <= f.priceMax!;
    case 'credit': { const c = f.credit!, w = wordsOf(c.name); return !!d.credits?.some((x) => c.roles.includes(x.role) && w.every((a) => wordsOf(x.name).some((b) => b.startsWith(a)))); }
    case 'sound': {
      const s = f.sound!;
      if (d.type !== 'sound') return false;
      return !((s.kinds && !s.kinds.includes(d.kind as never)) || (s.bpm && !(d.bpm != null && d.bpm >= s.bpm.min && d.bpm <= s.bpm.max)) || (s.key && !sameKey(d.mkey ?? '', s.key.label)) || (s.instrument && d.instrument !== s.instrument) || (s.mood && d.mood !== s.mood));
    }
    default: return true;
  }
}

interface Fields { title: string[]; whole: string; handle: string; by: string[]; tags: string[]; text: string[] }
const fieldCache = new WeakMap<XDoc, Fields>();
function fields(d: XDoc): Fields {
  let f = fieldCache.get(d);
  if (!f) {
    const roles = (d.roles ?? []).flatMap((r) => wordsOf(TAXONOMY_LABEL.get(r) ?? ''));
    f = { title: wordsOf(d.title), whole: wordsOf(d.title).join(' '), handle: fold(d.handle ?? '').replace(/[^a-z0-9]/g, ''), by: [...wordsOf(d.by ?? ''), ...(d.credits ?? []).flatMap((c) => wordsOf(c.name))],
      tags: [...roles, ...(d.genres ?? []).flatMap(wordsOf), ...wordsOf([d.city, stateName(d.region), d.country].filter(Boolean).join(' '))], text: wordsOf([d.text, d.sub].filter(Boolean).join(' ')) };
    fieldCache.set(d, f);
  }
  return f;
}
const TAXONOMY_LABEL = new Map<string, string>(TAXONOMY.map((s) => [s.id, s.label]));

/** 0 = not found. Every word must be found somewhere; where decides how much it is worth. */
function score(d: XDoc, words: string[]): number {
  if (!words.length) return 1;
  const f = fields(d), hit = (list: string[], w: string) => (list.includes(w) ? 1 : list.some((x) => x.startsWith(w)) ? 0.7 : w.length > 3 && list.some((x) => x.includes(w)) ? 0.35 : 0);
  let sum = 0;
  for (const w of words) {
    const s = Math.max(10 * hit(f.title, w), f.handle && f.handle.startsWith(w) ? 8 : 0, 5 * hit(f.by, w), 4 * hit(f.tags, w), w.length > 2 ? 1.5 * hit(f.text, w) : 0);
    if (!s) return 0;
    sum += s;
  }
  const typed = words.join(' ');
  return sum / words.length + (f.whole === typed || f.handle === words.join('') ? 30 : f.whole.startsWith(typed) ? 12 : 0);
}

const TYPE_PULL: Record<XType, number> = { person: 3, sound: 1.5, release: 1.5, session: 2, studio: 1.5, group: 1.5, service: 1, opportunity: 1, post: 0, place: 2 };

function whyOf(d: XDoc, words: string[], f: XFacts): string | undefined {
  if (f.mutual && d.mutual) return d.mutual === 1 ? '1 mutual connection' : d.mutual + ' mutual connections';
  if (d.type === 'release' && d.credits?.length) {
    const names = f.credit ? wordsOf(f.credit.name) : words;
    if (names.length && !names.every((w) => fields(d).title.some((x) => x.startsWith(w)))) {
      const c = d.credits.find((x) => (!f.credit || f.credit.roles.includes(x.role)) && names.every((w) => wordsOf(x.name).some((n) => n.startsWith(w))));
      if (c && c.role !== 'primary-artist') return c.name + ', ' + (CREDIT_ROLES[c.role as keyof typeof CREDIT_ROLES]?.label ?? c.role);
    }
  }
  return undefined;
}
export const rowOf = (d: XDoc, why?: string): XRow => ({
  key: d.key, type: d.type, title: d.title, sub: d.sub, href: d.href, img: d.img, round: d.type === 'person', ...(d.live && { live: true }), ...(d.verified && { verified: true }), ...(d.paid && { paid: true }),
  ...(d.handle && { handle: d.handle }), ...(d.connected && { connected: true }), ...(d.type === 'person' && d.handle && !d.mine && !d.connected && !d.pending && { meet: true }), ...(why && { why }), ...(d.play && { play: d.play }),
});

export interface XAsk { q: string; type?: XType | null; /** Filters the member switched on: the keys this engine offered. */ on?: string[]; max?: number; /** Rows per kind when several kinds are shown. */ each?: number }

const sortDocs = (list: { d: XDoc; s: number }[]) => list.sort((a, b) => Number(!!b.d.live) * 2 + b.s - (Number(!!a.d.live) * 2 + a.s) || Number(!!b.d.img) - Number(!!a.d.img) || b.d.at - a.d.at);

/** A handful of results is read faster than it is filtered. */
const FILTER_FROM = 6;
const FILTERS: [string, string, (d: XDoc) => boolean][] = [
  ['live', 'Live now', (d) => !!d.live], ['hire', 'For hire', (d) => d.type === 'person' && !!d.hire], ['mutual', 'Mutual connections', (d) => (d.mutual ?? 0) > 0], ['verified', 'Verified', (d) => !!d.verified], ['remote', 'Remote', (d) => d.type !== 'person' && !!d.remote],
  ['needs', 'Open to collaborators', (d) => d.type === 'sound' && !!d.needs?.length],
];

export function search(docs: readonly XDoc[], ask: XAsk, view: XView = {}): XResult {
  const q = ask.q.trim().replace(/\s+/g, ' ').slice(0, MAX_Q);
  const run = (text: string) => {
    const r = read(text, docs, view);
    return { r, found: docs.filter((d) => r.given.every((g) => has(d, r.facts, g.key))).flatMap((d) => { const s = score(d, r.rest); return s ? [{ d, s: s + TYPE_PULL[d.type] + (d.type === 'person' && d.verified ? 0.5 : 0) }] : []; }) };
  };
  let got = run(q), fixed: string | null = null;
  // Exact first: a word is only corrected when the sentence as typed finds nothing.
  if (!got.found.length && q.length > 3) { const c = correct(q, vocab(docs)); if (c) { const again = run(c); if (again.found.length || again.r.given.length > got.r.given.length) { got = again; fixed = c; } } }
  const { r } = got;
  // Places are doors, not matches for a fact: "producers in Atlanta" is about people. A bare city still finds the city.
  let found = got.found;
  const type = ask.type ?? null, on = new Set(ask.on ?? []);
  const inType = type ? found.filter((x) => x.d.type === type) : found;
  const cities = new Map<string, number>(), roles = new Map<string, number>();
  if (type) for (const { d } of inType) { if (d.city) cities.set(d.city, (cities.get(d.city) ?? 0) + 1); if (type === 'person' && d.roles?.[0]) roles.set(d.roles[0], (roles.get(d.roles[0]) ?? 0) + 1); }
  const filters: XResult['filters'] = [];
  // A filter is worth showing only when it would divide what is here.
  const offer = (key: string, label: string, n: number) => { if ((n > 0 && n < inType.length && inType.length >= FILTER_FROM) || on.has(key)) filters.push({ key, label, n }); };
  for (const [k, label, test] of FILTERS) offer(k, label, inType.filter((x) => test(x.d)).length);
  if (!r.facts.role) for (const [k, n] of [...roles].sort((a, b) => b[1] - a[1]).slice(0, 5)) offer('role:' + k, TAXONOMY_LABEL.get(k) ?? k, n);
  if (!r.facts.place) for (const [c, n] of [...cities].sort((a, b) => b[1] - a[1]).slice(0, 5)) offer('city:' + c, c, n);
  found = inType.filter(({ d }) => [...on].every((k) => { const f = FILTERS.find((x) => x[0] === k); return f ? f[2](d) : k.startsWith('role:') ? !!d.roles?.includes(k.slice(5)) : k.startsWith('city:') ? d.city === k.slice(5) : true; }));
  sortDocs(found);

  const row = (x: { d: XDoc }) => rowOf(x.d, whyOf(x.d, r.rest, r.facts));
  const by = new Map<XType, { d: XDoc; s: number }[]>();
  for (const x of found) (by.get(x.d.type) ?? by.set(x.d.type, []).get(x.d.type)!).push(x);
  // One thing stands on its own only when it is plainly what was meant: a name typed whole, or a clear lead.
  const first = found[0], second = found[1];
  const top = !type && first && r.rest.length && (first.s >= 30 || found.length === 1 || (first.s >= 12 && (!second || first.s - second.s > 4))) ? first : null;
  const each = type ? ask.max ?? 60 : ask.each ?? 5;
  const sections: Section[] = [...by].map(([t, list]) => ({ t, best: list[0]!.s, list: list.filter((x) => x !== top) })).filter((x) => x.list.length)
    .sort((a, b) => b.best - a.best).map(({ t, list }) => ({ type: t, label: TYPE_LABEL[t], total: list.length, rows: list.slice(0, each).map(row) }));

  let near: XResult['near'] = null;
  if (found.length < 3 && !on.size && (!found.length || r.given.length > 1) && (r.given.length + r.rest.length > 1 || r.facts.sound?.bpm)) {
    // Give up one thing at a time, the place first: the same people somewhere else are closer than other people here.
    const order: (keyof XFacts)[] = ['place', 'mutual', 'verified', 'hire', 'priceMax', 'genre', 'sound', 'types', 'live', 'remote', 'role', 'credit'];
    // Beside real results only the same kind of thing is close: another craft in the same city is not.
    const kinds = new Set(found.map((x) => x.d.type));
    for (const k of found.length ? order.filter((x) => x !== 'role' && x !== 'types' && x !== 'credit') : order) {
      const g = r.given.find((x) => x.key === k);
      if (!g) continue;
      let list: { d: XDoc; s: number }[];
      if (k === 'sound' && r.facts.sound?.bpm) { const f = { ...r.facts, sound: { ...r.facts.sound, bpm: undefined } }; list = docs.flatMap((d) => { const s = r.given.every((x) => has(d, f, x.key)) ? score(d, r.rest) : 0; return s ? [{ d, s }] : []; }); }
      else { const left = r.given.filter((x) => x.key !== k); if (!left.length && !r.rest.length) continue; list = docs.flatMap((d) => { const s = left.every((x) => has(d, r.facts, x.key)) ? score(d, r.rest) : 0; return s ? [{ d, s }] : []; }); }
      if (type) list = list.filter((x) => x.d.type === type);
      if (found.length) list = list.filter((x) => kinds.has(x.d.type) && !found.some((y) => y.d === x.d));
      if (list.length) { near = { missing: g.label, rows: sortDocs(list).slice(0, 8).map((x) => rowOf(x.d)) }; break; }
    }
  }
  return { q, fixed, chips: r.chips, top: top ? row(top) : null, sections, total: found.length, near, filters };
}

// ---------- while typing ----------

export interface Completion { kind: 'words' | 'thing'; text: string; row?: XRow }

/**
 * What the sentence could become: names that start with what is typed, and phrases Opus understands that find something
 * right now. A phrase that would find nothing is never offered.
 */
export function complete(docs: readonly XDoc[], qRaw: string, view: XView = {}, max = 7): Completion[] {
  const q = qRaw.replace(/\s+/g, ' ').replace(/^\s/, '');
  if (!q.trim()) return [];
  const names = docs.flatMap((d) => { if (d.type === 'post') return []; const s = score(d, wordsOf(q)); const f = fields(d), t = wordsOf(q).join(' '); return s && (f.whole.startsWith(t) || f.title.some((w) => w.startsWith(t)) || f.handle.startsWith(t.replace(/ /g, ''))) ? [{ d, s: s + TYPE_PULL[d.type] }] : []; });
  sortDocs(names);
  const m = /^(.*?)([^\s]*)$/.exec(q)!, head = m[1]!, tail = fold(m[2]!);
  const cand: string[] = [];
  const push = (t: string) => { if (fold(t).startsWith(tail) && fold(t) !== tail) cand.push(head + t); };
  const readHead = head.trim() ? read(head, docs, view) : null;
  const roleIds = new Set(docs.flatMap((d) => (d.type === 'person' ? d.roles ?? [] : [])));
  const cities = [...new Set(docs.map((d) => d.city).filter((c): c is string => !!c))];
  if (!readHead?.facts.role && !readHead?.facts.sound && !readHead?.facts.types) {
    for (const s of TAXONOMY) if (roleIds.has(s.id) && s.id !== 'creative') { push(head ? s.plural.toLowerCase() : s.plural); if (s.id === 'producer') push(head ? 'producers' : 'Producers'); }
    for (const t of ['Open verses', 'Beats', 'Unfinished songs', 'Remix opportunities', 'Loops', 'Recording studios', 'Live sessions', 'Services', 'Bands']) push(head ? t.toLowerCase() : t);
    for (const g of GENRES) if (docs.some((d) => d.genres?.includes(g))) push(g);
  }
  if (readHead?.given.length && !readHead.facts.place) for (const c of cities) { if (/\b(in|near|from)\s$/i.test(head)) push(c); else push('in ' + c); }
  if (readHead?.facts.role) for (const t of ['available for hire', 'with mutual connections']) push(t);
  // The whole phrase is there: what usually comes next.
  const whole = read(q, docs, view), full = cand.find((c) => !head && c.toLowerCase().startsWith(q.trim().toLowerCase())) ?? q.trim();
  if (whole.facts.role && !whole.rest.length) {
    const here = docs.filter((d) => d.type === 'person' && has(d, whole.facts, 'role'));
    if (!whole.facts.place) for (const c of [...new Set([view.city, ...here.map((d) => d.city)])].slice(0, 3)) if (c) cand.push(full + ' in ' + c);
    if (!whole.facts.hire) cand.push(full + ' available for hire');
    if (!whole.facts.mutual) cand.push(full + ' with mutual connections');
  }
  const words = [...new Set(cand)].slice(0, 14).filter((t) => search(docs, { q: t, each: 1 }, view).total > 0).slice(0, 3);
  // People carry the same name twice when they are also a maker of something; each thing is listed once.
  return [...words.map((text): Completion => ({ kind: 'words', text })), ...names.slice(0, max).map(({ d }): Completion => ({ kind: 'thing', text: d.title, row: rowOf(d) }))].slice(0, max);
}
