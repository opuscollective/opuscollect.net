import type { APIRoute } from 'astro';
import { createSession, findStudios } from '@/server/open-sessions';
import { DEMOS_ENABLED } from '@/lib/demos';
import { demosReady, linkSession } from '@/server/demos';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST: open a public studio session (signed in, published profile). */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson(request);
    const made = await createSession(locals.runtime.env, locals.user, body);
    // A Session opened from a Demo carries it. The tie is checked again on the server and grants no file access.
    if (DEMOS_ENABLED && body.demoId && (await demosReady(locals.runtime.env.DB))) await linkSession(locals.runtime.env, locals.user, body.demoId, made.id, body.demoRequest).catch(() => undefined);
    return json(made);
  } catch (e) { return fail(e); }
};

/** GET ?studios=<name>: studios to pick when opening a session (the member's city first). Members only. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ studios: await findStudios(locals.runtime.env.DB, url.searchParams.get('studios') ?? '', locals.user.id) });
  } catch (e) { return fail(e); }
};
