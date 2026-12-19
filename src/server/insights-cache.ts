/**
 * Opus Insights reads are kept for a minute (KV `ins:v2:<what>`), so a dashboard left open or opened by several
 * admins does not run the same counts again and again. The page says when its numbers were read; Refresh reads anew.
 * Only ever called after the admin check: the cache holds nothing a non-admin can reach.
 */
import { isRange, type RangeKey } from '@/lib/insights-core';
import { audience, chartData, engagement, growth, health, isMetric, isView, overview, retention, type MetricKey, type Opts, type ViewKey } from './insights-data';

export interface Ask { view: ViewKey; metric: MetricKey; range: RangeKey; from: string; to: string; team: boolean }
/** Read what a request asks for; anything unrecognised falls back to the default, nothing is passed through. */
export function askOf(p: URLSearchParams): Ask {
  const v = p.get('v'), m = p.get('metric'), r = p.get('range');
  const day = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '');
  const from = day(p.get('from')), to = day(p.get('to'));
  const range: RangeKey = isRange(r) ? (r === 'custom' && !(from && to) ? '28d' : r) : '28d';
  return { view: isView(v) ? v : 'overview', metric: isMetric(m) ? m : 'creatives', range, from, to, team: p.get('team') !== '0' };
}
export const askQuery = (a: Ask, over: Partial<Ask> = {}) => {
  const x = { ...a, ...over };
  const q = new URLSearchParams();
  if (x.view !== 'overview') q.set('v', x.view);
  if (x.range !== '28d') q.set('range', x.range);
  if (x.range === 'custom') { q.set('from', x.from); q.set('to', x.to); }
  if (x.view === 'overview' && x.metric !== 'creatives') q.set('metric', x.metric);
  if (!x.team) q.set('team', '0');
  const s = q.toString();
  return s ? '?' + s : '';
};

async function kept<T>(env: Env, key: string, fresh: boolean, make: () => Promise<T>): Promise<T> {
  const k = 'ins:v2:' + key;
  if (!fresh) { const hit = await env.WAITLIST.get(k, 'json').catch(() => null); if (hit) return hit as T; }
  const t0 = Date.now();
  const made = await make();
  // A read that took long (a very large Opus) is kept for fifteen minutes instead of one; the page says when it was read.
  const ttl = Date.now() - t0 > 3000 ? 900 : 60;
  // A read in which a count failed is shown once with its warning and never kept.
  if (!(made as { failed?: number }).failed) await env.WAITLIST.put(k, JSON.stringify(made), { expirationTtl: ttl }).catch(() => {});
  return made;
}
const keyOf = (a: Ask, what: string) => [what, a.range, a.from, a.to, a.team ? 1 : 0].join('|');
const opts = (a: Ask): Opts => ({ range: a.range, from: a.from, to: a.to, team: a.team });

export function viewData(env: Env, a: Ask, fresh = false) {
  const db = env.DB, o = opts(a);
  switch (a.view) {
    case 'growth': return kept(env, keyOf(a, 'growth'), fresh, () => growth(db, o));
    case 'engagement': return kept(env, keyOf(a, 'engagement'), fresh, () => engagement(db, o));
    case 'retention': return kept(env, keyOf(a, 'retention'), fresh, () => retention(db, o));
    case 'audience': return kept(env, keyOf(a, 'audience'), fresh, () => audience(db, o));
    case 'health': return kept(env, keyOf(a, 'health'), fresh, () => health(db, o));
    default: return kept(env, keyOf(a, 'overview:' + a.metric), fresh, () => overview(db, a.metric, o));
  }
}
export const chartOnly = (env: Env, a: Ask, fresh = false) => kept(env, keyOf(a, 'chart:' + a.metric), fresh, () => chartData(env.DB, a.metric, opts(a)));
