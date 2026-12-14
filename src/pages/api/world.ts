import type { APIRoute } from 'astro';
import { directory } from '@/server/directory';
import { byCity, stats } from '@/lib/world';
import { fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET /api/world            → all public listings + stats (World)
 * GET /api/world?summary=1  → city totals + stats only (homepage globe)
 * Counts come from real published profiles. Sample listings appear only on preview builds.
 * Private: people the viewer blocked, or who blocked them, are left out, so the answer differs per member.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const { listings, includesSample } = await directory(locals.runtime.env, locals.user?.id);
    const body = url.searchParams.has('summary')
      ? { cities: byCity(listings), stats: stats(listings), includesSample }
      : { listings, stats: stats(listings), includesSample };
    return json(body, { headers: { 'cache-control': 'private, max-age=20, stale-while-revalidate=40', vary: 'cookie' } });
  } catch (e) { return fail(e); }
};
