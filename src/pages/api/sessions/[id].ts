import type { APIRoute } from 'astro';
import { actOnSession } from '@/server/open-sessions';
import { setRoomLock } from '@/server/discord-link';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { action: join | leave | accept | decline | cancel | lock | unlock, userId? }. The host approves each person. */
export const POST: APIRoute = async ({ locals, request, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson<{ action?: unknown; userId?: unknown }>(request);
    // The host locks or unlocks the call in Discord from here.
    if (body.action === 'lock' || body.action === 'unlock') return json(await setRoomLock(locals.runtime.env, locals.user, params.id ?? '', body.action === 'lock'));
    return json(await actOnSession(locals.runtime.env, locals.user, params.id ?? '', body.action, body.userId));
  } catch (e) { return fail(e); }
};
