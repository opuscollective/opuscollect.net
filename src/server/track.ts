/**
 * Privacy-conscious product events (Bogo 2026-12-12: "understand actual user behavior", no analytics platform).
 * One row = a member did a named thing at a time. No IP, no device, no page text, nothing sent to anyone else.
 * Read on /account/access (admins). Never throws and never slows the action down by more than one insert.
 */
import { hasTable } from './schema';
import { now } from './util';
import { homeDayStart } from '@/lib/insights';

/** The only names kept; anything else is dropped so the table can't become a log of everything. */
export const EVENTS = [
  'account_created', 'email_confirmed', 'profile_published', 'work_added', 'connection_sent', 'connection_accepted',
  'message_sent', 'session_started', 'session_asked', 'session_joined', 'studio_listed', 'booking_requested',
  'demo_uploaded', 'demo_published', 'demo_request', 'demo_contribution', 'invite_made', 'report_made', 'feedback_sent', 'came_back',
  // The feed (2026-12-22): that a member did it and when. Never which post, whose, or what was looked at or played.
  'post_published', 'post_liked', 'post_commented', 'post_reposted', 'post_saved', 'follow_added',
] as const;
export type EventName = (typeof EVENTS)[number];

export async function track(env: Env, userId: string | null, name: EventName) {
  try {
    if (!(EVENTS as readonly string[]).includes(name) || !(await hasTable(env.DB, 'product_events'))) return;
    await env.DB.prepare('INSERT INTO product_events (user_id, name, at) VALUES (?, ?, ?)').bind(userId, name, now()).run();
  } catch (e) { console.error('track', name, e); }
}

/** Things worth knowing once a day per member, not every time: opening Opus ("do they return?"), sending a message. */
export async function trackDaily(env: Env, userId: string, name: 'came_back' | 'message_sent') {
  try {
    if (!(await hasTable(env.DB, 'product_events'))) return;
    // Once per home day (Central Time), the day the dashboard counts in. Before 2026-12-19 this was once per UTC day,
    // so a visit in the evening and one the next morning could share a row: daily actives before then read slightly low.
    const day = homeDayStart(now());
    await env.DB.prepare('INSERT INTO product_events (user_id, name, at) SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM product_events WHERE user_id = ?1 AND name = ?2 AND at >= ?4)').bind(userId, name, now(), day).run();
  } catch (e) { console.error('trackDaily', e); }
}

export interface Funnel { name: string; people: number; times: number }
/** How many different members did each thing, since a time. */
export async function funnel(db: D1Database, since: number): Promise<Funnel[]> {
  if (!(await hasTable(db, 'product_events'))) return [];
  const r = await db.prepare('SELECT name, COUNT(DISTINCT user_id) AS people, COUNT(*) AS times FROM product_events WHERE at >= ? GROUP BY name').bind(since).all<Funnel>();
  const by = new Map(r.results.map((x) => [x.name, x]));
  return EVENTS.map((n) => by.get(n) ?? { name: n, people: 0, times: 0 });
}
/** Members active on two or more different days since a time. */
export async function returning(db: D1Database, since: number): Promise<number> {
  if (!(await hasTable(db, 'product_events'))) return 0;
  const r = await db.prepare("SELECT COUNT(*) AS n FROM (SELECT user_id FROM product_events WHERE name = 'came_back' AND at >= ? GROUP BY user_id HAVING COUNT(*) >= 2)").bind(since).first<{ n: number }>();
  return r?.n ?? 0;
}
