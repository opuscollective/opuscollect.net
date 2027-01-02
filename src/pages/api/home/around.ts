import type { APIRoute } from 'astro';
import { homeAround, waitingRequests } from '@/server/home-around';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;
/** GET /api/home/around: what Home adds after its first paint. `?ask`: only who is waiting for an answer. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const user = locals.user, env = locals.runtime.env;
    if (!user?.emailVerified) throw new HttpError(401, 'Sign in first.');
    const head = { headers: { 'cache-control': 'private, no-store' } };
    return json(url.searchParams.has('ask') ? { ask: await waitingRequests(env, user.id) } : await homeAround(env, user), head);
  } catch (e) { return fail(e); }
};
