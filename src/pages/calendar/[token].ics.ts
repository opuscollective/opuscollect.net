import type { APIRoute } from 'astro';
import { userForCalendarToken } from '@/server/calendar';
import { isRevoked } from '@/server/revoke';
import { futureFor } from '@/server/future';
import { sessionCalendar } from '@/server/sessions-home';
import { buildIcs, type IcsItem } from '@/lib/ics';

export const prerender = false;

/** The private calendar feed. The token is the only credential, so it is never logged or indexed. */
export const GET: APIRoute = async ({ locals, params, url }) => {
  const env = locals.runtime.env;
  const userId = await userForCalendarToken(env.WAITLIST, params.token ?? '');
  if (!userId || (await isRevoked(env, userId))) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  const [future, sessions] = await Promise.all([futureFor(env.DB, userId), sessionCalendar(env, userId).catch(() => [])]);
  // An accepted Session request is listed by both: the Session itself knows when it ends, so it is the one kept.
  const own = new Set(sessions.map((s) => s.href)), items: IcsItem[] = [...future.filter((i) => !i.past && (i.day || i.at) && !own.has(i.href)), ...sessions];
  return new Response(buildIcs(items, url.origin), {
    headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=900', 'x-robots-tag': 'noindex', 'content-disposition': 'inline; filename="opus-future.ics"' },
  });
};
