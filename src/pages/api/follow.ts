import type { APIRoute } from 'astro';
import { listFollows, setFollow } from '@/server/feed';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { handle, on }: follow or unfollow. One-way, no answer needed; independent of connections. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = (await readJson(request)) as { handle?: unknown; on?: unknown };
    return json(await setFollow(locals.runtime.env, locals.user, body.handle, body.on));
  } catch (e) { return fail(e); }
};

/** GET ?list=followers|following&cursor= : the member's own lists. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const which = url.searchParams.get('list') === 'followers' ? 'followers' : 'following';
    return json(await listFollows(locals.runtime.env, locals.user, which, url.searchParams.get('cursor')), { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
