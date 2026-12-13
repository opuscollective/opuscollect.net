import type { APIRoute } from 'astro';
import { savePrefs } from '@/server/discover';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * POST /api/discover: what the member tells Discover. { looking: [...] } answers "What are you looking for right
 * now?"; { later: true } is "Not now"; { hide: key } / { unhide: key } hides an item or brings it back; { reset: true } shows everything hidden again.
 * Private to the member; it only changes the order of their own Discover.
 */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const p = await savePrefs(locals.runtime.env, locals.user, await readJson(request, 2000));
    return json({ ok: true, looking: p.looking, hidden: p.hidden.length });
  } catch (e) { return fail(e); }
};
