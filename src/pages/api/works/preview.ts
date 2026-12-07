import type { APIRoute } from 'astro';
import { fail, json } from '@/server/util';
import { previewFor } from '@/server/works-lookup';

export const prerender = false;

/** GET /api/works/preview?id=<work>: Apple's 30-second preview for a published work, or null. Open to visitors: it is what World's play buttons ask. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    return json({ url: (await previewFor(locals.runtime.env, url.searchParams.get('id') ?? '')) || null }, { headers: { 'cache-control': 'public, max-age=3600' } });
  } catch (e) { return fail(e); }
};
