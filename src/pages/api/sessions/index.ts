import type { APIRoute } from 'astro';
import { createSession, findStudios } from '@/server/open-sessions';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST: open a public studio session (signed in, published profile). */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await createSession(locals.runtime.env, locals.user, await readJson(request)));
  } catch (e) { return fail(e); }
};

/** GET ?studios=<name>: studios to pick when opening a session (the member's city first). Members only. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ studios: await findStudios(locals.runtime.env.DB, url.searchParams.get('studios') ?? '', locals.user.id) });
  } catch (e) { return fail(e); }
};
