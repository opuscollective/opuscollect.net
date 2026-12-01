import type { APIRoute } from 'astro';
import { liveRows, liveSummary } from '@/server/live';
import { fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET /api/live: how many sessions are live in each city and worldwide (what the map draws; never one pin per session).
 * GET /api/live?in=<metro id | global>[&offset=N]: one page of those sessions, for the list a pin opens.
 * Public, real rows only, no personal data beyond what a session's own page shows.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const env = locals.runtime.env;
    const where = url.searchParams.get('in');
    const data = where ? await liveRows(env, where.slice(0, 80), Number(url.searchParams.get('offset')) || 0) : await liveSummary(env);
    return json(data, { headers: { 'cache-control': 'public, max-age=20' } });
  } catch (e) { return fail(e); }
};
