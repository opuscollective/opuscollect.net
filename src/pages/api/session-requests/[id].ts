import type { APIRoute } from 'astro';
import { actOnRequest } from '@/server/session-requests';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { action: accept | decline | propose | cancel, start?: UTC ms, minutes?, note? }. */
export const POST: APIRoute = async ({ locals, request, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await actOnRequest(locals.runtime.env, locals.user, params.id ?? '', await readJson(request)));
  } catch (e) { return fail(e); }
};
