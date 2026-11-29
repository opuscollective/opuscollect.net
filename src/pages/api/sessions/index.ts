import type { APIRoute } from 'astro';
import { createSession } from '@/server/open-sessions';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST: open a public studio session (signed in, published profile). */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await createSession(locals.runtime.env, locals.user, await readJson(request)));
  } catch (e) { return fail(e); }
};
