import type { APIRoute } from 'astro';
import { liveSessions } from '@/server/live-row';
import { liveRowHtml } from '@/lib/live-row';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;
/** GET /api/sessions/live[?near]: the Live Sessions row as this member may see it. `near` = only invitations, connections and people they follow. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user?.emailVerified) throw new HttpError(401, 'Sign in first.');
    return json({ html: liveRowHtml(await liveSessions(locals.runtime.env, locals.user.id, url.searchParams.has('near'))) }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
