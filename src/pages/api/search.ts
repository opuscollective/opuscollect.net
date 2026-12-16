import type { APIRoute } from 'astro';
import { discover } from '@/server/discover';
import { isScope, searchDiscover } from '@/lib/discover-search';
import { HttpError, fail } from '@/server/util';

export const prerender = false;

/**
 * GET ?q=&scope=&auto=1 → Discover's search. Members only. It looks through exactly what Discover may show this member
 * (blocks, visibility and the confirmed-members rule are applied by `discover`). With auto=1 and scope=all, facts read from a
 * typed sentence ("120 bpm drum loops") may pick the scope; the answer carries `chips` and `suggested`. The query is not stored or logged.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const scope = url.searchParams.get('scope');
    const d = await discover(locals.runtime.env, locals.user);
    const res = searchDiscover(d.all, d.city, url.searchParams.get('q') ?? '', isScope(scope) ? scope : 'all', 30, url.searchParams.get('auto') === '1');
    return new Response(JSON.stringify(res), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
