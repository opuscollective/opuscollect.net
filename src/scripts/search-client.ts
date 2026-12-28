/**
 * Opus's one search, from the browser (Bogo 2026-12-23: Search and Discover are one). The Search page and the quick
 * panel (Cmd/Ctrl+K, AppRail.astro) both ask here, so they always find the same things: what GET /api/search may show
 * this member, plus any town in the world from the bundled list. A place opens in World. Words are never stored.
 */
import { CITIES, citySlug } from '@/data/cities';
import { countryName } from '@/data/places';
import { geoTowns } from '@/scripts/geo-lookup';
import { foldGeo, kmBetween } from '@/lib/geo-place';
import type { Hit, SearchResult } from '@/lib/discover-search';

export type { Hit, SearchResult };

/** The pin a place carries where other results carry a picture. */
export const PIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/></svg>';

export const townHit = (t: { name: string; region: string; country: string; lat: number; lng: number }): Hit => {
  // One of Opus's own cities has a page of its own; any other town is opened at its own point.
  const own = CITIES.find((c) => foldGeo(c.name) === foldGeo(t.name) && kmBetween(c, t) < 25);
  return { key: 'place:' + (own ? citySlug(own.name) : t.name + ':' + t.lat + ',' + t.lng), type: 'places', title: own?.name ?? t.name,
    sub: [t.region, countryName(t.country)].filter(Boolean).join(', '), href: own ? '/world/' + citySlug(own.name) : '/world?city=' + encodeURIComponent(t.name) + '&at=' + t.lat + ',' + t.lng,
    img: null, round: true, tags: [] };
};

/** Asks the server and, where places belong, the town list, and returns one list. `auto` lets a sentence pick its scope. */
export async function searchOpus(q: string, scope: string, auto = false): Promise<SearchResult> {
  const words = q.trim();
  const places = (scope === 'all' || scope === 'places') && words.length >= 2;
  const [r, towns] = await Promise.all([
    fetch('/api/search?scope=' + encodeURIComponent(scope) + (auto ? '&auto=1' : '') + '&q=' + encodeURIComponent(words), { credentials: 'same-origin' }),
    places ? geoTowns(words, scope === 'places' ? 12 : 3).catch(() => []) : [],
  ]);
  if (!r.ok) throw new Error(String(r.status));
  const res = (await r.json()) as SearchResult;
  if (!towns.length || (res.scope !== 'all' && res.scope !== 'places')) return res;
  const have = new Set(res.hits.map((h) => h.key));
  const all = towns.map(townHit).filter((h) => !have.has(h.key) && !!have.add(h.key));
  // Among everything, a town is offered when its name is what was typed, or when nothing else was found: "dre" is a person, not Dresden.
  const typed = foldGeo(words);
  // Its namesakes stay in Locations.
  const extra = res.scope === 'places' || !res.hits.length ? all : res.hits.some((h) => h.type === 'places') ? [] : all.filter((h) => typed === foldGeo(h.title) || typed.startsWith(foldGeo(h.title) + ' ')).slice(0, 2);
  return { ...res, hits: [...res.hits, ...extra], total: res.total + extra.length };
}
