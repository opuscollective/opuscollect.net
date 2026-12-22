import type { APIRoute } from 'astro';
import { attachables } from '@/server/feed';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** The member's own public sounds and published releases: what the composer offers to share. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ items: await attachables(locals.runtime.env, locals.user) }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
