import type { APIRoute } from 'astro';
import { discover } from '@/server/discover';
import { isScope, searchDiscover } from '@/lib/discover-search';
import { HttpError, fail } from '@/server/util';

export const prerender = false;

/**
 * GET ?q=&scope= → Discover's search. Members only. It looks through exactly what Discover may show this member
 * (blocks, visibility and the confirmed-members rule are applied by `discover`). The query is not stored or logged.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const scope = url.searchParams.get('scope');
    const d = await discover(locals.runtime.env, locals.user);
    const res = searchDiscover(d.all, d.city, url.searchParams.get('q') ?? '', isScope(scope) ? scope : 'all');
    return new Response(JSON.stringify(res), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
