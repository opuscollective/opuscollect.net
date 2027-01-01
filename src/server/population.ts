/**
 * The one place Opus Population is counted (Bogo 2027-01-01). Every screen that says a number asks here.
 *
 * Who counts: a person with a published profile, a confirmed email (or a used invitation), whose access has not been
 * ended and who has not turned off "Show me in World". Each person once, however many pages they have. Studios, groups and
 * sample listings are never counted, on any build.
 * World: all of them, wherever they are, including those who keep their city to themselves.
 * City: only those who show their city to everyone. A suburb counts toward its city, as it does on the map. Someone who
 * hides their city, shows only a region, or keeps it to connections is in the world's number alone, and nothing says so.
 * (`location_visibility` alone decides: src/server/identity.ts writes 'hidden' there for anyone who narrowed their city.)
 *
 * Counted live from the rows, never stored or stepped, so leaving, moving, hiding or deleting an account is right at once.
 */
import type { Arrival, CityPop, Population } from '@/lib/population';
import { confirmedOwner, hiddenOwners } from './directory';
import { hasInWorld } from './schema';

/** `viewerId`: leave out whoever that member never sees (blocked either way), for a number that stands beside a list of people. */
async function members(env: Env, viewerId?: string) {
  const db = env.DB;
  const [listed, confirmed, revoked] = await Promise.all([hasInWorld(db), confirmedOwner(db, 'p.owner_user_id'), hiddenOwners(env, viewerId)]);
  const gone = JSON.stringify([...revoked]);
  return {
    gone,
    who: `p.kind = 'musician' AND p.status = 'published' ${listed ? 'AND p.in_world = 1' : ''} ${confirmed} AND p.owner_user_id NOT IN (SELECT value FROM json_each(?1))`,
    shown: `p.place_id IS NOT NULL AND p.location_visibility IN ('city', 'metro')`,
  };
}

export async function worldPopulation(env: Env, viewerId?: string): Promise<number> {
  const { who, gone } = await members(env, viewerId);
  return (await env.DB.prepare(`SELECT COUNT(DISTINCT p.owner_user_id) AS n FROM profiles p WHERE ${who}`).bind(gone).first<{ n: number }>())?.n ?? 0;
}

type Row = { id: string; name: string; region: string | null; country_name: string; lat: number; lng: number; n: number };
const city = (r: Row): CityPop => ({ id: r.id, name: r.name, ...(r.region ? { region: r.region } : {}), countryName: r.country_name, lat: r.lat, lng: r.lng, n: r.n });

/** Every city with somebody in it, most first, and the world's own number. */
export async function population(env: Env, viewerId?: string): Promise<Population> {
  const { who, shown, gone } = await members(env, viewerId);
  const [world, { results }] = await Promise.all([
    worldPopulation(env, viewerId),
    env.DB.prepare(`SELECT m.id, m.name, m.region, m.country_name, m.lat, m.lng, COUNT(DISTINCT p.owner_user_id) AS n
      FROM profiles p JOIN places pl ON pl.id = p.place_id JOIN places m ON m.id = pl.metro_id
      WHERE ${who} AND ${shown} GROUP BY m.id ORDER BY n DESC, m.name LIMIT 5000`).bind(gone).all<Row>(),
  ]);
  return { world, cities: results.map(city) };
}

/** The city this member is counted in, with its number: null when they have no city or keep it to themselves. */
async function cityOf(env: Env, userId: string): Promise<CityPop | null> {
  const { who, shown, gone } = await members(env);
  const r = await env.DB.prepare(`WITH mine AS (SELECT pl.metro_id AS id FROM profiles p JOIN places pl ON pl.id = p.place_id WHERE p.owner_user_id = ?2 AND ${who} AND ${shown} LIMIT 1)
    SELECT m.id, m.name, m.region, m.country_name, m.lat, m.lng, COUNT(DISTINCT p.owner_user_id) AS n
    FROM mine JOIN places m ON m.id = mine.id JOIN places pl ON pl.metro_id = m.id JOIN profiles p ON p.place_id = pl.id
    WHERE ${who} AND ${shown} GROUP BY m.id`).bind(gone, userId).first<Row>();
  return r ? city(r) : null;
}

/* ---------- arriving: said once ---------- */

const KEY = (userId: string) => `arrival:${userId}`;
/** Read after the member was added, so the number already has them in it. `first`: nobody else is counted there. */
async function arrival(env: Env, userId: string, grew: boolean): Promise<Arrival> {
  const [world, at] = await Promise.all([worldPopulation(env), cityOf(env, userId)]);
  return { grew, world, city: at, first: at?.n === 1 };
}
/** Called only when a profile really went from not published to published. Null for someone who has been through it. */
export async function arrive(env: Env, userId: string): Promise<Arrival | null> {
  if (await env.WAITLIST.get(KEY(userId))) return null;
  // A member from before this welcome existed, back after taking their page down, is not arriving for the first time.
  const before = (await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE user_id = ? AND action = 'profile.published'").bind(userId).first<{ n: number }>())?.n ?? 0;
  if (before > 1) { await env.WAITLIST.put(KEY(userId), 'seen'); return null; }
  await env.WAITLIST.put(KEY(userId), 'due');
  // Someone who chose not to be shown in World is not in the number, so it must not be seen to move for them.
  const { who, gone } = await members(env);
  const counted = !!(await env.DB.prepare(`SELECT 1 AS x FROM profiles p WHERE p.owner_user_id = ?2 AND ${who}`).bind(gone, userId).first());
  return arrival(env, userId, counted);
}
/** A welcome that was interrupted (a reload, a lost answer) is shown again with the numbers standing still. */
export const unfinishedArrival = async (env: Env, userId: string): Promise<Arrival | null> => ((await env.WAITLIST.get(KEY(userId))) === 'due' ? arrival(env, userId, false) : null);
export const arrived = (env: Env, userId: string) => env.WAITLIST.put(KEY(userId), 'seen');
