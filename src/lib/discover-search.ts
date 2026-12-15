/**
 * Discover's search (Bogo 2026-12-14: "prominent universal search with contextual filters across creatives, demos,
 * Sessions, services, studios"). Pure: it looks through what Discover may already show this member (`all` from
 * src/server/discover.ts, so blocks, visibility and confirmed-members rules are already applied) and returns plain rows.
 * Every typed word must be found. Filters are facts the rows carry (a city, a need, live or remote), offered only when
 * some result has them. Nothing about a search is stored or logged anywhere.
 * Its reach is Discover's own: recent public Demos, open sessions, published people and studios, recent releases and
 * listed services. It is not an archive search, and the page's wording says "on Discover", never "on Opus".
 */
import type { DiscoverPage } from '@/server/discover';

export const SCOPES = [
  { key: 'all', label: 'All' },
  { key: 'people', label: 'Creatives' },
  { key: 'demos', label: 'Demos' },
  { key: 'sessions', label: 'Sessions' },
  { key: 'studios', label: 'Studios' },
  { key: 'services', label: 'Services' },
  { key: 'works', label: 'Releases' },
] as const;
export type Scope = (typeof SCOPES)[number]['key'];
export const isScope = (v: unknown): v is Scope => SCOPES.some((s) => s.key === v);

export interface Hit { key: string; type: Exclude<Scope, 'all'>; title: string; sub: string; href: string; img: string | null; round: boolean; live?: boolean; paid?: boolean; verified?: boolean; tags: string[] }
export interface SearchResult { scope: Scope; q: string; hits: Hit[]; filters: string[]; total: number }

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const MAX_Q = 80;

export function searchDiscover(all: DiscoverPage['all'], city: string, qRaw: string, scope: Scope, max = 30): SearchResult {
  const q = qRaw.trim().slice(0, MAX_Q);
  const words = fold(q).split(/\s+/).filter(Boolean);
  const rows: (Hit & { hay: string; rank: number })[] = [];
  const want = (t: Exclude<Scope, 'all'>) => scope === 'all' || scope === t;
  const near = (c: string) => (city && c === city ? ['In ' + city] : []);
  if (want('people')) for (const p of all.people) rows.push({ key: p.key, type: 'people', title: p.name, sub: [p.specialtyLabel, p.city].filter(Boolean).join(' · '), href: p.href, img: p.photo, round: true, verified: p.verified,
    tags: [...near(p.city), ...(p.specialtyLabel ? [p.specialtyLabel] : []), ...(p.verified ? ['Verified'] : [])], hay: fold([p.name, p.handle, p.specialtyLabel, p.city, ...p.genres].join(' ')), rank: p.at });
  if (want('demos')) for (const d of all.demos) rows.push({ key: d.key, type: 'demos', title: d.card.title, sub: [d.ownerName, d.genre].filter(Boolean).join(' · '), href: d.card.href, img: d.card.art, round: false,
    tags: d.needs.map((n) => 'Needs ' + (d.needLabels[n] ?? n).toLowerCase()), hay: fold([d.card.title, d.ownerName, d.genre, d.ownerCity, ...Object.values(d.needLabels)].join(' ')), rank: d.at });
  if (want('sessions')) for (const s of all.sessions) rows.push({ key: s.key, type: 'sessions', title: s.title, sub: [s.hostName, s.remote ? 'Remote' : s.city, s.live ? '' : s.when].filter(Boolean).join(' · '), href: s.href, img: s.host.photo, round: true, live: s.live,
    tags: [s.live ? 'Live now' : 'Coming up', s.remote ? 'Remote' : 'In person'], hay: fold([s.title, s.hostName, s.city, s.lookingFor].join(' ')), rank: s.live ? Number.MAX_SAFE_INTEGER : -s.at });
  if (want('studios')) for (const s of all.studios) rows.push({ key: s.key, type: 'studios', title: s.name, sub: [s.city, s.line].filter(Boolean).join(' · '), href: s.href, img: s.photo, round: false,
    tags: near(s.city), hay: fold([s.name, s.city, s.line].join(' ')), rank: s.at });
  if (want('services')) for (const o of all.offers) rows.push({ key: o.key, type: 'services', title: o.title, sub: [o.personName, o.price, o.remote ? 'Remote' : o.city].filter(Boolean).join(' · '), href: o.href, img: o.person.photo, round: true, paid: true,
    tags: [o.kind === 'service' ? 'Offered' : 'Wanted', ...(o.remote ? ['Remote'] : [])], hay: fold([o.title, o.line, o.personName, o.category ?? '', o.city ?? ''].join(' ')), rank: o.at });
  if (want('works')) for (const w of all.works) rows.push({ key: w.key, type: 'works', title: w.title, sub: [w.artist, w.year].filter(Boolean).join(' · '), href: w.href, img: w.cover, round: false,
    tags: [], hay: fold([w.title, w.artist, w.ownerName, w.year].join(' ')), rank: w.at });

  // Each kind is ordered by its own measure (newest, live first); kinds keep the order above, so unlike numbers are never compared.
  const order: Record<string, number> = { people: 0, demos: 1, sessions: 2, studios: 3, services: 4, works: 5 };
  const found = rows.filter((r) => words.every((w) => r.hay.includes(w))).sort((a, b) => order[a.type]! - order[b.type]! || b.rank - a.rank);
  // Then a match in the name comes before a match elsewhere, and what is live before the rest (a stable sort keeps the rest).
  const lead = (r: { title: string }) => (words.length && words.every((w) => fold(r.title).includes(w)) ? 1 : 0);
  found.sort((a, b) => lead(b) - lead(a) || Number(!!b.live) - Number(!!a.live));
  const hits = found.slice(0, max).map(({ hay: _h, rank: _r, ...h }) => h);
  // Filters make sense inside one kind of thing: offered once a scope is chosen, most common first.
  const count = new Map<string, number>();
  if (scope !== 'all') for (const h of hits) for (const t of h.tags) count.set(t, (count.get(t) ?? 0) + 1);
  const filters = [...count.entries()].filter(([, n]) => n < hits.length || hits.length === 1).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t]) => t);
  return { scope, q, hits, filters, total: found.length };
}
