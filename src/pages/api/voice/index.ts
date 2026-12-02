import type { APIRoute } from 'astro';
import { createRoom } from '@/server/voice';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST: open a voice room (signed in, published profile). `sessionId` opens that session's room (its host only). */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await createRoom(locals.runtime.env, locals.user, await readJson(request)));
  } catch (e) { return fail(e); }
};
