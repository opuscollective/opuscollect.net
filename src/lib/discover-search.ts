/**
 * Discover's search (Bogo 2026-12-14: "prominent universal search with contextual filters across creatives, demos,
 * Sessions, services, studios"). Pure: it looks through what Discover may already show this member (`all` from
 * src/server/discover.ts, so blocks, visibility and confirmed-members rules are already applied) and returns plain rows.
 * Every typed word must be found. Filters are facts the rows carry (a city, a need, live or remote), offered only when
 * some result has them. Nothing about a search is stored or logged anywhere.
 * Its reach is Discover's own: recent public Demos, open sessions, published people and studios, recent releases and
 * listed services. It is not an archive search.
 * Locations are the cities where somebody listed here is; the browser adds any other town (src/scripts/search-client.ts).
 * A location opens in World.
 */
import type { DiscoverPage } from '@/server/discover';
import { SPECIALTIES, type Specialty } from '../data/specialties.ts';
import { TAXONOMY } from '../data/taxonomy.ts';
import { CITIES, citySlug } from '../data/cities.ts';

/** Search words that name exactly one specialty ("mua", "gfx"); words shared by several ("design", "artist") are left as plain words. */
const ONLY_ONE = (() => {
  const n = new Map<string, number>();
  for (const s of TAXONOMY) for (const w of new Set([s.label.toLowerCase(), ...s.words])) n.set(w, (n.get(w) ?? 0) + 1);
  return (w: string) => n.get(w) === 1;
})();
import { instrumentLabel, kindLabel, moodLabel, parseSoundQuery, sameKey, type QueryChip, type SoundContext, type SoundFacts } from './sounds.ts';

export const SCOPES = [
  { key: 'all', label: 'All' },
  { key: 'people', label: 'People' },
  { key: 'demos', label: 'Sounds' },
  { key: 'sessions', label: 'Sessions' },
  { key: 'studios', label: 'Studios' },
  { key: 'services', label: 'Services' },
  { key: 'works', label: 'Releases' },
  { key: 'places', label: 'Locations' },
] as const;
export type Scope = (typeof SCOPES)[number]['key'];
export const isScope = (v: unknown): v is Scope => SCOPES.some((s) => s.key === v);

export interface Hit { key: string; type: Exclude<Scope, 'all'>; title: string; sub: string; href: string; img: string | null; round: boolean; live?: boolean; paid?: boolean; verified?: boolean; tags: string[] }
/** `chips` are the facts read from the typed sentence (each with the words to take out); `suggested` is where they belong. */
export interface SearchResult { scope: Scope; q: string; hits: Hit[]; filters: string[]; total: number; chips: QueryChip[]; suggested: Exclude<Scope, 'all'> | null }

/** A word that is a sound type or an instrument on its own ("loops", "samples", "drums") belongs to Sounds, never to a job title. */
const isSoundWord = (w: string) => { const r = parseSoundQuery(w); return !r.rest && !!(r.facts.kinds || r.facts.instrument); };
const ROLE_WORDS = [
  ...TAXONOMY.filter((s) => s.id !== 'creative').map((s) => ({ key: s.id, label: s.label, words: [s.label.toLowerCase(), ...s.words.filter((w) => ONLY_ONE(w) && !isSoundWord(w))] })),
  // "producer" alone means a music producer here; it comes last so "film producer" is read first.
  { key: 'producer', label: 'Music Producer', words: ['producer'] },
];

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const MAX_Q = 80;


/** What the sentence reader may recognise, taken only from what Discover already holds. */
function contextOf(all: DiscoverPage['all']): SoundContext {
  const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];
  return {
    cities: uniq([...all.people.map((p) => p.city), ...all.studios.map((x) => x.city), ...all.sessions.map((x) => x.city), ...all.demos.map((x) => x.ownerCity)]).filter((c) => c.length > 2),
    genres: uniq([...all.people.flatMap((p) => p.genres), ...all.demos.map((x) => x.genre)]),
    specialties: ROLE_WORDS,
  };
}
const priceOf = (s: string | undefined) => { const m = /\$\s*(\d[\d,]*)/.exec(s ?? ''); return m ? Number(m[1]!.replace(/,/g, '')) : null; };
const soundFacts = (f: SoundFacts) => !!(f.bpm || f.key || f.kinds || f.instrument || f.mood);

export function searchDiscover(all: DiscoverPage['all'], city: string, qRaw: string, scopeAsked: Scope, max = 30, auto = false): SearchResult {
  const q = qRaw.trim().slice(0, MAX_Q);
  // A sentence like "120 bpm guitar loops" is read for facts it can be sure of. A bare word such as a mood or an
  // instrument is not enough to take a search over (it may be part of a name), so those stay plain words.
  const read = parseSoundQuery(q, contextOf(all));
  const f = read.facts;
  const anchored = !!(f.bpm || f.key || f.kinds || f.priceMax != null || f.specialty || (f.city && read.chips.some((c) => c.label === f.city && /^(in|near)\s/i.test(c.words))));
  const plain = !anchored;
  const facts: SoundFacts = plain ? {} : f;
  const chips = plain ? [] : read.chips;
  const suggested = plain ? null : read.scope;
  const scope: Scope = scopeAsked === 'all' && auto && suggested ? suggested : scopeAsked;
  const words = fold(plain ? q : read.rest).split(/\s+/).filter(Boolean);
  const hasSound = soundFacts(facts);
  const specLabel = facts.specialty ? SPECIALTIES[facts.specialty as Specialty]?.label ?? '' : '';
  const stem = fold(specLabel).split(' ')[0]!.slice(0, 5);
  const rows: (Hit & { hay: string; rank: number })[] = [];
  const want = (t: Exclude<Scope, 'all'>) => scope === 'all' || scope === t;
  const near = (c: string) => (city && c === city ? ['In ' + city] : []);
  if (want('people') && !hasSound) for (const p of all.people) if ((!facts.specialty || p.specialty === facts.specialty) && (!facts.city || p.city === facts.city) && (!facts.genre || p.genres.some((g) => fold(g) === fold(facts.genre!)))) rows.push({ key: p.key, type: 'people', title: p.name, sub: [p.specialtyLabel, p.city].filter(Boolean).join(' · '), href: p.href, img: p.photo, round: true, verified: p.verified,
    tags: [...near(p.city), ...(p.specialtyLabel ? [p.specialtyLabel] : []), ...(p.verified ? ['Verified'] : [])], hay: fold([p.name, p.handle, p.specialtyLabel, p.city, ...p.genres].join(' ')), rank: p.at });
  const soundOk = (d: (typeof all.demos)[number]) => {
    const c = d.card;
    if (facts.kinds && !facts.kinds.includes(c.kind)) return false;
    if (facts.bpm && !(c.bpm != null && c.bpm >= facts.bpm.min && c.bpm <= facts.bpm.max)) return false;
    if (facts.key && !sameKey(c.musicKey, facts.key.label)) return false;
    if (facts.instrument && c.instrument !== facts.instrument) return false;
    if (facts.mood && c.mood !== facts.mood) return false;
    if (facts.genre && !fold(c.genre).includes(fold(facts.genre))) return false;
    if (facts.city && d.ownerCity !== facts.city) return false;
    return true;
  };
  if (want('demos')) for (const d of all.demos) if (soundOk(d)) rows.push({ key: d.key, type: 'demos', title: d.card.title, sub: [kindLabel(d.card.kind), d.ownerName].filter(Boolean).join(' · '), href: d.card.href, img: d.card.art, round: false,
    tags: [kindLabel(d.card.kind), ...(d.card.bpm ? [d.card.bpm + ' BPM'] : []), ...(d.card.musicKey ? [d.card.musicKey] : []), ...d.needs.map((n) => 'Needs ' + (d.needLabels[n] ?? n).toLowerCase())],
    hay: fold([d.card.title, d.ownerName, d.genre, d.ownerCity, kindLabel(d.card.kind), d.card.musicKey, moodLabel(d.card.mood), instrumentLabel(d.card.instrument), ...Object.values(d.needLabels)].join(' ')), rank: d.at });
  if (want('sessions') && !hasSound && !facts.specialty && facts.priceMax == null ) for (const s of all.sessions) if (!facts.city || s.city === facts.city) rows.push({ key: s.key, type: 'sessions', title: s.title, sub: [s.hostName, s.remote ? 'Remote' : s.city, s.live ? '' : s.when].filter(Boolean).join(' · '), href: s.href, img: s.host.photo, round: true, live: s.live,
    tags: [s.live ? 'Live now' : 'Coming up', s.remote ? 'Remote' : 'In person'], hay: fold([s.title, s.hostName, s.city, s.lookingFor].join(' ')), rank: s.live ? Number.MAX_SAFE_INTEGER : -s.at });
  if (want('studios') && !hasSound && !facts.specialty && facts.priceMax == null) for (const s of all.studios) if (!facts.city || s.city === facts.city) rows.push({ key: s.key, type: 'studios', title: s.name, sub: [s.city, s.line].filter(Boolean).join(' · '), href: s.href, img: s.photo, round: false,
    tags: near(s.city), hay: fold([s.name, s.city, s.line].join(' ')), rank: s.at });
  if (want('services') && !hasSound) for (const o of all.offers) if ((facts.priceMax == null || (priceOf(o.price) ?? Infinity) <= facts.priceMax || priceOf(o.price) == null) && (!stem || fold([o.title, o.line, o.category ?? ''].join(' ')).includes(stem)) && (!facts.city || (o.city ?? '') === facts.city || !!o.remote)) rows.push({ key: o.key, type: 'services', title: o.title, sub: [o.personName, o.price, o.remote ? 'Remote' : o.city].filter(Boolean).join(' · '), href: o.href, img: o.person.photo, round: true, paid: true,
    tags: [o.kind === 'service' ? 'Offered' : 'Wanted', ...(o.remote ? ['Remote'] : [])], hay: fold([o.title, o.line, o.personName, o.category ?? '', o.city ?? ''].join(' ')), rank: o.at });
  if (want('works') && !hasSound && !facts.specialty && facts.priceMax == null && !facts.city) for (const w of all.works) rows.push({ key: w.key, type: 'works', title: w.title, sub: [w.artist, w.year].filter(Boolean).join(' · '), href: w.href, img: w.cover, round: false,
    tags: [], hay: fold([w.title, w.artist, w.ownerName, w.year].join(' ')), rank: w.at });
  // Cities Opus knows. Among everything they need a typed name; on their own scope the ones with somebody in them are listed, the member's own first. Their Opus Population is added in the browser (search-client.ts), so it is always the one number.
  if (scope === 'places' || (scope === 'all' && words.length)) {
    const here = new Map<string, number>();
    for (const x of [...all.people, ...all.studios]) if (x.city) here.set(x.city, (here.get(x.city) ?? 0) + 1);
    for (const c of CITIES) {
      const n = here.get(c.name) ?? 0;
      if (!n && !words.length) continue;
      rows.push({ key: 'place:' + citySlug(c.name), type: 'places', title: c.name, sub: [c.region, c.countryName].filter(Boolean).join(', '),
        href: '/world/' + citySlug(c.name), img: null, round: true, tags: [], hay: fold([c.name, ...(scope === 'places' ? [c.region ?? '', c.countryName, ...(c.aliases ?? [])] : c.aliases ?? [])].join(' ')), rank: (c.name === city ? 1e6 : 0) + n });
    }
  }

  // Each kind is ordered by its own measure (newest, live first); kinds keep the order above, so unlike numbers are never compared.
  const order: Record<string, number> = { people: 0, demos: 1, sessions: 2, studios: 3, services: 4, works: 5, places: 6 };
  const found = rows.filter((r) => words.every((w) => r.hay.includes(w))).sort((a, b) => order[a.type]! - order[b.type]! || b.rank - a.rank);
  // Then a city named exactly as typed leads, and a match in the name comes before a match elsewhere, and what is live before the rest (a stable sort keeps the rest).
  const lead = (r: { title: string; type: string }) => (!words.length ? 0 : r.type === 'places' && fold(r.title) === words.join(' ') ? 2 : words.every((w) => fold(r.title).includes(w)) ? 1 : 0);
  found.sort((a, b) => lead(b) - lead(a) || Number(!!b.live) - Number(!!a.live));
  const hits = found.slice(0, max).map(({ hay: _h, rank: _r, ...h }) => h);
  // Filters make sense inside one kind of thing: offered once a scope is chosen, most common first.
  const count = new Map<string, number>();
  if (scope !== 'all') for (const h of hits) for (const t of h.tags) count.set(t, (count.get(t) ?? 0) + 1);
  const filters = [...count.entries()].filter(([, n]) => n < hits.length || hits.length === 1).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t]) => t);
  return { scope, q, hits, filters, total: found.length, chips, suggested };
}
