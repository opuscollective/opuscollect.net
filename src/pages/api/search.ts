import type { APIRoute } from 'astro';
import { discover } from '@/server/discover';
import { isScope, searchDiscover } from '@/lib/discover-search';
import { HttpError, fail } from '@/server/util';
import { note } from '@/server/insight-events';

export const prerender = false;

/**
 * GET ?q=&scope=&auto=1 → Opus's search (the Search page and the quick panel). Members only. It looks through exactly what Search may show this member
 * (blocks, visibility and the confirmed-members rule are applied by `discover`). With auto=1 and scope=all, facts read from a
 * typed sentence ("120 bpm drum loops") may pick the scope; the answer carries `chips` and `suggested`. The query is not stored or logged.
 */
export const GET: APIRoute = async ({ locals, url, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const scope = url.searchParams.get('scope');
    const d = await discover(locals.runtime.env, locals.user);
    const res = searchDiscover(d.all, d.city, url.searchParams.get('q') ?? '', isScope(scope) ? scope : 'all', 30, url.searchParams.get('auto') === '1');
    // Counted, never kept: that a search happened and whether it found anything. The words are not stored.
    const q = (url.searchParams.get('q') ?? '').trim();
    if (q.length >= 2) locals.runtime.ctx.waitUntil(note(locals.runtime.env, res.total === 0 && res.scope !== 'places' ? 'search_empty' : 'search', { userId: locals.user.id, request }));
    return new Response(JSON.stringify(res), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
