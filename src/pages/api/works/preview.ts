import type { APIRoute } from 'astro';
import { fail, json } from '@/server/util';
import { previewOrAsk } from '@/server/works-lookup';

export const prerender = false;

/** GET /api/works/preview?id=<work>: Apple's 30-second preview for a published work, or null. Open to visitors: it is what World's play buttons ask. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const p = await previewOrAsk(locals.runtime.env, url.searchParams.get('id') ?? '');
    // `ask` = Apple didn't answer the Worker; the browser asks Apple itself. Only a real answer is cached.
    return json({ url: p.url || null, ask: p.ask }, { headers: { 'cache-control': p.ask ? 'no-store' : 'public, max-age=3600' } });
  } catch (e) { return fail(e); }
};
