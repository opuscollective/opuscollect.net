/**
 * Opus Population in the browser: the one answer of GET /api/population, asked once and kept for a minute, and the
 * lookup World's card and both searches share. Nothing is counted here, and nothing is estimated while it loads.
 */
import { kmBetween } from '@/lib/geo-place';
import type { CityPop, Population } from '@/lib/population';

let asked: Promise<Population | null> | null = null, at = 0;
/** Null for a visitor, or when it can't be read: then no number is drawn anywhere. */
export function opusPopulation(): Promise<Population | null> {
  if (asked && Date.now() - at < 60_000) return asked;
  at = Date.now();
  return (asked = fetch('/api/population', { credentials: 'same-origin' }).then((r) => (r.ok ? (r.json() as Promise<Population>) : null)).catch(() => null)
    .then((p) => { if (!p) asked = null; return p; }));
}
/** A city by its id, else the one standing on the same point (a town typed in search has no id). */
export const cityIn = (p: Population | null, c: { id?: string; lat: number; lng: number }): CityPop | null =>
  p?.cities.find((x) => x.id === c.id) ?? p?.cities.map((x) => ({ x, d: kmBetween(x, c) })).filter((o) => o.d < 5).sort((a, b) => a.d - b.d)[0]?.x ?? null;
