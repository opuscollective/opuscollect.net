/**
 * Opus Insights: every number on /account/access, read from Opus's own tables (Bogo 2026-12-19).
 * Definitions for people: docs/opus-insights.md. Arithmetic and rules: src/lib/insights-core.ts.
 *
 * What this file may read: counts, times and ids. Never a message's text, a file, a private Sound or an
 * invite-only Session's details. An invitation's note and a public profile's name are the only words it returns.
 * Each query stands alone and a missing table makes its number "not available" (null), never 0.
 * Days are Opus's home days (America/Chicago), exact across daylight time.
 */
import { DAY, HOME_ZONE, zoneOffsetMs } from '@/lib/insights';
import {
  HOUR, attention, bucketOf, bucketSql, bucketStart, cohortTable, compare, delta, deviceOf, errorFamily, funnel, lastKnown, layOut, localSql, localToUtc,
  milestone, rate, sumKnown, windowFor, zoneSegments,
  type Cohort, type Compare, type Delta, type Facts, type Milestone, type Mode, type Note, type Point, type RangeKey, type Stage, type Unit, type Win, type ZoneSeg,
} from '@/lib/insights-core';
import { PLACE_BY_ID } from '@/data/places';
import { SPECIALTIES, toSpecialty } from '@/data/specialties';
import { now as clock } from './util';

/* ---------- What can be charted ---------- */

export const METRICS = [
  { key: 'creatives', label: 'Total creatives', mode: 'total', noun: 'creatives', what: 'Everyone with an account, added up over time.' },
  { key: 'signups', label: 'New sign-ups', mode: 'period', noun: 'new creatives', what: 'Accounts created in each period.' },
  { key: 'active', label: 'Active creatives', mode: 'period', noun: 'active creatives', distinct: true, what: 'Creatives who made, shared, connected or collaborated in each period. Each person once.' },
  { key: 'returning', label: 'Returning creatives', mode: 'period', noun: 'returning creatives', distinct: true, what: 'Creatives who opened Opus in a period after the one they joined in. Each person once.' },
  { key: 'works', label: 'Published works', mode: 'total', noun: 'works', what: 'Finished works on profiles, added up over time.' },
  { key: 'uploads', label: 'Library uploads', mode: 'period', noun: 'sounds', what: 'Sounds added to the library in each period.' },
  { key: 'connections', label: 'Connections', mode: 'period', noun: 'connections', what: 'Connection requests accepted in each period.' },
  { key: 'sessions', label: 'Sessions', mode: 'period', noun: 'sessions', what: 'Sessions opened in each period.' },
  { key: 'messages', label: 'Messages', mode: 'period', noun: 'messages', what: 'Direct messages sent in each period. Counted, never read.' },
] as const satisfies readonly { key: string; label: string; mode: Mode; noun: string; what: string; distinct?: boolean }[];
export type MetricKey = (typeof METRICS)[number]['key'];
export const isMetric = (v: unknown): v is MetricKey => METRICS.some((m) => m.key === v);

/** Where each metric's rows come from: a sub-select of (u = whose, at = when), and the tables it needs. */
const SRC: Record<string, { sql: string; needs: string[] }> = {
  creatives: { sql: 'SELECT id AS u, created_at AS at FROM users', needs: ['users'] },
  signups: { sql: 'SELECT id AS u, created_at AS at FROM users', needs: ['users'] },
  works: { sql: "SELECT owner_user_id AS u, COALESCE(published_at, created_at) AS at FROM releases WHERE status = 'published'", needs: ['releases'] },
  uploads: { sql: "SELECT owner_user_id AS u, created_at AS at FROM demos WHERE status = 'active'", needs: ['demos'] },
  connections: { sql: "SELECT requester_id AS u, COALESCE(responded_at, created_at) AS at FROM connections WHERE status = 'accepted'", needs: ['connections'] },
  sessions: { sql: "SELECT host_user_id AS u, created_at AS at FROM open_sessions WHERE status <> 'canceled'", needs: ['open_sessions'] },
  messages: { sql: 'SELECT sender_id AS u, created_at AS at FROM dm_messages', needs: ['dm_messages'] },
  opened: { sql: "SELECT user_id AS u, at FROM product_events WHERE name = 'came_back'", needs: ['product_events'] },
};

/**
 * The qualifying actions behind "active creative" (the proposed north star, Weekly Active Creatives): making,
 * sharing, connecting and collaborating. Opening the app, reading and browsing do not count.
 * Each is a (u, at) sub-select; a table that is not in this database is left out.
 */
export const ACTIONS: { key: string; label: string; did: string; sql: string; needs: string[] }[] = [
  { key: 'work', label: 'Published a work', did: 'published a work', sql: "SELECT owner_user_id AS u, COALESCE(published_at, created_at) AS at FROM releases WHERE status = 'published'", needs: ['releases'] },
  { key: 'sound', label: 'Added a sound', did: 'added a sound', sql: "SELECT owner_user_id AS u, created_at AS at FROM demos WHERE status = 'active'", needs: ['demos'] },
  { key: 'contribution', label: 'Sent a contribution', did: 'sent a contribution', sql: "SELECT user_id AS u, created_at AS at FROM demo_files WHERE role = 'contribution' AND status = 'active'", needs: ['demo_files'] },
  { key: 'connection', label: 'Made a connection', did: 'made a connection', sql: "SELECT requester_id AS u, COALESCE(responded_at, created_at) AS at FROM connections WHERE status = 'accepted' UNION ALL SELECT addressee_id, COALESCE(responded_at, created_at) FROM connections WHERE status = 'accepted'", needs: ['connections'] },
  { key: 'hosted', label: 'Opened a session', did: 'opened a session', sql: "SELECT host_user_id AS u, created_at AS at FROM open_sessions WHERE status <> 'canceled'", needs: ['open_sessions'] },
  { key: 'joined', label: 'Joined a session', did: 'joined a session', sql: "SELECT user_id AS u, updated_at AS at FROM open_session_joins WHERE status = 'accepted'", needs: ['open_session_joins'] },
  { key: 'request', label: 'Requested or accepted a session', did: 'requested or accepted a session', sql: "SELECT from_user_id AS u, created_at AS at FROM session_requests UNION ALL SELECT to_user_id, updated_at FROM session_requests WHERE status = 'accepted'", needs: ['session_requests'] },
  { key: 'conversation', label: 'Had a two-way conversation', did: 'had a two-way conversation', sql: 'SELECT m.sender_id AS u, m.created_at AS at FROM dm_messages m WHERE EXISTS (SELECT 1 FROM dm_messages o WHERE o.conversation_id = m.conversation_id AND o.sender_id <> m.sender_id)', needs: ['dm_messages'] },
];

/* ---------- Context ---------- */

export interface Opts { range?: RangeKey; from?: unknown; to?: unknown; team?: boolean; now?: number }
interface Ctx { fails: { n: number }; db: D1Database; t: number; team: boolean; has: Set<string>; segs: ZoneSeg[]; first: number; win: Win; off: number; today: number }

const TABLES = ['users', 'profiles', 'releases', 'demos', 'demo_files', 'demo_requests', 'demo_saves', 'connections', 'conversations', 'dm_messages', 'open_sessions', 'open_session_joins',
  'session_requests', 'product_events', 'access_invites', 'access_uses', 'account_consents', 'member_feedback', 'reports', 'sessions', 'insight_events', 'clan_details'];

async function context(db: D1Database, o: Opts): Promise<Ctx> {
  const t = o.now ?? clock();
  const names = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>().then((r) => r.results.map((x) => x.name)).catch(() => [] as string[]);
  const has = new Set(names.filter((n) => TABLES.includes(n)));
  const firstRow = has.has('users') ? await db.prepare('SELECT MIN(created_at) AS t FROM users').first<{ t: number | null }>().catch(() => null) : null;
  const first = Math.min(firstRow?.t ?? t, t);
  const win = windowFor(o.range ?? '28d', t, first, { from: o.from, to: o.to });
  const segs = zoneSegments(Math.min(first, win.prevFrom ?? win.from) - DAY, t + DAY);
  const off = zoneOffsetMs(HOME_ZONE, t);
  return { fails: { n: 0 }, db, t, team: o.team !== false, has, segs, first, win, off, today: Math.floor((t + off) / DAY) };
}
const ok = (c: Ctx, needs: readonly string[]) => needs.every((n) => c.has.has(n));
/** Leave the team out: accounts with the admin role. `col` is a column holding a user id. */
const team = (c: Ctx, col: string) => (c.team ? '' : ' AND ' + col + " NOT IN (SELECT id FROM users WHERE role = 'admin')");
/** A count that takes long is named in the Worker log, so the slow ones are known before they matter. */
const timed = async <T>(q: string, run: () => Promise<T>): Promise<T> => {
  const t0 = Date.now();
  try { return await run(); } finally { const ms = Date.now() - t0; if (ms > 1500) console.warn('insights slow', ms + 'ms', q.slice(0, 200)); }
};
const one = async <T>(c: Ctx, q: string, ...b: unknown[]): Promise<T | null> => timed(q, () => c.db.prepare(q).bind(...b).first<T>()).catch((e) => { c.fails.n++; console.error('insights', e, q.slice(0, 120)); return null; });
const all = async <T>(c: Ctx, q: string, ...b: unknown[]): Promise<T[]> => timed(q, () => c.db.prepare(q).bind(...b).all<T>().then((r) => r.results)).catch((e) => { c.fails.n++; console.error('insights', e, q.slice(0, 120)); return [] as T[]; });
const num = async (c: Ctx, q: string, ...b: unknown[]) => Number((await one<{ n: number }>(c, q, ...b))?.n ?? 0);
/** A count that is null (not available) when the tables it needs are not here. */
const cnt = (c: Ctx, needs: string[], q: string, ...b: unknown[]): Promise<number | null> => (ok(c, needs) ? num(c, q, ...b) : Promise.resolve(null));

/** D1 allows five SELECTs in one compound statement, so a longer union is nested in groups. */
export function unionAll(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  const wrapped = parts.map((p) => 'SELECT u, at FROM (' + p + ')');
  if (wrapped.length <= 4) return wrapped.join(' UNION ALL ');
  const groups: string[] = [];
  for (let i = 0; i < wrapped.length; i += 4) groups.push(wrapped.slice(i, i + 4).join(' UNION ALL '));
  return unionAll(groups);
}
const activeSql = (c: Ctx, keys?: string[]) => {
  const parts = ACTIONS.filter((a) => ok(c, a.needs) && (!keys || keys.includes(a.key))).map((a) => a.sql);
  return parts.length ? unionAll(parts) : null;
};
/** When "opened Opus" began to be recorded in this database, or null if it never has. */
const openedSince = async (c: Ctx) => (ok(c, ['product_events']) ? (await one<{ t: number | null }>(c, "SELECT MIN(at) AS t FROM product_events WHERE name = 'came_back'"))?.t ?? null : null);

/* ---------- One series ---------- */

export interface Chart {
  metric: MetricKey; label: string; what: string; noun: string; mode: Mode; distinct: boolean; unit: Unit; range: RangeKey; words: string;
  points: Point[];
  /** The headline: for a total the latest value, for a period the sum (or, for people, each person once across the whole window). */
  value: number | null; before: number | null; delta: Delta | null; deltaWords: string;
  /** When measuring began, if that is inside the window (the earlier part is drawn as not measured). */
  since: number | null; available: boolean; why: string;
}

async function series(c: Ctx, key: MetricKey): Promise<Chart> {
  const m = METRICS.find((x) => x.key === key)!;
  const w = c.win;
  const distinct = 'distinct' in m && m.distinct === true;
  const base: Chart = { metric: key, label: m.label, what: m.what, noun: m.noun, mode: m.mode, distinct, unit: w.unit, range: w.range, words: w.words, points: [], value: null, before: null, delta: null, deltaWords: '', since: null, available: false, why: '' };
  const blank = (why: string): Chart => ({ ...base, why, points: w.buckets.map((b) => ({ label: b.label, full: b.full, v: null, p: null })) });

  let src: string | null, since = 0;
  if (key === 'active') src = activeSql(c);
  else if (key === 'returning') {
    if (!ok(c, ['product_events', 'users'])) return blank('Visits are not recorded in this database yet.');
    const lb = (col: string) => bucketSql(localSql(col, c.segs), w.unit);
    src = "SELECT e.user_id AS u, e.at AS at FROM product_events e JOIN users x ON x.id = e.user_id WHERE e.name = 'came_back' AND " + lb('e.at') + ' > ' + lb('x.created_at');
    const s0 = await openedSince(c);
    if (s0 === null) return blank('Nobody has been recorded opening Opus yet.');
    since = s0;
  } else src = ok(c, SRC[key]!.needs) ? SRC[key]!.sql : null;
  if (!src) return blank('This is not in this database yet.');

  const b = bucketSql(localSql('at', c.segs), w.unit);
  const agg = distinct ? 'COUNT(DISTINCT u)' : 'COUNT(*)';
  const from = w.prevFrom ?? w.from;
  const q = 'SELECT ' + b + ' AS b, ' + agg + ' AS n FROM (' + src + ') WHERE at >= ?1 AND at < ?2' + team(c, 'u') + ' GROUP BY b';
  const rows = await all<{ b: number; n: number }>(c, q, from, w.to);
  const before0 = m.mode === 'total' ? await num(c, 'SELECT COUNT(*) AS n FROM (' + src + ') WHERE at < ?1' + team(c, 'u'), from) : 0;
  const prevVals = w.prev ? layOut(w.prev, rows, m.mode, before0, since, c.t) : null;
  const baseNow = m.mode === 'total' ? before0 + rows.filter((r) => w.prev?.some((p) => p.b === r.b)).reduce((a, r) => a + r.n, 0) : 0;
  const vals = layOut(w.buckets, rows, m.mode, baseNow, since, c.t);
  const lastB = w.buckets[w.buckets.length - 1]!;
  const points: Point[] = w.buckets.map((k, i) => ({ label: k.label, full: k.full, v: vals[i]!, p: m.mode === 'period' && prevVals ? prevVals[i]! : null, partial: k === lastB && k.to > c.t ? true : undefined }));

  let value: number | null, before: number | null, deltaWords: string;
  if (m.mode === 'total') {
    // A total's movement is what was added in the window, against what was added in the window before.
    value = lastKnown(vals);
    const added = value === null ? null : value - baseNow;
    const addedBefore = w.prev ? baseNow - before0 : null;
    before = baseNow;
    const d = delta(value, baseNow);
    deltaWords = added === null ? '' : (added > 0 ? '+' : '') + added.toLocaleString('en-US') + ' in ' + w.words + (addedBefore !== null ? ', ' + addedBefore.toLocaleString('en-US') + ' in the period before' : '');
    return { ...base, available: true, points, value, before, delta: w.range === 'all' ? null : d, deltaWords, since: null };
  }
  if (distinct) {
    // People are counted once across the whole window: adding the buckets up would count a regular many times.
    const whole = (a: number, z: number) => num(c, 'SELECT COUNT(DISTINCT u) AS n FROM (' + src + ') WHERE at >= ?1 AND at < ?2' + team(c, 'u'), a, z);
    const measured = since <= w.from;
    value = since < w.to ? await whole(w.from, w.to) : null;
    before = w.prevFrom !== null && since <= w.prevFrom ? await whole(w.prevFrom, w.from) : null;
    deltaWords = !measured && since < w.to ? 'Measured since ' + dayWords(since) : before !== null ? 'against ' + before.toLocaleString('en-US') + ' in the period before' : '';
  } else {
    value = sumKnown(vals);
    before = prevVals ? sumKnown(prevVals) : null;
    deltaWords = before !== null ? 'against ' + before.toLocaleString('en-US') + ' in the period before' : '';
  }
  return { ...base, available: true, points, value, before, delta: delta(value, before), deltaWords, since: since > w.from && since < w.to ? since : null };
}
const dayWords = (at: number) => new Date(at + zoneOffsetMs(HOME_ZONE, at)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });

export async function chartData(db: D1Database, key: MetricKey, o: Opts): Promise<Chart & { updatedAt: number; failed: number }> {
  const c = await context(db, o);
  const made = await series(c, key);
  return { ...made, updatedAt: c.t, failed: c.fails.n };
}

/* ---------- Overview ---------- */

export interface Head { key: string; label: string; value: number | null; delta: Delta | null; sub: string; metric?: MetricKey; why?: string }
export interface Overview {
  view: 'overview'; updatedAt: number; failed: number; range: RangeKey; words: string; team: boolean;
  heads: Head[]; more: Head[]; chart: Chart; notes: Note[]; milestones: Milestone[]; quiet: boolean;
}

/** Total, added in the window, added in the window before: one read. */
async function tri(c: Ctx, src: { sql: string; needs: string[] }): Promise<{ total: number; cur: number; prev: number | null } | null> {
  if (!ok(c, src.needs)) return null;
  const w = c.win;
  const r = await one<{ total: number; cur: number; prev: number }>(c, 'SELECT COUNT(*) AS total, COALESCE(SUM(at >= ?1 AND at < ?2), 0) AS cur, COALESCE(SUM(at >= ?3 AND at < ?1), 0) AS prev FROM (' + src.sql + ') WHERE 1 = 1' + team(c, 'u'), w.from, w.to, w.prevFrom ?? w.from);
  return r ? { total: Number(r.total), cur: Number(r.cur), prev: w.prevFrom === null ? null : Number(r.prev) } : null;
}
const COLLAB = { sql: "SELECT user_id AS u, updated_at AS at FROM open_session_joins WHERE status = 'accepted' UNION ALL SELECT to_user_id, updated_at FROM session_requests WHERE status = 'accepted' UNION ALL SELECT user_id, created_at FROM demo_files WHERE role = 'contribution' AND status = 'active'", needs: ['open_session_joins', 'session_requests', 'demo_files'] };

async function wac(c: Ctx): Promise<{ now: number | null; before: number | null }> {
  const src = activeSql(c);
  if (!src) return { now: null, before: null };
  const q = 'SELECT COUNT(DISTINCT u) AS n FROM (' + src + ') WHERE at >= ?1 AND at < ?2' + team(c, 'u');
  const [a, b] = await Promise.all([num(c, q, c.t - 7 * DAY, c.t + 1), num(c, q, c.t - 14 * DAY, c.t - 7 * DAY)]);
  return { now: a, before: b };
}

export async function overview(db: D1Database, metric: MetricKey, o: Opts): Promise<Overview> {
  const c = await context(db, o);
  const w = c.win;
  const [people, works, sounds, sess, conn, msgs, collab, week, chart, facts, activeToday, openedWeek] = await Promise.all([
    tri(c, SRC.creatives!), tri(c, SRC.works!), tri(c, SRC.uploads!), tri(c, SRC.sessions!), tri(c, SRC.connections!), tri(c, SRC.messages!), tri(c, COLLAB),
    wac(c), series(c, metric), gatherFacts(c),
    cnt(c, ['sessions'], 'SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE last_seen_at >= ?1' + team(c, 'user_id'), localToUtc(c.today * DAY)),
    cnt(c, ['product_events'], "SELECT COUNT(DISTINCT user_id) AS n FROM product_events WHERE name = 'came_back' AND at >= ?1" + team(c, 'user_id'), c.t - 7 * DAY),
  ]);
  const live = await cnt(c, ['profiles'], "SELECT COUNT(DISTINCT owner_user_id) AS n FROM profiles WHERE kind = 'musician' AND status = 'published'" + team(c, 'owner_user_id'));
  const base = people ? people.total - people.cur : null;
  const added = (x: { cur: number } | null) => (x ? (x.cur > 0 ? '+' : '') + x.cur.toLocaleString('en-US') + ' in ' + w.words : '');
  const heads: Head[] = [
    { key: 'creatives', label: 'Total creatives', value: people?.total ?? null, delta: people && w.range !== 'all' ? delta(people.total, base) : null, sub: live === null ? '' : live.toLocaleString('en-US') + ' with a live profile', metric: 'creatives' },
    { key: 'wac', label: 'Weekly active creatives', value: week.now, delta: delta(week.now, week.before), sub: 'Made, shared, connected or collaborated in 7 days', metric: 'active' },
    { key: 'today', label: 'Active today', value: activeToday, delta: null, sub: openedWeek === null ? 'Opened Opus today' : openedWeek.toLocaleString('en-US') + ' opened Opus in 7 days', metric: 'returning' },
    { key: 'new', label: 'New creatives', value: people?.cur ?? null, delta: people ? delta(people.cur, people.prev) : null, sub: people && people.prev !== null ? people.prev.toLocaleString('en-US') + ' in the period before' : 'In ' + w.words, metric: 'signups' },
  ];
  const tot = (key: string, label: string, x: { total: number; cur: number; prev: number | null } | null, metric?: MetricKey): Head => ({ key, label, value: x?.total ?? null, delta: x ? delta(x.cur, x.prev) : null, sub: added(x), metric, why: x ? undefined : 'Not in this database yet' });
  const more: Head[] = [tot('works', 'Works', works, 'works'), tot('sounds', 'Sounds', sounds, 'uploads'), tot('sessions', 'Sessions', sess, 'sessions'), tot('collab', 'Collaborations', collab), tot('connections', 'Connections', conn, 'connections'), tot('messages', 'Messages', msgs, 'messages')];
  const milestones = [
    milestone('creatives', 'creatives', people?.total ?? 0),
    milestone('wac', 'weekly active creatives', week.now ?? 0),
    milestone('works', 'published works', works?.total ?? 0),
    milestone('collab', 'collaborations', collab?.total ?? 0),
  ];
  return { get failed() { return c.fails.n; }, view: 'overview', updatedAt: c.t, range: w.range, words: w.words, team: c.team, heads, more, chart, notes: attention(facts), milestones, quiet: (people?.total ?? 0) === 0 };
}

/* ---------- Facts behind "Needs attention" ---------- */

const CAME_BACK = "EXISTS (SELECT 1 FROM product_events e WHERE e.user_id = u.id AND e.name = 'came_back' AND e.at >= u.created_at + ";

async function compares(c: Ctx): Promise<Compare[]> {
  if (!ok(c, ['product_events', 'users'])) return [];
  // Only creatives who joined a week or more ago can have come back a day later in any fair comparison.
  const pool = 'FROM users u WHERE u.created_at < ' + Math.trunc(c.t - 7 * DAY) + team(c, 'u.id');
  const back = CAME_BACK + DAY + ')';
  const groups: [string, string, string[]][] = [['sound', 'added a sound', ['sound']], ['work', 'published a work', ['work']], ['connection', 'made a connection', ['connection']], ['session', 'took part in a session', ['hosted', 'joined', 'request']]];
  const out: Compare[] = [];
  for (const [key, label, keys] of groups) {
    const src = activeSql(c, keys);
    if (!src) continue;
    const did = 'u.id IN (SELECT u FROM (' + src + '))';
    const r = await one<{ a: number; ab: number; b: number; bb: number }>(c, 'SELECT COALESCE(SUM(' + did + '), 0) AS a, COALESCE(SUM(' + did + ' AND ' + back + '), 0) AS ab, COALESCE(SUM(NOT ' + did + '), 0) AS b, COALESCE(SUM(NOT ' + did + ' AND ' + back + '), 0) AS bb ' + pool);
    if (r) out.push(compare(key, label, { n: Number(r.a), back: Number(r.ab) }, { n: Number(r.b), back: Number(r.bb) }));
  }
  return out;
}

async function gatherFacts(c: Ctx): Promise<Facts> {
  const t = c.t, wk = t - 7 * DAY, wk2 = t - 14 * DAY;
  const pair = async (key: string, label: string, src: { sql: string; needs: string[] }, href: string) => {
    if (!ok(c, src.needs)) return null;
    const r = await one<{ a: number; b: number }>(c, 'SELECT COALESCE(SUM(at >= ?1), 0) AS a, COALESCE(SUM(at >= ?2 AND at < ?1), 0) AS b FROM (' + src.sql + ') WHERE at >= ?2' + team(c, 'u'), wk, wk2);
    return r ? { key, label, now: Number(r.a), before: Number(r.b), href } : null;
  };
  const [openReports, errs, unconfirmedOld, confirmedNoProfile, draftsOld, pendingConnOld, dormant, eligible, openProblems, cmp, ...wow] = await Promise.all([
    cnt(c, ['reports'], 'SELECT COUNT(*) AS n FROM reports WHERE resolved_at IS NULL'),
    ok(c, ['member_feedback']) ? one<{ p: number; k: number }>(c, "SELECT COUNT(DISTINCT user_id) AS p, COUNT(DISTINCT body) AS k FROM member_feedback WHERE kind = 'error' AND created_at >= ?1", wk) : Promise.resolve(null),
    cnt(c, ['users'], 'SELECT COUNT(*) AS n FROM users u WHERE email_verified_at IS NULL AND created_at < ?1' + team(c, 'u.id'), t - DAY),
    cnt(c, ['users', 'profiles'], "SELECT COUNT(*) AS n FROM users u WHERE u.email_verified_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM profiles p WHERE p.owner_user_id = u.id AND p.kind = 'musician' AND p.status = 'published')" + team(c, 'u.id')),
    cnt(c, ['profiles'], "SELECT COUNT(*) AS n FROM profiles p WHERE p.kind = 'musician' AND p.status = 'draft' AND p.created_at < ?1" + team(c, 'p.owner_user_id'), t - DAY),
    cnt(c, ['connections'], "SELECT COUNT(*) AS n FROM connections WHERE status = 'pending' AND created_at < ?1", t - 3 * DAY),
    cnt(c, ['users', 'product_events'], "SELECT COUNT(*) AS n FROM users u WHERE u.created_at < ?1 AND NOT EXISTS (SELECT 1 FROM product_events e WHERE e.user_id = u.id AND e.name = 'came_back' AND e.at >= ?1)" + team(c, 'u.id'), wk2),
    cnt(c, ['users'], 'SELECT COUNT(*) AS n FROM users u WHERE u.created_at < ?1' + team(c, 'u.id'), wk2),
    cnt(c, ['member_feedback'], "SELECT COUNT(*) AS n FROM member_feedback WHERE resolved_at IS NULL AND kind = 'problem'"),
    compares(c),
    pair('signups', 'New sign-ups', SRC.signups!, '?v=growth'),
    pair('sounds', 'Library uploads', SRC.uploads!, '?v=engagement'),
    pair('sessions', 'Sessions opened', SRC.sessions!, '?v=engagement'),
    pair('connections', 'New connections', SRC.connections!, '?v=engagement'),
    pair('messages', 'Messages', SRC.messages!, '?v=engagement'),
  ]);
  const since = await openedSince(c);
  return {
    openReports: openReports ?? 0, errorPeople7: Number(errs?.p ?? 0), errorKinds7: Number(errs?.k ?? 0),
    unconfirmedOld: unconfirmedOld ?? 0, confirmedNoProfile: confirmedNoProfile ?? 0, draftsOld: draftsOld ?? 0, pendingConnOld: pendingConnOld ?? 0,
    // "Has not opened Opus in 14 days" can only be said once visits have been recorded for 14 days.
    dormant14: since !== null && since <= wk2 ? dormant ?? 0 : 0, eligibleDormant: eligible ?? 0,
    wow: wow.filter((x): x is NonNullable<typeof x> => !!x), compares: cmp, openProblems: openProblems ?? 0,
  };
}

/* ---------- Growth ---------- */

export interface SourceRow { label: string; by: string; joined: number; confirmed: number; published: number; activated: number; returned: number | null }
export interface Adopt { key: string; label: string; n: number | null; pct: number | null; times?: number | null; before?: number | null }
export interface Measured { key: string; label: string; n: number | null; people: number | null }
export interface Growth {
  view: 'growth'; updatedAt: number; failed: number; range: RangeKey; words: string; team: boolean;
  cohort: number; stages: Stage[]; adoption: Adopt[]; links: SourceRow[]; methods: SourceRow[]; origin: SourceRow[];
  collecting: boolean; collectingSince: number | null; top: Measured[]; chart: Chart;
}

/** Whether the new event table is here and has begun to fill, and since when. Before that its metrics read "not collected yet". */
async function collecting(c: Ctx): Promise<{ on: boolean; since: number | null }> {
  if (!c.has.has('insight_events')) return { on: false, since: null };
  const r = await one<{ t: number | null }>(c, 'SELECT MIN(at) AS t FROM insight_events');
  // A table with nothing in it yet has measured nothing: its numbers stay "not collected", never 0.
  const since = r?.t ?? null;
  return { on: since !== null, since };
}
async function measured(c: Ctx, on: boolean, names: [string, string][], from: number, to: number): Promise<Measured[]> {
  if (!on) return names.map(([key, label]) => ({ key, label, n: null, people: null }));
  const rows = await all<{ name: string; n: number; p: number }>(c, 'SELECT name, COUNT(*) AS n, COUNT(DISTINCT COALESCE(user_id, anon)) AS p FROM insight_events WHERE at >= ?1 AND at < ?2 GROUP BY name', from, to);
  const by = new Map(rows.map((r) => [r.name, r]));
  return names.map(([key, label]) => ({ key, label, n: Number(by.get(key)?.n ?? 0), people: Number(by.get(key)?.p ?? 0) }));
}

export async function growth(db: D1Database, o: Opts): Promise<Growth> {
  const c = await context(db, o);
  const w = c.win;
  // Everyone who created an account in the window: the one group every stage below is a share of.
  const C = '(SELECT id, created_at, email_verified_at FROM users u WHERE created_at >= ' + Math.trunc(w.from) + ' AND created_at < ' + Math.trunc(w.to) + team(c, 'u.id') + ')';
  const act = activeSql(c);
  const median = async (expr: string, where: string) => {
    const n = await num(c, 'SELECT COUNT(*) AS n FROM ' + C + ' c WHERE ' + where);
    if (!n) return { n, typical: null as number | null };
    // The middle value of the times that are known; a person whose time was never recorded is left out, not counted as 0.
    const known = 'SELECT d FROM (SELECT ' + expr + ' AS d FROM ' + C + ' c WHERE ' + where + ') WHERE d IS NOT NULL';
    const m = await num(c, 'SELECT COUNT(*) AS n FROM (' + known + ')');
    if (!m) return { n, typical: null as number | null };
    const r = await one<{ d: number }>(c, known + ' ORDER BY d LIMIT 1 OFFSET ' + Math.floor((m - 1) / 2));
    return { n, typical: r && r.d !== null && Number.isFinite(Number(r.d)) ? Math.max(0, Number(r.d)) : null };
  };
  const col = await collecting(c);
  const hasP = ok(c, ['profiles']), hasE = ok(c, ['product_events']);
  const firstAct = act ? '(SELECT MIN(at) FROM (' + act + ') a WHERE a.u = c.id AND a.at >= c.created_at)' : null;
  const [cohort, confirmed, started, published, activated, top] = await Promise.all([
    num(c, 'SELECT COUNT(*) AS n FROM ' + C + ' c'),
    median('c.email_verified_at - c.created_at', 'c.email_verified_at IS NOT NULL'),
    hasP ? median("(SELECT MIN(p.created_at) FROM profiles p WHERE p.owner_user_id = c.id AND p.kind = 'musician') - c.created_at", "EXISTS (SELECT 1 FROM profiles p WHERE p.owner_user_id = c.id AND p.kind = 'musician')") : null,
    hasP ? median(hasE ? "(SELECT MIN(e.at) FROM product_events e WHERE e.user_id = c.id AND e.name = 'profile_published') - c.created_at" : 'NULL', "EXISTS (SELECT 1 FROM profiles p WHERE p.owner_user_id = c.id AND p.kind = 'musician' AND p.status = 'published')") : null,
    firstAct ? median(firstAct + ' - c.created_at', firstAct + ' IS NOT NULL') : null,
    measured(c, col.on, [['visit_landing', 'Entrance visits'], ['invite_open', 'Invitation opens'], ['signup_view', 'Sign-up starts']], w.from, w.to),
  ]);
  const later = 'Starts counting once event collection is switched on';
  const stages = funnel([
    { key: 'invite', label: 'Opened an invitation', n: top[1]!.people, note: col.on ? 'People, counted once a day each' : later },
    { key: 'start', label: 'Started sign-up', n: top[2]!.people, note: col.on ? 'People, counted once a day each' : later },
    { key: 'created', label: 'Created an account', n: cohort },
    { key: 'confirmed', label: 'Confirmed their email', n: confirmed.n, typical: confirmed.typical },
    { key: 'started', label: 'Started a profile', n: started?.n ?? null, typical: started?.typical ?? null },
    { key: 'published', label: 'Published a profile', n: published?.n ?? null, typical: published?.typical ?? null },
    { key: 'acted', label: 'First meaningful action', n: activated?.n ?? null, typical: activated?.typical ?? null },
  ]);
  // The funnel's two measured-later stages are about visitors, not this group: no rate is drawn across that seam.
  const seam = stages.find((s) => s.key === 'created')!;
  seam.ofPrev = null; seam.lost = null; seam.lostPct = null;

  const adopt = async (a: (typeof ACTIONS)[number]): Promise<Adopt> => {
    if (!ok(c, a.needs)) return { key: a.key, label: a.label, n: null, pct: null };
    const n = await num(c, 'SELECT COUNT(*) AS n FROM ' + C + ' c WHERE c.id IN (SELECT u FROM (' + a.sql + '))');
    return { key: a.key, label: a.label, n, pct: rate(n, cohort) };
  };
  const adoption = await Promise.all(ACTIONS.map(adopt));
  if (ok(c, ['access_invites'])) { const n = await num(c, 'SELECT COUNT(*) AS n FROM ' + C + ' c WHERE c.id IN (SELECT created_by FROM access_invites)'); adoption.push({ key: 'invited', label: 'Invited someone', n, pct: rate(n, cohort) }); }

  const pub = hasP ? "EXISTS (SELECT 1 FROM profiles p WHERE p.owner_user_id = c.id AND p.kind = 'musician' AND p.status = 'published')" : '0';
  const acted = act ? 'c.id IN (SELECT u FROM (' + act + '))' : '0';
  const back = hasE ? "EXISTS (SELECT 1 FROM product_events e WHERE e.user_id = c.id AND e.name = 'came_back' AND e.at >= c.created_at + " + DAY + ')' : 'NULL';
  const sums = 'COUNT(*) AS joined, COALESCE(SUM(c.email_verified_at IS NOT NULL), 0) AS confirmed, COALESCE(SUM(' + pub + '), 0) AS published, COALESCE(SUM(' + acted + '), 0) AS activated, SUM(' + back + ') AS returned';
  type Raw = { k: string | null; note?: string | null; maker?: string | null; makerRole?: string | null; joined: number; confirmed: number; published: number; activated: number; returned: number | null };
  const row = (label: string, by: string, r: Raw): SourceRow => ({ label, by, joined: Number(r.joined), confirmed: Number(r.confirmed), published: Number(r.published), activated: Number(r.activated), returned: r.returned === null ? null : Number(r.returned) });
  let links: SourceRow[] = [], origin: SourceRow[] = [], methods: SourceRow[] = [];
  if (ok(c, ['access_uses', 'access_invites'])) {
    const raw = await all<Raw>(c, 'SELECT a.code AS k, i.note AS note, (SELECT role FROM users m WHERE m.id = i.created_by) AS makerRole, ' + (hasP ? "(SELECT display_name FROM profiles p WHERE p.owner_user_id = i.created_by AND p.kind = 'musician')" : 'NULL') + ' AS maker, ' + sums + ' FROM ' + C + ' c LEFT JOIN access_uses a ON a.user_id = c.id LEFT JOIN access_invites i ON i.code = a.code GROUP BY a.code ORDER BY joined DESC LIMIT 50');
    links = raw.map((r) => row(r.k === null ? 'No invitation recorded' : r.note || 'Invitation', r.k === null ? 'Team door or before invitations' : r.makerRole === 'admin' ? 'Team link' : 'Invited by ' + (r.maker ?? 'a member'), r));
    const fold = (label: string, by: string, pick: (r: Raw) => boolean) => {
      const xs = raw.filter(pick);
      const acc = xs.reduce((a, r) => ({ k: '', joined: a.joined + Number(r.joined), confirmed: a.confirmed + Number(r.confirmed), published: a.published + Number(r.published), activated: a.activated + Number(r.activated), returned: r.returned === null || a.returned === null ? null : a.returned + Number(r.returned) }), { k: '', joined: 0, confirmed: 0, published: 0, activated: 0, returned: 0 as number | null });
      return xs.length ? [row(label, by, acc)] : [];
    };
    origin = [...fold('Invited by the team', 'Links made by admins', (r) => r.k !== null && r.makerRole === 'admin'), ...fold('Referred by a member', 'A member’s own invitations', (r) => r.k !== null && r.makerRole !== 'admin'), ...fold('No invitation recorded', 'Team door or before invitations', (r) => r.k === null)];
  }
  if (ok(c, ['account_consents'])) {
    const VIA: Record<string, string> = { email: 'Email and password', discord: 'Continue with Discord', spotify: 'Continue with Spotify' };
    const raw = await all<Raw>(c, 'SELECT s.via AS k, ' + sums + ' FROM ' + C + ' c LEFT JOIN account_consents s ON s.user_id = c.id GROUP BY s.via ORDER BY joined DESC');
    methods = raw.map((r) => row(r.k === null ? 'Not recorded' : VIA[r.k] ?? r.k, '', r));
  }
  return { get failed() { return c.fails.n; }, view: 'growth', updatedAt: c.t, range: w.range, words: w.words, team: c.team, cohort, stages, adoption, links, methods, origin, collecting: col.on, collectingSince: col.since, top, chart: await series(c, 'signups') };
}

/* ---------- Engagement ---------- */

export interface Trio { day: number | null; week: number | null; month: number | null }
export interface Engagement {
  view: 'engagement'; updatedAt: number; failed: number; range: RangeKey; words: string; team: boolean;
  wac: { now: number | null; before: number | null; delta: Delta | null };
  opened: Trio; acted: Trio; openedSince: number | null;
  actions: Adopt[]; perActive: number | null; activeInRange: number | null; creatives: number;
  mix: { fresh: number | null; returning: number | null };
  typicalFirst: number | null;
  frequency: { label: string; n: number }[] | null;
  areas: { title: string; rows: { label: string; value: number | null; note?: string }[] }[];
  used: Measured[]; collecting: boolean; chart: Chart;
}

export async function engagement(db: D1Database, o: Opts): Promise<Engagement> {
  const c = await context(db, o);
  const w = c.win, t = c.t;
  const act = activeSql(c);
  const since = await openedSince(c);
  const trio = async (src: string | null): Promise<Trio> => {
    if (!src) return { day: null, week: null, month: null };
    const q = 'SELECT COUNT(DISTINCT u) AS n FROM (' + src + ') WHERE at >= ?1' + team(c, 'u');
    const [day, week, month] = await Promise.all([num(c, q, t - DAY), num(c, q, t - 7 * DAY), num(c, q, t - 30 * DAY)]);
    return { day, week, month };
  };
  const [wk, opened, acted, creatives] = await Promise.all([wac(c), trio(ok(c, SRC.opened!.needs) && since !== null ? SRC.opened!.sql : null), trio(act), num(c, 'SELECT COUNT(*) AS n FROM users u WHERE 1 = 1' + team(c, 'u.id'))]);

  const actions = await Promise.all(ACTIONS.map(async (a): Promise<Adopt> => {
    if (!ok(c, a.needs)) return { key: a.key, label: a.label, n: null, pct: null };
    const r = await one<{ p: number; n: number; b: number }>(c, 'SELECT COUNT(DISTINCT CASE WHEN at >= ?1 THEN u END) AS p, COALESCE(SUM(at >= ?1), 0) AS n, COALESCE(SUM(at < ?1), 0) AS b FROM (' + a.sql + ') WHERE at >= ?3 AND at < ?2' + team(c, 'u'), w.from, w.to, w.prevFrom ?? w.from);
    return { key: a.key, label: a.label, n: Number(r?.p ?? 0), pct: rate(Number(r?.p ?? 0), creatives), times: Number(r?.n ?? 0), before: w.prevFrom === null ? null : Number(r?.b ?? 0) };
  }));
  const totals = act ? await one<{ p: number; n: number }>(c, 'SELECT COUNT(DISTINCT u) AS p, COUNT(*) AS n FROM (' + act + ') WHERE at >= ?1 AND at < ?2' + team(c, 'u'), w.from, w.to) : null;
  const mixRow = ok(c, ['product_events']) && since !== null ? await one<{ f: number; r: number }>(c, "SELECT COUNT(DISTINCT CASE WHEN x.created_at >= ?1 THEN e.user_id END) AS f, COUNT(DISTINCT CASE WHEN x.created_at < ?1 THEN e.user_id END) AS r FROM product_events e JOIN users x ON x.id = e.user_id WHERE e.name = 'came_back' AND e.at >= ?1 AND e.at < ?2" + team(c, 'e.user_id'), w.from, w.to) : null;
  let typicalFirst: number | null = null;
  if (act) {
    const firsts = 'SELECT u.created_at AS j, (SELECT MIN(at) FROM (' + act + ') a WHERE a.u = u.id AND a.at >= u.created_at) AS f FROM users u WHERE 1 = 1' + team(c, 'u.id');
    const n = await num(c, 'SELECT COUNT(*) AS n FROM (' + firsts + ') WHERE f IS NOT NULL');
    if (n) typicalFirst = Number((await one<{ d: number }>(c, 'SELECT f - j AS d FROM (' + firsts + ') WHERE f IS NOT NULL ORDER BY d LIMIT 1 OFFSET ' + Math.floor((n - 1) / 2)))?.d ?? 0);
  }
  let frequency: { label: string; n: number }[] | null = null;
  if (ok(c, ['product_events']) && since !== null) {
    const r = await one<{ a: number; b: number; d: number; e: number }>(c, "SELECT COALESCE(SUM(k = 1), 0) AS a, COALESCE(SUM(k BETWEEN 2 AND 3), 0) AS b, COALESCE(SUM(k BETWEEN 4 AND 7), 0) AS d, COALESCE(SUM(k >= 8), 0) AS e FROM (SELECT user_id, COUNT(*) AS k FROM product_events WHERE name = 'came_back' AND at >= ?1" + team(c, 'user_id') + ' GROUP BY user_id)', t - 28 * DAY);
    frequency = [{ label: '1 day', n: Number(r?.a ?? 0) }, { label: '2 to 3 days', n: Number(r?.b ?? 0) }, { label: '4 to 7 days', n: Number(r?.d ?? 0) }, { label: '8 days or more', n: Number(r?.e ?? 0) }];
  }

  const R = [w.from, w.to] as const;
  const q = (needs: string[], sql: string) => cnt(c, needs, sql, ...R);
  const [reqSent, reqAcc, reqPending, convs, convReplied, convPeople, sMade, sAsk, sAcc, sMulti, rSent, rAcc, up, upPub, contrib, dReq, saves] = await Promise.all([
    q(['connections'], 'SELECT COUNT(*) AS n FROM connections WHERE created_at >= ?1 AND created_at < ?2'),
    q(['connections'], "SELECT COUNT(*) AS n FROM connections WHERE created_at >= ?1 AND created_at < ?2 AND status = 'accepted'"),
    q(['connections'], "SELECT COUNT(*) AS n FROM connections WHERE created_at >= ?1 AND created_at < ?2 AND status = 'pending'"),
    q(['conversations'], 'SELECT COUNT(*) AS n FROM conversations WHERE created_at >= ?1 AND created_at < ?2'),
    q(['conversations', 'dm_messages'], 'SELECT COUNT(*) AS n FROM conversations v WHERE v.created_at >= ?1 AND v.created_at < ?2 AND (SELECT COUNT(DISTINCT sender_id) FROM dm_messages m WHERE m.conversation_id = v.id) >= 2'),
    q(['dm_messages'], 'SELECT COUNT(DISTINCT sender_id) AS n FROM dm_messages WHERE created_at >= ?1 AND created_at < ?2'),
    q(['open_sessions'], "SELECT COUNT(*) AS n FROM open_sessions WHERE created_at >= ?1 AND created_at < ?2 AND status <> 'canceled'"),
    q(['open_session_joins'], 'SELECT COUNT(*) AS n FROM open_session_joins WHERE created_at >= ?1 AND created_at < ?2'),
    q(['open_session_joins'], "SELECT COUNT(*) AS n FROM open_session_joins WHERE created_at >= ?1 AND created_at < ?2 AND status = 'accepted'"),
    q(['open_sessions', 'open_session_joins'], "SELECT COUNT(*) AS n FROM open_sessions s WHERE s.created_at >= ?1 AND s.created_at < ?2 AND s.status <> 'canceled' AND EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted')"),
    q(['session_requests'], 'SELECT COUNT(*) AS n FROM session_requests WHERE created_at >= ?1 AND created_at < ?2'),
    q(['session_requests'], "SELECT COUNT(*) AS n FROM session_requests WHERE created_at >= ?1 AND created_at < ?2 AND status = 'accepted'"),
    q(['demos'], "SELECT COUNT(*) AS n FROM demos WHERE created_at >= ?1 AND created_at < ?2 AND status = 'active'"),
    q(['demos'], "SELECT COUNT(*) AS n FROM demos WHERE created_at >= ?1 AND created_at < ?2 AND status = 'active' AND visibility = 'public'"),
    q(['demo_files'], "SELECT COUNT(*) AS n FROM demo_files WHERE created_at >= ?1 AND created_at < ?2 AND role = 'contribution' AND status = 'active'"),
    q(['demo_requests'], 'SELECT COUNT(*) AS n FROM demo_requests WHERE created_at >= ?1 AND created_at < ?2'),
    q(['demo_saves'], 'SELECT COUNT(*) AS n FROM demo_saves WHERE created_at >= ?1 AND created_at < ?2'),
  ]);
  const pc = (a: number | null, b: number | null) => { const r = a === null || b === null ? null : rate(a, b); return r === null ? undefined : r + '% of ' + b!.toLocaleString('en-US'); };
  const col = await collecting(c);
  const used = await measured(c, col.on, [['area_world', 'World'], ['area_discover', 'Discover'], ['area_sounds', 'Sounds'], ['area_sessions', 'Sessions'], ['area_profile', 'Profiles viewed'], ['area_network', 'Network'], ['area_works', 'Works'], ['search', 'Searches'], ['search_empty', 'Searches with no result'], ['play', 'Sounds played']], w.from, w.to);
  return {
    get failed() { return c.fails.n; }, view: 'engagement', updatedAt: t, range: w.range, words: w.words, team: c.team,
    wac: { ...wk, delta: delta(wk.now, wk.before) }, opened, acted, openedSince: since,
    actions, perActive: totals && Number(totals.p) > 0 ? Math.round((Number(totals.n) / Number(totals.p)) * 10) / 10 : null, activeInRange: totals ? Number(totals.p) : null, creatives,
    mix: { fresh: mixRow ? Number(mixRow.f) : null, returning: mixRow ? Number(mixRow.r) : null }, typicalFirst, frequency,
    areas: [
      { title: 'Network and messages', rows: [{ label: 'Connection requests sent', value: reqSent }, { label: 'Accepted', value: reqAcc, note: pc(reqAcc, reqSent) }, { label: 'Still waiting', value: reqPending }, { label: 'Conversations started', value: convs }, { label: 'With a reply', value: convReplied, note: pc(convReplied, convs) }, { label: 'Creatives who wrote', value: convPeople }] },
      { title: 'Sessions', rows: [{ label: 'Sessions opened', value: sMade }, { label: 'With someone accepted in', value: sMulti, note: pc(sMulti, sMade) }, { label: 'Requests to join', value: sAsk }, { label: 'Accepted', value: sAcc, note: pc(sAcc, sAsk) }, { label: 'One-to-one requests', value: rSent }, { label: 'Accepted', value: rAcc, note: pc(rAcc, rSent) }] },
      { title: 'Sounds', rows: [{ label: 'Sounds added', value: up }, { label: 'Made public', value: upPub, note: pc(upPub, up) }, { label: 'Contributions sent', value: contrib }, { label: 'Requests to work on a sound', value: dReq }, { label: 'Saves', value: saves }] },
    ],
    used, collecting: col.on, chart: await series(c, 'active'),
  };
}

/* ---------- Retention ---------- */

export interface Kept { label: string; days: number; eligible: number; kept: number | null; pct: number | null }
export interface Retention {
  view: 'retention'; updatedAt: number; failed: number; range: RangeKey; words: string; team: boolean;
  measured: boolean; since: number | null;
  kept: Kept[]; cohorts: Cohort[]; weeks: number;
  life: { fresh: number; retained: number; resurrected: number; dormant: number } | null;
  compares: Compare[]; sources: SourceRow[]; chart: Chart;
}

export async function retention(db: D1Database, o: Opts): Promise<Retention> {
  const c = await context(db, o);
  const t = c.t, w = c.win;
  const since = await openedSince(c);
  const chart = await series(c, 'returning');
  const baseOut = { get failed() { return c.fails.n; }, view: 'retention' as const, updatedAt: t, range: w.range, words: w.words, team: c.team, chart };
  if (since === null) return { ...baseOut, measured: false, since: null, kept: [], cohorts: [], weeks: 0, life: null, compares: [], sources: [] };

  // "Came back" = opened Opus again N or more days after joining. Only people who joined at least N days ago, and
  // after visits began to be recorded, are in the group it is a share of.
  const kept = await Promise.all(([['Day 1', 1], ['Day 7', 7], ['Day 30', 30]] as const).map(async ([label, days]): Promise<Kept> => {
    const r = await one<{ e: number; k: number }>(c, 'SELECT COUNT(*) AS e, COALESCE(SUM(' + CAME_BACK + days * DAY + ')), 0) AS k FROM users u WHERE u.created_at < ?1 AND u.created_at >= ?2' + team(c, 'u.id'), t - days * DAY, since - DAY);
    const e = Number(r?.e ?? 0), k = Number(r?.k ?? 0);
    return { label, days, eligible: e, kept: e > 0 ? k : null, pct: rate(k, e) };
  }));

  const weeks = 8;
  const nowW = bucketOf(t + c.off, 'week'), firstW = Math.max(nowW - 11, bucketOf(since + zoneOffsetMs(HOME_ZONE, since), 'week'));
  const wb = (col: string) => bucketSql(localSql(col, c.segs), 'week');
  const startAt = localToUtc(bucketStart(firstW, 'week'));
  const [sizes, cells] = await Promise.all([
    all<{ c: number; n: number }>(c, 'SELECT ' + wb('u.created_at') + ' AS c, COUNT(*) AS n FROM users u WHERE u.created_at >= ?1' + team(c, 'u.id') + ' GROUP BY c', startAt),
    all<{ c: number; k: number; n: number }>(c, 'SELECT ' + wb('u.created_at') + ' AS c, ' + wb('e.at') + ' - ' + wb('u.created_at') + " AS k, COUNT(DISTINCT u.id) AS n FROM users u JOIN product_events e ON e.user_id = u.id AND e.name = 'came_back' WHERE u.created_at >= ?1" + team(c, 'u.id') + ' GROUP BY c, k', startAt),
  ]);
  const list = Array.from({ length: nowW - firstW + 1 }, (_, i) => {
    const b = firstW + i, d = new Date(bucketStart(b, 'week'));
    const label = d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
    return { b, label, full: 'Joined the week of ' + label };
  });
  const cohorts = cohortTable(list, new Map(sizes.map((s) => [Number(s.c), Number(s.n)])), cells.map((x) => ({ c: Number(x.c), k: Number(x.k), n: Number(x.n) })), nowW, weeks).filter((x) => x.size > 0);

  // This week against last: who is new, who stayed, who came back after a week away, who has gone quiet.
  const thisW = localToUtc(bucketStart(nowW, 'week')), lastW = localToUtc(bucketStart(nowW - 1, 'week'));
  const seen = (a: number, z: number) => "EXISTS (SELECT 1 FROM product_events e WHERE e.user_id = u.id AND e.name = 'came_back' AND e.at >= " + Math.trunc(a) + ' AND e.at < ' + Math.trunc(z) + ')';
  const lr = since <= lastW ? await one<{ f: number; r: number; x: number; d: number }>(c, 'SELECT COALESCE(SUM(u.created_at >= ?1), 0) AS f, COALESCE(SUM(u.created_at < ?1 AND ' + seen(thisW, t + 1) + ' AND ' + seen(lastW, thisW) + '), 0) AS r, COALESCE(SUM(u.created_at < ?2 AND ' + seen(thisW, t + 1) + ' AND NOT ' + seen(lastW, thisW) + '), 0) AS x, COALESCE(SUM(u.created_at < ?1 AND NOT ' + seen(thisW, t + 1) + '), 0) AS d FROM users u WHERE 1 = 1' + team(c, 'u.id'), thisW, lastW) : null;

  let sources: SourceRow[] = [];
  if (ok(c, ['access_uses', 'access_invites'])) {
    const raw = await all<{ k: string | null; note: string | null; joined: number; returned: number }>(c, 'SELECT a.code AS k, i.note AS note, COUNT(*) AS joined, COALESCE(SUM(' + CAME_BACK + DAY + ')), 0) AS returned FROM users u LEFT JOIN access_uses a ON a.user_id = u.id LEFT JOIN access_invites i ON i.code = a.code WHERE u.created_at < ?1 AND u.created_at >= ?2' + team(c, 'u.id') + ' GROUP BY a.code ORDER BY joined DESC LIMIT 30', t - DAY, since - DAY);
    sources = raw.map((r) => ({ label: r.k === null ? 'No invitation recorded' : r.note || 'Invitation', by: '', joined: Number(r.joined), confirmed: 0, published: 0, activated: 0, returned: Number(r.returned) }));
  }
  return { ...baseOut, measured: true, since, kept, cohorts, weeks, life: lr ? { fresh: Number(lr.f), retained: Number(lr.r), resurrected: Number(lr.x), dormant: Number(lr.d) } : null, compares: await compares(c), sources };
}

/* ---------- Audience ---------- */

export interface Ranked { label: string; n: number; added?: number }
export interface Audience {
  view: 'audience'; updatedAt: number; failed: number; range: RangeKey; words: string; team: boolean;
  live: number; cities: Ranked[]; cityCount: number; countries: Ranked[]; specialties: Ranked[];
  tenure: Ranked[]; activity: Ranked[] | null; forms: Ranked[] | null; browsers: Ranked[] | null; systems: Ranked[] | null; deviceBase: number;
}

export async function audience(db: D1Database, o: Opts): Promise<Audience> {
  const c = await context(db, o);
  const t = c.t, w = c.win;
  const P = "FROM profiles p WHERE p.kind = 'musician' AND p.status = 'published'" + team(c, 'p.owner_user_id');
  const [byPlace, bySpec, live, tenure, act, uas] = await Promise.all([
    ok(c, ['profiles']) ? all<{ id: string | null; n: number; a: number }>(c, 'SELECT p.place_id AS id, COUNT(*) AS n, COALESCE(SUM(p.created_at >= ?1 AND p.created_at < ?2), 0) AS a ' + P + ' GROUP BY p.place_id', w.from, w.to) : [],
    ok(c, ['profiles']) ? all<{ k: string | null; n: number }>(c, 'SELECT p.primary_specialty AS k, COUNT(*) AS n ' + P + ' GROUP BY p.primary_specialty') : [],
    num(c, 'SELECT COUNT(*) AS n ' + P),
    one<{ a: number; b: number; d: number }>(c, 'SELECT COALESCE(SUM(created_at >= ?1), 0) AS a, COALESCE(SUM(created_at < ?1 AND created_at >= ?2), 0) AS b, COALESCE(SUM(created_at < ?2), 0) AS d FROM users u WHERE 1 = 1' + team(c, 'u.id'), t - 7 * DAY, t - 30 * DAY),
    ok(c, ['product_events']) && (await openedSince(c)) !== null ? one<{ a: number; n: number }>(c, "SELECT COALESCE(SUM(EXISTS (SELECT 1 FROM product_events e WHERE e.user_id = u.id AND e.name = 'came_back' AND e.at >= ?1)), 0) AS a, COUNT(*) AS n FROM users u WHERE 1 = 1" + team(c, 'u.id'), t - 28 * DAY) : null,
    ok(c, ['sessions']) ? all<{ ua: string | null; n: number }>(c, 'SELECT user_agent AS ua, COUNT(DISTINCT user_id) AS n FROM sessions WHERE last_seen_at >= ?1' + team(c, 'user_id') + ' GROUP BY user_agent ORDER BY n DESC LIMIT 2000', t - 28 * DAY) : null,
  ]);
  const metros = new Map<string, Ranked>(), lands = new Map<string, number>();
  for (const r of byPlace) {
    const p = r.id ? PLACE_BY_ID.get(r.id) : undefined;
    const m = p ? PLACE_BY_ID.get(p.metroId) ?? p : undefined;
    const label = m ? [m.name, m.country === 'US' ? m.region : m.countryName].filter(Boolean).join(', ') : 'No city set';
    const cur = metros.get(label) ?? { label, n: 0, added: 0 };
    cur.n += Number(r.n); cur.added = (cur.added ?? 0) + Number(r.a);
    metros.set(label, cur);
    const land = m ? m.countryName ?? m.country : 'No city set';
    lands.set(land, (lands.get(land) ?? 0) + Number(r.n));
  }
  const rank = (m: Iterable<[string, number]>) => [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  const specs = new Map<string, number>();
  for (const r of bySpec) { const k = toSpecialty(r.k); const label = k ? SPECIALTIES[k].label : 'Not chosen'; specs.set(label, (specs.get(label) ?? 0) + Number(r.n)); }
  const cityAll = [...metros.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  let forms: Ranked[] | null = null, browsers: Ranked[] | null = null, systems: Ranked[] | null = null, deviceBase = 0;
  if (uas && uas.length) {
    const f = new Map<string, number>(), b = new Map<string, number>(), s = new Map<string, number>();
    for (const r of uas) { const d = deviceOf(r.ua); const n = Number(r.n); deviceBase += n; f.set(d.form, (f.get(d.form) ?? 0) + n); b.set(d.browser, (b.get(d.browser) ?? 0) + n); s.set(d.os, (s.get(d.os) ?? 0) + n); }
    forms = rank(f); browsers = rank(b).slice(0, 6); systems = rank(s).slice(0, 6);
  }
  return {
    get failed() { return c.fails.n; }, view: 'audience', updatedAt: t, range: w.range, words: w.words, team: c.team, live,
    cities: cityAll.slice(0, 12), cityCount: cityAll.filter((x) => x.label !== 'No city set').length, countries: rank(lands).slice(0, 8), specialties: rank(specs).slice(0, 10),
    tenure: [{ label: 'Joined in the last 7 days', n: Number(tenure?.a ?? 0) }, { label: '8 to 30 days ago', n: Number(tenure?.b ?? 0) }, { label: 'More than 30 days ago', n: Number(tenure?.d ?? 0) }],
    activity: act ? [{ label: 'Opened Opus in the last 28 days', n: Number(act.a) }, { label: 'Did not', n: Math.max(0, Number(act.n) - Number(act.a)) }] : null,
    forms, browsers, systems, deviceBase,
  };
}

/* ---------- Platform health ---------- */

export interface ErrorGroup { family: string; pages: string[]; people: number; days: number; first: number; last: number; week: number; before: number; severity: 'high' | 'medium' | 'low' }
export interface Health {
  view: 'health'; updatedAt: number; failed: number; range: RangeKey; words: string; team: boolean;
  errors: ErrorGroup[]; errorPeople: number | null; errorsAvailable: boolean;
  friction: { label: string; value: number | null; href?: string; note?: string }[];
  feedback: { label: string; n: number }[]; failures: Measured[]; collecting: boolean; collectingSince: number | null;
  byDevice: Ranked[] | null;
}

export async function health(db: D1Database, o: Opts): Promise<Health> {
  const c = await context(db, o);
  const t = c.t, w = c.win;
  const has = ok(c, ['member_feedback']);
  const raw = has ? await all<{ body: string; page: string; user_id: string | null; at: number }>(c, "SELECT body, page, user_id, created_at AS at FROM member_feedback WHERE kind = 'error' AND created_at >= ?1 AND created_at < ?2 ORDER BY created_at DESC LIMIT 5000", Math.min(w.from, t - 14 * DAY), w.to) : [];
  const groups = new Map<string, { pages: Set<string>; people: Set<string>; days: number; first: number; last: number; week: number; before: number }>();
  const everyone = new Set<string>();
  for (const r of raw) {
    const k = errorFamily(r.body);
    const g = groups.get(k) ?? { pages: new Set(), people: new Set(), days: 0, first: r.at, last: r.at, week: 0, before: 0 };
    if (r.at >= t - 7 * DAY) g.week++; else if (r.at >= t - 14 * DAY) g.before++;
    if (r.at >= w.from) { g.days++; if (r.page) g.pages.add(r.page); if (r.user_id) { g.people.add(r.user_id); everyone.add(r.user_id); } g.first = Math.min(g.first, r.at); g.last = Math.max(g.last, r.at); }
    groups.set(k, g);
  }
  const errors: ErrorGroup[] = [...groups].filter(([, g]) => g.days > 0).map(([family, g]) => ({ family, pages: [...g.pages].slice(0, 3), people: g.people.size, days: g.days, first: g.first, last: g.last, week: g.week, before: g.before, severity: (g.people.size >= 5 || g.days >= 10 ? 'high' : g.people.size >= 2 || g.days >= 3 ? 'medium' : 'low') as ErrorGroup['severity'] }))
    .sort((a, b) => b.people - a.people || b.days - a.days || b.last - a.last).slice(0, 30);
  const [unconfirmed, drafts, pending, expired, declined, canceled] = await Promise.all([
    cnt(c, ['users'], 'SELECT COUNT(*) AS n FROM users u WHERE email_verified_at IS NULL AND created_at < ?1' + team(c, 'u.id'), t - DAY),
    cnt(c, ['profiles'], "SELECT COUNT(*) AS n FROM profiles p WHERE p.kind = 'musician' AND p.status = 'draft' AND p.created_at < ?1" + team(c, 'p.owner_user_id'), t - DAY),
    cnt(c, ['connections'], "SELECT COUNT(*) AS n FROM connections WHERE status = 'pending' AND created_at < ?1", t - 3 * DAY),
    cnt(c, ['session_requests'], "SELECT COUNT(*) AS n FROM session_requests WHERE status = 'expired' AND created_at >= ?1 AND created_at < ?2", w.from, w.to),
    cnt(c, ['open_session_joins'], "SELECT COUNT(*) AS n FROM open_session_joins WHERE status = 'requested' AND created_at < ?1", t - 3 * DAY),
    cnt(c, ['open_sessions'], "SELECT COUNT(*) AS n FROM open_sessions WHERE status = 'canceled' AND created_at >= ?1 AND created_at < ?2", w.from, w.to),
  ]);
  const fb = has ? await all<{ kind: string; n: number }>(c, "SELECT kind, COUNT(*) AS n FROM member_feedback WHERE resolved_at IS NULL AND kind <> 'error' GROUP BY kind") : [];
  const FB: Record<string, string> = { problem: 'Problems', idea: 'Ideas', other: 'Notes' };
  const col = await collecting(c);
  const failures = await measured(c, col.on, [['fail_signin', 'Sign-ins that failed'], ['fail_confirm', 'Confirmation codes refused'], ['fail_server', 'Requests the server could not finish'], ['fail_upload', 'Uploads that failed'], ['fail_play', 'Sounds that would not play'], ['fail_save', 'Saves that failed'], ['fail_session', 'Sessions that could not start or be joined']], w.from, w.to);
  let byDevice: Ranked[] | null = null;
  if (col.on) byDevice = (await all<{ label: string; n: number }>(c, "SELECT CASE WHEN device = '' THEN 'Unknown' ELSE device END AS label, COUNT(*) AS n FROM insight_events WHERE name LIKE 'fail_%' AND at >= ?1 AND at < ?2 GROUP BY label ORDER BY n DESC LIMIT 8", w.from, w.to)).map((r) => ({ label: r.label, n: Number(r.n) }));
  return {
    get failed() { return c.fails.n; }, view: 'health', updatedAt: t, range: w.range, words: w.words, team: c.team, errors, errorPeople: has ? everyone.size : null, errorsAvailable: has,
    friction: [
      { label: 'Accounts never confirmed, older than a day', value: unconfirmed, href: '/account/access/manage#members' },
      { label: 'Profiles started and not published, older than a day', value: drafts, href: '/account/access/manage#members' },
      { label: 'Connection requests unanswered for 3 days', value: pending },
      { label: 'Requests to join a session unanswered for 3 days', value: declined },
      { label: 'One-to-one session requests that lapsed', value: expired, note: 'In ' + w.words },
      { label: 'Sessions canceled', value: canceled, note: 'In ' + w.words },
    ],
    feedback: fb.map((r) => ({ label: FB[r.kind] ?? r.kind, n: Number(r.n) })), failures, collecting: col.on, collectingSince: col.since, byDevice,
  };
}

export type ViewKey = 'overview' | 'growth' | 'engagement' | 'retention' | 'audience' | 'health';
export const VIEWS: { key: ViewKey; label: string }[] = [{ key: 'overview', label: 'Overview' }, { key: 'growth', label: 'Growth' }, { key: 'engagement', label: 'Engagement' }, { key: 'retention', label: 'Retention' }, { key: 'audience', label: 'Audience' }, { key: 'health', label: 'Health' }];
export const isView = (v: unknown): v is ViewKey => VIEWS.some((x) => x.key === v);
export { HOUR };
