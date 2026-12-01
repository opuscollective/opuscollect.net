import type { APIRoute } from 'astro';
import { postDemo } from '@/server/demos';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST /api/demos { title, needs?, url?, openToAll? }: post a demo. Without a link, the file follows to /api/demos/:id/audio. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await postDemo(locals.runtime.env.DB, locals.user, await readJson(request, 8_000)));
  } catch (e) { return fail(e); }
};
