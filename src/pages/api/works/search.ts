import type { APIRoute } from 'astro';
import { limit } from '@/server/ratelimit';
import { HttpError, fail, json } from '@/server/util';
import { searchSongs } from '@/server/works-lookup';

export const prerender = false;

/** GET /api/works/search?q=: song suggestions from Apple's public catalog. Signed-in members only. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    await limit(locals.runtime.env.DB, `works-find:${locals.user.id}`, 120, 10 * 60_000);
    return json(await searchSongs(url.searchParams.get('q') ?? '', ['deezer', 'spotify'].includes(url.searchParams.get('src') ?? '') ? url.searchParams.get('src')! : 'all', locals.runtime.env));
  } catch (e) { return fail(e); }
};
