/**
 * Opus score (working name; Bogo 2026-12-02): how much of a city is on Opus. Members there over the people
 * who live there, shown as a percentage with a slim bar, so the community can watch a city fill in.
 *
 * Real numbers only:
 * - Members = published people Opus counts in that city (the same people the city card counts; never samples,
 *   never studios or groups).
 * - Population = everyone living within AREA_KM of the city, added up from the bundled GeoNames list of towns of
 *   1,000+ people (scripts/gen-geo.mjs). AREA_KM is the same distance World uses to say who is "in" a city.
 * - Nothing can be bought: the score is one division.
 * The bar would be invisible if it drew the raw percentage, so it shows the way to the next milestone
 * ("1 in 100,000 people") and says so in words. Pure: no DOM. Relative imports with .ts for `node --test`.
 */
export const AREA_KM = 100;
/** "1 in N people" marks a city passes on the way up. */
export const MILESTONES = [1_000_000, 250_000, 100_000, 25_000, 10_000, 2_500, 1_000, 250, 100, 25, 10] as const;

export interface Score {
  members: number;
  population: number;
  /** Members as a share of the population, 0 to 1. */
  share: number;
  /** "0.00046%" */
  pct: string;
  /** One member for every this many people (0 when nobody is here yet). */
  oneIn: number;
  /** Milestones passed, 0 to MILESTONES.length. Drives how filled the city looks on the map. */
  level: number;
  /** The next mark, how many more members reach it, and how far along the bar is (0 to 1). Null at the top. */
  next: { oneIn: number; need: number; progress: number } | null;
}

/** Two meaningful digits, never an exponent: 0.00046%, 0.012%, 1.5%, 23%. */
export function pctText(share: number): string {
  if (!(share > 0)) return '0%';
  const x = Math.min(100, share * 100);
  const digits = Math.min(10, Math.max(0, 1 - Math.floor(Math.log10(x))));
  return `${x.toFixed(digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')}%`;
}

export function score(members: number, population: number): Score | null {
  if (!(population > 0) || members < 0) return null;
  const m = Math.floor(members);
  const share = Math.min(1, m / population);
  const target = (n: number) => Math.ceil(population / n);
  let level = 0;
  while (level < MILESTONES.length && m > 0 && m >= target(MILESTONES[level])) level++;
  const n = MILESTONES[level];
  const prev = level ? target(MILESTONES[level - 1]) : 0;
  const next = n === undefined ? null
    : { oneIn: n, need: target(n) - m, progress: Math.min(1, Math.max(0, (m - prev) / Math.max(1, target(n) - prev))) };
  return { members: m, population, share, pct: pctText(share), oneIn: m ? Math.round(population / m) : 0, level, next };
}

// ---------- Population lookup over the bundled files ----------
export const AREAS_PATH = '/data/geo/areas.txt';
export const popTile = (lat: number, lng: number) => `p${Math.floor(lat / 10) + 9}_${Math.floor(lng / 10) + 18}`;
export const popTilePath = (tile: string) => `/data/geo/pop/${tile}.txt`;

export interface PopRow { lat: number; lng: number; pop: number }
export function parsePop(text: string): PopRow[] {
  const out: PopRow[] = [];
  for (const line of text.split('\n')) {
    const [la, lo, p] = line.split('\t');
    if (la && lo && p) out.push({ lat: Number(la) / 100, lng: Number(lo) / 100, pop: Number(p) });
  }
  return out;
}

const R = Math.PI / 180;
export function kmApart(aLat: number, aLng: number, bLat: number, bLng: number) {
  const x = Math.sin(aLat * R) * Math.sin(bLat * R) + Math.cos(aLat * R) * Math.cos(bLat * R) * Math.cos((aLng - bLng) * R);
  return Math.acos(Math.min(1, Math.max(-1, x))) * 6371;
}

/** A big city's ready-made total, when the point is that city (its centre within `km`). */
export function areaNear(areas: PopRow[], lat: number, lng: number, km = 15): number | null {
  let best: PopRow | null = null, d = km;
  for (const a of areas) {
    if (Math.abs(a.lat - lat) > 0.5) continue;
    const k = kmApart(lat, lng, a.lat, a.lng);
    if (k <= d) { d = k; best = a; }
  }
  return best ? best.pop : null;
}

/** The 10° squares a circle of AREA_KM around a point touches (one to four of them). */
export function tilesAround(lat: number, lng: number, km = AREA_KM): string[] {
  const dLat = km / 111, dLng = km / (111 * Math.max(0.05, Math.cos(lat * R)));
  const wrap = (x: number) => ((x + 180) % 360 + 360) % 360 - 180;
  const set = new Set<string>();
  for (const la of [lat - dLat, lat + dLat]) for (const lo of [lng - dLng, lng + dLng]) set.add(popTile(Math.max(-89.99, Math.min(89.99, la)), wrap(lo)));
  return [...set];
}

export function peopleWithin(rows: PopRow[], lat: number, lng: number, km = AREA_KM): number {
  let sum = 0;
  for (const r of rows) if (Math.abs(r.lat - lat) <= km / 111 + 0.01 && kmApart(lat, lng, r.lat, r.lng) <= km) sum += r.pop;
  return sum;
}

/** "1 in 215,760 people", and the line under the bar. */
export const oneInText = (s: Score) => (s.oneIn ? `1 in ${s.oneIn.toLocaleString('en-US')} people` : 'Nobody here yet');
export function nextText(s: Score, city: string): string {
  if (!s.next) return `${city} is as full as the score goes`;
  const who = s.next.need === 1 ? '1 more person' : `${s.next.need.toLocaleString('en-US')} more people`;
  return `${who} to reach 1 in ${s.next.oneIn.toLocaleString('en-US')}`;
}

/**
 * A city's own population (Bogo 2026-12-18: the card's numbers were "VERY" wrong; it used to add up every town
 * within AREA_KM, which counted New York's boroughs on top of New York and gave Tuscaloosa Birmingham's people).
 * One definition: the city itself. `exact` (a town chosen from the bundled list, whose id carries the town's own
 * coordinates) takes the nearest town within 5 km; otherwise, and when no town is that near, the largest town within
 * CITY_KM is the city the point stands for (an Opus city's centre may sit a few km from GeoNames' point).
 */
export const CITY_KM = 15;
export function cityPeople(rows: PopRow[], lat: number, lng: number, exact = false): number | null {
  let here: PopRow | null = null, hereKm = 5, big: PopRow | null = null;
  for (const r of rows) {
    if (Math.abs(r.lat - lat) > CITY_KM / 111 + 0.01) continue;
    const k = kmApart(lat, lng, r.lat, r.lng);
    if (k > CITY_KM) continue;
    if (k < hereKm) { here = r; hereKm = k; }
    if (!big || r.pop > big.pop) big = r;
  }
  return (exact && here ? here.pop : big?.pop) || null;
}
