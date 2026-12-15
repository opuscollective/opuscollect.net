import type { APIRoute } from 'astro';
import { activeSession } from '@/server/session-live';
import { fail, json } from '@/server/util';

export const prerender = false;

/** GET: the Session this member is in right now, or `{ session: null }`. Theirs alone: never cached. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    const session = locals.user ? await activeSession(locals.runtime.env, locals.user) : null;
    return json({ session }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
