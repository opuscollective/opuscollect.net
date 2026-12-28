/**
 * Opus Insights: the events Opus's own tables cannot answer (who opened an invitation, which area a member used,
 * what failed). Table `insight_events`, migration 0049. While that table is not in the database this file does
 * nothing at all, so it is safe to ship before the migration is approved.
 *
 * Privacy rules, enforced here and not left to callers:
 *  - only the names in NAMES are kept;
 *  - a visitor is a code from a salt that changes daily (no IP is stored; the code cannot be linked across days);
 *  - the device is "Phone · Safari" and nothing finer;
 *  - `prop` is built here from a route's shape (Opus's own place names only): never a query, a body, a handle, an id or a code;
 *  - one person can add at most 30 rows of a kind in an hour;
 *  - nothing is recorded about what a member typed, read, played to the end or wrote.
 * Read on /account/access by admins (src/server/insights-data.ts). Never throws.
 */
import { DAY, HOME_ZONE, zoneOffsetMs } from '@/lib/insights';
import { deviceOf, localToUtc } from '@/lib/insights-core';
import { softPlace } from '@/lib/soft-place';
import { userIdFromRequest } from './chat';
import { hasTable } from './schema';
import { now } from './util';

export const NAMES = [
  'visit_landing', 'invite_open', 'signup_view',
  'area_home', 'area_world', 'area_discover', 'area_sounds', 'area_sessions', 'area_profile', 'area_network', 'area_works',
  'search', 'search_empty', 'play',
  'fail_signin', 'fail_confirm', 'fail_server', 'fail_upload', 'fail_play', 'fail_save', 'fail_session',
] as const;
export type InsightName = (typeof NAMES)[number];
/** Counted once a day per person: "how many people", not "how many page loads". */
const DAILY = new Set<string>(['visit_landing', 'invite_open', 'signup_view', 'area_home', 'area_world', 'area_discover', 'area_sounds', 'area_sessions', 'area_profile', 'area_network', 'area_works']);

const HOURLY = 30;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function anonOf(env: Env, request: Request): Promise<string> {
  const t = now();
  const day = Math.floor((t + zoneOffsetMs(HOME_ZONE, t)) / DAY);
  const key = 'ins:salt:' + day;
  let salt = await env.WAITLIST.get(key).catch(() => null);
  if (!salt) { salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer); await env.WAITLIST.put(key, salt, { expirationTtl: 2 * 86_400 }).catch(() => {}); }
  const who = (request.headers.get('cf-connecting-ip') ?? '') + '|' + (request.headers.get('user-agent') ?? '');
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + who))).slice(0, 16);
}

export async function note(env: Env, name: InsightName, o: { userId?: string | null; request?: Request; prop?: string }) {
  try {
    if (!(NAMES as readonly string[]).includes(name) || !env?.DB || !(await hasTable(env.DB, 'insight_events'))) return;
    const t = now();
    const ua = o.request?.headers.get('user-agent') ?? '';
    // Automated traffic is not an audience: anything that names itself a bot, crawler, preview fetcher or monitor is left out.
    if (!o.userId && (!ua || /bot|crawl|spider|slurp|preview|monitor|headless|curl|wget|python|go-http|facebookexternalhit|embedly/i.test(ua))) return;
    const d = deviceOf(ua);
    const device = d.form === 'Unknown' ? '' : d.form + ' · ' + d.browser;
    const userId = o.userId ?? null;
    const anon = userId || !o.request ? null : await anonOf(env, o.request);
    const prop = (o.prop ?? '').slice(0, 80);
    if (DAILY.has(name)) {
      const off = zoneOffsetMs(HOME_ZONE, t);
      const dayStart = localToUtc(Math.floor((t + off) / DAY) * DAY);
      await env.DB.prepare('INSERT INTO insight_events (name, user_id, anon, device, prop, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM insight_events WHERE name = ?1 AND at >= ?7 AND ((?2 IS NOT NULL AND user_id = ?2) OR (?2 IS NULL AND anon = ?3)))')
        .bind(name, userId, anon, device, prop, t, dayStart).run();
    } else {
      // Everything else is counted each time, but one person (or one visitor code) can add at most HOURLY rows of a
      // kind in an hour, so a script hammering a form cannot fill the table.
      await env.DB.prepare('INSERT INTO insight_events (name, user_id, anon, device, prop, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COUNT(*) FROM insight_events WHERE name = ?1 AND at >= ?7 AND ((?2 IS NOT NULL AND user_id = ?2) OR (?2 IS NULL AND anon = ?3))) < ?8')
        .bind(name, userId, anon, device, prop, t, t - 3_600_000, HOURLY).run();
    }
  } catch (e) { console.error('insight', name, e); }
}

/**
 * An address as its shape, so no person or thing can be read from it: only the names of Opus's own places and
 * page words are kept; a handle is ":handle" and every id, code, slug or token is ":id".
 */
const PLACES = new Set(['api', 'account', 'world', 'discover', 'search', 'sounds', 'demos', 'sessions', 'works', 'network', 'events', 'studios', 'business', 'services', 'opportunities', 'projects', 'messages',
  'feedback', 'party', 'bookings', 'invite', 'sign-in', 'sign-up', 'start', 'verify', 'reset', 'forgot', 'legal', 'about', 'r', 'me', 'lab', 'future', 'charts', 'airplay', 'venues', 'verified']);
const WORDS = new Set(['new', 'mine', 'add', 'requests', 'connect', 'spotify', 'manage', 'links', 'payouts', 'switch', 'happening', 'privacy', 'terms', 'content',
  'profile', 'page', 'photos', 'discord', 'connected', 'availability', 'access', 'moderation', 'help', 'world', 'invite',
  'auth', 'login', 'login-verify', 'register', 'confirm-code', 'files', 'art', 'link', 'details', 'quick', 'claim', 'search', 'socket', 'active', 'media', 'thumb', 'lookup', 'unread',
  'profile', 'releases', 'status', 'session-requests', 'posts', 'connections', 'people', 'suggestions', 'live', 'insights', 'notifications', 'highlights', 'parties', 'travel', 'guide']);
export const shape = (path: string) => path.split('/').map((s, i) => (s === '' ? s : i === 1 ? (PLACES.has(s) ? s : ':handle') : i === 2 && path.startsWith('/api/') ? (PLACES.has(s) || WORDS.has(s) ? s : ':id') : WORDS.has(s) ? s : ':id')).join('/').slice(0, 60);

const AREAS: [RegExp, InsightName][] = [
  [/^\/account\/world$/, 'area_home'], [/^\/world(\/|$)/, 'area_world'], [/^\/(search|explore)$/, 'area_discover'], [/^\/(sounds|demos)(\/|$)/, 'area_sounds'],
  [/^\/sessions(\/|$)/, 'area_sessions'], [/^\/network$/, 'area_network'], [/^\/works(\/|$)/, 'area_works'],
];
/**
 * What one finished request says, if anything. Called through observe() after the response exists, so nothing a
 * member does waits on it and no feature has to remember to call it.
 */
export function classify(method: string, path: string, status: number, signedIn: boolean, range: string | null): { name: InsightName; prop?: string } | null {
  const p = path.replace(/\/+$/, '') || '/';
  const api = p.startsWith('/api/');
  if (status >= 500 && !p.startsWith('/_astro/')) return { name: 'fail_server', prop: method + ' ' + shape(p) + ' ' + status };
  if (api) {
    const bad = status >= 400 && status !== 401 && status !== 429;
    if (/^\/api\/demos\/[^/]+\/files\/[^/]+$/.test(p) && method === 'GET') {
      if (bad && status !== 404) return { name: 'fail_play', prop: String(status) };
      // The first bytes of a file are asked for once per listen; later range requests are the same listen going on.
      if (status < 400 && (!range || /^bytes=0-/.test(range))) return { name: 'play' };
      return null;
    }
    // For signing in, "not signed in" (401) is the failure itself; being slowed down (429) is not a new one.
    if (method === 'POST' && status >= 400 && status !== 429) {
      if (/^\/api\/auth\/login(-verify)?$/.test(p)) return { name: 'fail_signin', prop: String(status) };
      if (/^\/api\/auth\/confirm-code$/.test(p)) return { name: 'fail_confirm', prop: String(status) };
    }
    if (method === 'GET' || !bad) return null;
    if (/^\/api\/demos(\/[^/]+\/(files|art))?$/.test(p) || p === '/api/photos') return { name: 'fail_upload', prop: shape(p) + ' ' + status };
    if (/^\/api\/(sessions|session-requests)(\/|$)/.test(p)) return { name: 'fail_session', prop: shape(p) + ' ' + status };
    if (/^\/api\/(profile|page|account|availability|releases|works|status)(\/|$)/.test(p)) return { name: 'fail_save', prop: shape(p) + ' ' + status };
    return null;
  }
  if (method !== 'GET' || status !== 200) return null;
  if (!signedIn) {
    if (p === '/') return { name: 'visit_landing' };
    if (/^\/invite\/[\w-]+$/.test(p)) return { name: 'invite_open' }; // the code itself opens the door, so it is never copied here
    if (p === '/sign-up') return { name: 'signup_view' };
    return null;
  }
  for (const [re, name] of AREAS) if (re.test(p)) return { name };
  // A profile: one path segment that is a member's handle (the same test the app's own navigation uses).
  if (p.split('/').length === 2 && !PLACES.has(p.slice(1)) && softPlace(p) && !/^\/(musicians|clans|home|music|collective|directory)$/.test(p)) return { name: 'area_profile' };
  return null;
}

/**
 * Called by the Worker for every finished request (src/worker.ts), prerendered pages included, inside waitUntil:
 * nothing a member does waits on it. Works out what the request says, who made it, and keeps it if it says anything.
 */
export async function observe(env: Env, request: Request, status: number, contentType: string | null): Promise<void> {
  try {
    if (!env?.DB) return;
    const url = new URL(request.url), range = request.headers.get('range');
    const asMember = classify(request.method, url.pathname, status, true, range), asVisitor = classify(request.method, url.pathname, status, false, range);
    if (!asMember && !asVisitor) return;
    const counts = (s: { name: InsightName } | null) => !!s && (s.name.startsWith('fail_') || s.name === 'play' || (contentType ?? '').includes('text/html'));
    if (!counts(asMember) && !counts(asVisitor)) return;
    if (!(await hasTable(env.DB, 'insight_events'))) return;
    const userId = /(?:^|;\s*)opus_session=/.test(request.headers.get('cookie') ?? '') ? await userIdFromRequest(env.DB, request).catch(() => null) : null;
    const said = userId ? asMember : asVisitor;
    if (said && counts(said)) await note(env, said.name, { userId, request, prop: said.prop });
  } catch (e) { console.error('insight observe', e); }
}
