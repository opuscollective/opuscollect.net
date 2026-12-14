import type { APIRoute } from 'astro';
import { PENDING_COOKIE, completeJoin } from '@/server/spotify-connect';
import { fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { email }: a new account from Continue with Spotify, after its email step (/sign-up/spotify). */
export const POST: APIRoute = async ({ locals, request, cookies }) => {
  try {
    const body = await readJson(request);
    const r = await completeJoin(locals.runtime.env, cookies, request, cookies.get(PENDING_COOKIE)?.value ?? '', body.email);
    cookies.delete(PENDING_COOKIE, { path: '/' });
    return json(r);
  } catch (e) { return fail(e); }
};
