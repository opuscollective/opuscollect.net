/**
 * The admin dashboard's numbers (/account/access; Bogo 2026-12-15: "a little more in depth").
 * Every value is a COUNT read from Opus's own tables at the moment the page is opened: nothing is estimated,
 * sampled or kept. No message text, no file, no private Demo or invite-only Session is read: only how many there are.
 * The one list of names (Latest) holds public steps only.
 * A table that is not in this database yet counts as 0 (each query stands alone, so one missing table changes one number).
 * Arithmetic and labels are pure, in src/lib/insights.ts.
 */
import { DAY, HOME_ZONE, dayOf, daySeries, funnelRows, zoneOffsetMs, type DayCount, type StepRow } from '@/lib/insights';
import { PLACE_BY_ID } from '@/data/places';
import { SPECIALTIES, toSpecialty } from '@/data/specialties';
import { hasTable } from './schema';
import { now } from './util';

export interface Stat { key: string; label: string; total: number; week: number; note?: string }
export interface Ranked { label: string; n: number }
export interface Recent { name: string; at: number; who: string | null; handle: string | null }
export interface Insights {
  signups: DayCount[];
  signupsWeek: number; signupsPrevWeek: number;
  funnel: StepRow[];
  activity: Stat[];
  active: { today: number; week: number; month: number; returning: number };
  cities: Ranked[]; cityCount: number;
  specialties: Ranked[];
  invites: { links: number; live: number; places: number; used: number; joinedByInvite: number };
  waiting: { reports: number; feedback: number; errors: number; unconfirmed: number; noProfile: number; requests: number };
  recent: Recent[];
}

export const SIGNUP_DAYS = 14;

export async function insights(db: D1Database): Promise<Insights> {
  const t = now();
  const n = async (q: string, ...b: unknown[]) => Number((await db.prepare(q).bind(...b).first<{ n: number }>().catch(() => null))?.n ?? 0);
  const all = async <T>(q: string, ...b: unknown[]) => (await db.prepare(q).bind(...b).all<T>().catch(() => ({ results: [] as T[] }))).results;
  const off = zoneOffsetMs(HOME_ZONE, t);
  const today = dayOf(t, off);
  const weekAgo = t - 7 * DAY, twoWeeksAgo = t - 14 * DAY, monthAgo = t - 30 * DAY;
  const events = await hasTable(db, 'product_events');

  const perDay = await all<{ day: number; n: number }>('SELECT CAST((created_at + ?1) / 86400000 AS INTEGER) AS day, COUNT(*) AS n FROM users WHERE created_at >= ?2 GROUP BY day', off, (today - SIGNUP_DAYS + 1) * DAY - off);
  const signups = daySeries(perDay, today, SIGNUP_DAYS);
  // The two weeks in words are the same calendar days as the bars, so the sentence and the chart always agree.
  const sum = (d: DayCount[]) => d.reduce((a, x) => a + x.n, 0);
  const signupsWeek = sum(signups.slice(-7)), signupsPrevWeek = sum(signups.slice(-14, -7));

  // Onboarding, counted as the state of things now (not from the event log, which only began with early access).
  const [accounts, confirmed, live, made, connected] = await Promise.all([
    n('SELECT COUNT(*) AS n FROM users'),
    n('SELECT COUNT(*) AS n FROM users WHERE email_verified_at IS NOT NULL'),
    n("SELECT COUNT(DISTINCT owner_user_id) AS n FROM profiles WHERE kind = 'musician' AND status = 'published'"),
    n("SELECT COUNT(*) AS n FROM (SELECT owner_user_id AS u FROM releases WHERE status = 'published' UNION SELECT owner_user_id FROM demos WHERE status = 'active')")
      .then(async (x) => x || n("SELECT COUNT(DISTINCT owner_user_id) AS n FROM releases WHERE status = 'published'")),
    n("SELECT COUNT(*) AS n FROM (SELECT requester_id AS u FROM connections WHERE status = 'accepted' UNION SELECT addressee_id FROM connections WHERE status = 'accepted')"),
  ]);
  const funnel = funnelRows([
    { key: 'accounts', label: 'Created an account', n: accounts },
    { key: 'confirmed', label: 'Confirmed their email', n: confirmed },
    { key: 'live', label: 'Published a profile', n: live },
    { key: 'made', label: 'Added a work or a sound', n: made },
    { key: 'connected', label: 'Connected with someone', n: connected },
  ]);

  const pair = async (key: string, label: string, total: string, week: string, note?: string): Promise<Stat> => {
    const [a, b] = await Promise.all([n(total), n(week, weekAgo)]);
    return { key, label, total: a, week: b, note };
  };
  const activity = await Promise.all([
    pair('works', 'Works', "SELECT COUNT(*) AS n FROM releases WHERE status = 'published'", "SELECT COUNT(*) AS n FROM releases WHERE status = 'published' AND created_at >= ?"),
    pair('demos', 'Sounds', "SELECT COUNT(*) AS n FROM demos WHERE status = 'active'", "SELECT COUNT(*) AS n FROM demos WHERE status = 'active' AND created_at >= ?"),
    pair('sessions', 'Sessions opened', "SELECT COUNT(*) AS n FROM open_sessions", 'SELECT COUNT(*) AS n FROM open_sessions WHERE created_at >= ?'),
    pair('requests', 'Session requests', 'SELECT COUNT(*) AS n FROM session_requests', 'SELECT COUNT(*) AS n FROM session_requests WHERE created_at >= ?'),
    pair('connections', 'Connections', "SELECT COUNT(*) AS n FROM connections WHERE status = 'accepted'", "SELECT COUNT(*) AS n FROM connections WHERE status = 'accepted' AND COALESCE(responded_at, created_at) >= ?"),
    pair('messages', 'Messages', 'SELECT COUNT(*) AS n FROM dm_messages', 'SELECT COUNT(*) AS n FROM dm_messages WHERE created_at >= ?'),
    pair('studios', 'Studios', "SELECT COUNT(*) AS n FROM profiles WHERE kind = 'studio' AND status = 'published'", "SELECT COUNT(*) AS n FROM profiles WHERE kind = 'studio' AND status = 'published' AND created_at >= ?"),
    pair('groups', 'Groups', 'SELECT COUNT(*) AS n FROM clan_details WHERE is_sample = 0', 'SELECT COUNT(*) AS n FROM clan_details WHERE is_sample = 0 AND created_at >= ?'),
  ]);

  // Members who opened Opus: `came_back` is written once per member per day (track.ts), so these are people, not visits.
  const opened = (since: number) => (events ? n("SELECT COUNT(DISTINCT user_id) AS n FROM product_events WHERE name = 'came_back' AND at >= ?", since) : Promise.resolve(0));
  const [aToday, aWeek, aMonth, returning] = await Promise.all([
    // Today is read from sign-in sessions (last seen), because `came_back` is kept once per UTC day, not per home day.
    n('SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE last_seen_at >= ?', today * DAY - off), opened(weekAgo), opened(monthAgo),
    events ? n("SELECT COUNT(*) AS n FROM (SELECT user_id FROM product_events WHERE name = 'came_back' AND at >= ? GROUP BY user_id HAVING COUNT(*) >= 2)", weekAgo) : Promise.resolve(0),
  ]);

  // Where and who: published people only, by the city on their profile and their Primary Specialty.
  const [byPlace, bySpec] = await Promise.all([
    all<{ id: string | null; n: number }>("SELECT place_id AS id, COUNT(*) AS n FROM profiles WHERE kind = 'musician' AND status = 'published' AND place_id IS NOT NULL GROUP BY place_id"),
    all<{ k: string | null; n: number }>("SELECT primary_specialty AS k, COUNT(*) AS n FROM profiles WHERE kind = 'musician' AND status = 'published' GROUP BY primary_specialty ORDER BY n DESC"),
  ]);
  // A suburb counts with its city, as everywhere else on Opus.
  const metros = new Map<string, number>();
  for (const r of byPlace) {
    const p = r.id ? PLACE_BY_ID.get(r.id) : undefined;
    const m = p ? PLACE_BY_ID.get(p.metroId) ?? p : undefined;
    const label = m ? [m.name, m.country === 'US' ? m.region : m.countryName].filter(Boolean).join(', ') : 'Somewhere else';
    metros.set(label, (metros.get(label) ?? 0) + Number(r.n));
  }
  const cityAll = [...metros].map(([label, c]) => ({ label, n: c })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  const specs = new Map<string, number>();
  for (const r of bySpec) {
    const k = toSpecialty(r.k);
    const label = k ? SPECIALTIES[k].label : 'Not chosen';
    specs.set(label, (specs.get(label) ?? 0) + Number(r.n));
  }

  const [links, liveLinks, places, used, joinedByInvite] = await Promise.all([
    n('SELECT COUNT(*) AS n FROM access_invites'),
    n('SELECT COUNT(*) AS n FROM access_invites WHERE revoked_at IS NULL AND uses < max_uses AND (expires_at IS NULL OR expires_at > ?)', t),
    n('SELECT COALESCE(SUM(max_uses), 0) AS n FROM access_invites'),
    n('SELECT COALESCE(SUM(uses), 0) AS n FROM access_invites'),
    n('SELECT COUNT(*) AS n FROM access_uses'),
  ]);

  const [reports, feedback, errors, noProfile, requests] = await Promise.all([
    n('SELECT COUNT(*) AS n FROM reports WHERE resolved_at IS NULL'),
    n("SELECT COUNT(*) AS n FROM member_feedback WHERE resolved_at IS NULL AND kind <> 'error'"),
    n("SELECT COUNT(*) AS n FROM member_feedback WHERE resolved_at IS NULL AND kind = 'error'"),
    n("SELECT COUNT(*) AS n FROM users u WHERE u.email_verified_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM profiles p WHERE p.owner_user_id = u.id AND p.kind = 'musician' AND p.status = 'published')"),
    n("SELECT COUNT(*) AS n FROM connections WHERE status = 'pending'"),
  ]);

  // The latest things members did, by name: only things that are public by nature (joining, a live profile, a work,
  // a Demo made public, a studio listed). Private Demos, Sessions, messages and requests are never named here; they
  // appear on this page only as totals.
  const recent = events ? await all<Recent>(`SELECT e.name, e.at,
      (SELECT display_name FROM profiles p WHERE p.owner_user_id = e.user_id AND p.kind = 'musician') AS who,
      (SELECT handle FROM profiles p WHERE p.owner_user_id = e.user_id AND p.kind = 'musician') AS handle
    FROM product_events e WHERE e.name IN ('account_created', 'email_confirmed', 'profile_published', 'work_added', 'demo_published', 'studio_listed') ORDER BY e.at DESC, e.id DESC LIMIT 12`) : [];

  return {
    signups, signupsWeek, signupsPrevWeek,
    funnel, activity,
    active: { today: aToday, week: aWeek, month: aMonth, returning },
    cities: cityAll.slice(0, 8), cityCount: cityAll.filter((c) => c.label !== 'Somewhere else').length,
    specialties: [...specs].map(([label, c]) => ({ label, n: c })).sort((a, b) => b.n - a.n).slice(0, 8),
    invites: { links, live: liveLinks, places, used, joinedByInvite },
    waiting: { reports, feedback, errors, unconfirmed: Math.max(0, accounts - confirmed), noProfile, requests },
    recent,
  };
}
