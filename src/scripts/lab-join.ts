/** What the server would answer, for the walk-through at /lab/join. Example numbers, labelled on the page; nothing leaves the browser. */
import { PLACE_BY_ID } from '@/data/places';
import type { Arrival, CityPop, Population } from '@/lib/population';

const HERE: Record<string, number> = { Birmingham: 24, Atlanta: 11, Nashville: 7, 'Los Angeles': 9, 'New York': 8, London: 6, Lagos: 5, Tokyo: 3, Toronto: 4, Paris: 3 };
const WORLD = 97; // more than the cities hold: some keep theirs to themselves
const cities = (): CityPop[] => [...PLACE_BY_ID.values()].filter((p) => p.kind === 'metro' && HERE[p.name] && (p.name !== 'Birmingham' || p.country === 'US'))
  .map((p) => ({ id: p.id, name: p.name, region: p.region, countryName: p.countryName, lat: p.lat, lng: p.lng, n: HERE[p.name] }));
const say = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });

(window as unknown as { __labJoin: (f: (u: URL, init?: RequestInit) => Response) => void }).__labJoin((u, init) => {
  if (u.pathname === '/api/profile/username') return say({ ok: true, username: u.searchParams.get('u') });
  if (u.pathname === '/api/profile/image') return say({});
  if (u.pathname === '/api/access') return say({ error: 'In this walk-through no invitation is made.' }, 400);
  if (u.pathname === '/api/population') return say(init?.method === 'POST' ? { ok: true } : ({ world: WORLD, cities: cities() } satisfies Population));
  const b = JSON.parse(String(init?.body ?? '{}')) as { handle?: string; publish?: boolean; placeId?: string; locationVisibility?: string };
  if (!b.publish) return say({ profile: { handle: b.handle ?? '' } });
  const p = b.placeId && b.locationVisibility !== 'hidden' ? PLACE_BY_ID.get(b.placeId) : null, was = p ? (cities().find((c) => c.id === p.id)?.n ?? 0) : 0;
  const joined: Arrival = { grew: true, world: WORLD + 1, first: !was, city: p ? { id: p.id, name: p.name, region: p.region, countryName: p.countryName, lat: p.lat, lng: p.lng, n: was + 1 } : null };
  return say({ profile: { handle: b.handle ?? '' }, joined });
});
