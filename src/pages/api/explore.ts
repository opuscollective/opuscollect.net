import type { APIRoute } from 'astro';
import { isType } from '@/lib/explore-search';
import { exploreSearch, saveWork } from '@/server/explore';
import { note } from '@/server/insight-events';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * GET ?q=&type=&on=a,b : Explore's search and its completions, for members. Only what this member may be shown.
 * Counted, never kept: that a search happened and whether it found anything (`count=1`, once per settled search).
 */
export const GET: APIRoute = async ({ locals, url, request }) => {
  try {
    const user = locals.user, env = locals.runtime.env, p = url.searchParams;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    const type = p.get('type'), q = (p.get('q') ?? '').slice(0, 200);
    const res = await exploreSearch(env, user, { q, type: isType(type) ? type : null, on: (p.get('on') ?? '').split('|').filter(Boolean).slice(0, 8), max: 60 });
    if (p.get('count') === '1' && q.trim().length > 1) locals.runtime.ctx.waitUntil(note(env, res.total ? 'search' : 'search_empty', { userId: user.id, request }));
    return json(res, { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};

/** POST { save: <work id>, on }: keeps a release for the member alone, or lets it go. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const b = await readJson<{ save?: unknown; on?: unknown }>(request);
    return json(await saveWork(locals.runtime.env, locals.user, b.save, b.on));
  } catch (e) { return fail(e); }
};
