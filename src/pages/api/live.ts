import type { APIRoute } from 'astro';
import { liveRows, liveSummary, sessionsFeed, mySessionRows, myRecentRows } from '@/server/live';
import { sessionPeople } from '@/server/session-people';
import { fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET /api/live: how many sessions are live in each city and worldwide (what the map draws; never one pin per session).
 * GET /api/live?in=<metro id | global>[&offset=N]: one page of those sessions, for the list a pin opens.
 * GET /api/live?sessions=1: live and upcoming sessions for the directory's Sessions tab.
 * Public, real rows only, no personal data beyond what a session's own page shows.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const env = locals.runtime.env;
    // GET /api/live?mine=1: the member's own sessions (hosting or in), never cached.
    if (url.searchParams.has('mine')) return json({ rows: locals.user ? await mySessionRows(env, locals.user.id) : [], recent: locals.user ? await myRecentRows(env, locals.user.id) : [] }, { headers: { 'cache-control': 'private, no-store' } });
    // GET /api/live?with=1: who the member could start a Session with (their own Sessions and connections), never cached.
    if (url.searchParams.has('with')) return json({ people: locals.user ? await sessionPeople(env, locals.user) : [] }, { headers: { 'cache-control': 'private, no-store' } });
    if (url.searchParams.has('sessions')) {
      // Example Sessions beside the example people of a private preview (src/data/lab/world.ts): null on production.
      const asked = url.searchParams.get('people'), example = asked ? (await import('@/data/lab/world')).exampleSessions(env.SITE_ENV, asked) : null;
      return json({ rows: [...await sessionsFeed(env), ...(example ?? [])] }, { headers: { 'cache-control': 'public, max-age=20' } });
    }
    const where = url.searchParams.get('in');
    const data = where ? await liveRows(env, where.slice(0, 80), Number(url.searchParams.get('offset')) || 0) : await liveSummary(env);
    return json(data, { headers: { 'cache-control': 'public, max-age=20' } });
  } catch (e) { return fail(e); }
};
