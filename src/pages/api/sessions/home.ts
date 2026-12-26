import type { APIRoute } from 'astro';
import { sessionsHome, sessionsPast } from '@/server/sessions-home';
import { fail, HttpError, json } from '@/server/util';

export const prerender = false;

/** GET: the Sessions page as this member may see it. `?before=<time>` gives the next page of their Past. Theirs alone: never cached. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in to see Sessions.');
    const env = locals.runtime.env, before = Number(url.searchParams.get('before'));
    return json(before > 0 ? await sessionsPast(env, locals.user, before) : await sessionsHome(env, locals.user), { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
