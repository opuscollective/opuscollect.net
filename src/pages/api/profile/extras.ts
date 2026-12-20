import type { APIRoute } from 'astro';
import { saveExtras } from '@/server/profiles';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST: the member's typed credits, videos and links, and past collaborations (Works > Highlights and credits). */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson<Record<string, unknown>>(request);
    return json(await saveExtras(locals.runtime.env.DB, locals.user, body));
  } catch (e) { return fail(e); }
};
