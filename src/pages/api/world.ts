import type { APIRoute } from 'astro';
import { directory } from '@/server/directory';
import { byCity, stats } from '@/lib/world';
import { worldFixture } from '@/data/lab/world';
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
    // `?people=50`: an example World for private previews. Null on production, whatever is asked.
    const example = url.searchParams.has('people') ? worldFixture(locals.runtime.env.SITE_ENV, url.searchParams.get('people')) : null;
    if (example) return json({ listings: example.listings, stats: stats(example.listings), includesSample: false, example: true, population: example.population }, { headers: { 'cache-control': 'private, no-store' } });
    const { listings, includesSample } = await directory(locals.runtime.env, locals.user?.id);
    const body = url.searchParams.has('summary')
      ? { cities: byCity(listings), stats: stats(listings), includesSample }
      : { listings, stats: stats(listings), includesSample };
    return json(body, { headers: { 'cache-control': 'private, max-age=20, stale-while-revalidate=40', vary: 'cookie' } });
  } catch (e) { return fail(e); }
};
