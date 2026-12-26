/**
 * A member's published availability (Bogo 2026-12-14). One private KV document, `avail:v1:<userId>`; no table.
 * Other people see only what `publicAvailability` returns: the status, what is offered, and free start times.
 * Never why a time is unavailable, never other clients, private events, addresses or descriptions.
 */
import { cleanAvailability, freeSlots, mayRequest, AVAIL_STATUS, DEFAULT_AVAILABILITY, type Availability } from '@/lib/availability';
import { cells, isDay, localDay, tzAbbr } from '@/lib/booking-time';
import { zoneName } from '@/lib/place-tz';
import { publicClock } from './clock-of';
import { relationship } from './connections';
import { mayOpen } from './identity';
import { hasTable } from './schema';
import { HttpError, now, str } from './util';

export const AVAIL_KEY = (userId: string) => `avail:v1:${userId}`;

export async function getAvailability(env: Env, userId: string): Promise<Availability> {
  const raw = await env.WAITLIST.get(AVAIL_KEY(userId), 'json').catch(() => null);
  return raw ? cleanAvailability(raw) : { ...DEFAULT_AVAILABILITY };
}

export async function saveAvailability(env: Env, userId: string, body: unknown): Promise<Availability> {
  const a = cleanAvailability(body);
  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (typeof raw.tz === 'string' && a.tz !== raw.tz) throw new HttpError(400, 'That time zone isn’t one we know. Try a name like America/Chicago.', 'tz');
  if (a.status !== 'off') {
    if (!a.types.length) throw new HttpError(400, 'Choose at least one kind of session you offer.', 'types');
    if (!a.remote && !a.inPerson) throw new HttpError(400, 'Choose remote, in person, or both.', 'remote');
    if (a.inPerson && !a.placeId) throw new HttpError(400, 'Choose the city where you meet in person.', 'placeId');
    if (a.status !== 'inquiry' && !a.weekly.length && !a.dates.length) throw new HttpError(400, 'Add the hours you’re free, or choose “By inquiry”.', 'weekly');
  }
  await env.WAITLIST.put(AVAIL_KEY(userId), JSON.stringify(a));
  return a;
}

/** Occupied 15-minute cells for a member from now on: confirmed requests, plus sessions they host or are in. Nothing else leaves this function. */
export async function takenCells(db: D1Database, userId: string, from: number, to: number): Promise<Set<number>> {
  const taken = new Set<number>();
  if (await hasTable(db, 'session_holds')) {
    const { results } = await db.prepare('SELECT slot_start FROM session_holds WHERE user_id = ? AND slot_start >= ? AND slot_start < ?').bind(userId, from - 900_000, to).all<{ slot_start: number }>();
    for (const r of results) taken.add(r.slot_start);
  }
  if (await hasTable(db, 'open_session_joins')) {
    const { results } = await db.prepare(`SELECT s.start_at, s.end_at FROM open_sessions s WHERE s.status = 'open' AND s.start_at < ?2 AND COALESCE(s.end_at, s.start_at + 7200000) > ?3
        AND (s.host_user_id = ?1 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?1 AND j.status = 'accepted')) LIMIT 100`)
      .bind(userId, to, from).all<{ start_at: number; end_at: number | null }>().catch(() => ({ results: [] as { start_at: number; end_at: number | null }[] }));
    for (const s of results) for (const c of cells(s.start_at, Math.max(15, Math.round(((s.end_at ?? s.start_at + 7_200_000) - s.start_at) / 60_000)))) taken.add(c);
  }
  return taken;
}

export interface PublicAvailability {
  status: Exclude<Availability['status'], 'off'>;
  statusLabel: string;
  types: string[];
  remote: boolean;
  inPerson: boolean;
  tz: string;
  tzLabel: string;
  /** They show their city, so their clock may be shown. Otherwise the zone stays on the server. */
  showTz: boolean;
  durations: number[];
  noticeHours: number;
  horizonDays: number;
  /** slots = pick a published time; inquiry = propose any time; connections-only = the viewer may not ask (not a connection). */
  mode: 'slots' | 'inquiry' | 'connections-only';
  /** Only in `slots` mode: free start times (UTC ms) per day in the owner's zone, for the `minutes` asked. */
  slots?: { day: string; starts: number[] }[];
  minutes?: number;
}

/** Everything the profile's Request session sheet needs about an owner, for this viewer. Null: nothing to show (off, blocked, own page). */
export async function publicAvailability(env: Env, ownerUserId: string, viewerId: string, q: { minutes?: number; from?: string; days?: number } = {}): Promise<PublicAvailability | null> {
  if (ownerUserId === viewerId) return null;
  const db = env.DB;
  const a = await getAvailability(env, ownerUserId);
  if (a.status === 'off') return null;
  const rel = await relationship(db, viewerId, ownerUserId);
  if (rel.state === 'blocked' || rel.state === 'unavailable') return null;
  // Kept to connections or to themselves on the profile: not offered anywhere else either.
  if (!(await mayOpen(env, ownerUserId, viewerId, 'availability'))) return null;
  const t = now();
  const home = await db.prepare("SELECT place_id, location_visibility FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(ownerUserId).first<{ place_id: string | null; location_visibility: string | null }>();
  const base = {
    showTz: !!publicClock(home?.place_id, home?.location_visibility).tz,
    status: a.status, statusLabel: AVAIL_STATUS[a.status], types: a.types, remote: a.remote, inPerson: a.inPerson, tz: a.tz, tzLabel: zoneName(a.tz) + ' · ' + tzAbbr(t, a.tz),
    durations: a.durations, noticeHours: a.noticeHours, horizonDays: a.horizonDays,
  } as const;
  const may = mayRequest(a.status, { isConnection: rel.state === 'connected' });
  if (!may) return { ...base, mode: 'connections-only' };
  if (may === 'inquiry') return { ...base, mode: 'inquiry' };
  const minutes = a.durations.includes(Number(q.minutes)) ? Number(q.minutes) : a.durations[0]!;
  const slots = await slotsFor(env, ownerUserId, viewerId, a, minutes, q.from, q.days ?? 14, t);
  return { ...base, mode: 'slots', minutes, slots };
}

/** Free start times for the owner that the viewer is also free for (their own confirmed holds are hidden, never explained). */
export async function slotsFor(env: Env, ownerId: string, viewerId: string, a: Availability, minutes: number, from: string | undefined, days: number, t = now()) {
  const today = localDay(t, a.tz);
  const fromDay = from && isDay(from) && from > today ? from : today;
  const n = Math.max(1, Math.min(31, Math.round(days) || 14));
  const end = t + (a.horizonDays + 2) * 86_400_000;
  const [mine, theirs] = await Promise.all([takenCells(env.DB, ownerId, t, end), takenCells(env.DB, viewerId, t, end)]);
  for (const c of theirs) mine.add(c);
  return freeSlots({ avail: a, taken: mine, now: t, fromDay, days: n, minutes }).filter((d) => d.starts.length);
}

export const cleanDay = (v: unknown) => { const s = str(v, 10); return isDay(s) ? s : undefined; };
