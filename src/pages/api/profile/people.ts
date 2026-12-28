import type { APIRoute } from 'astro';
import { PEOPLE_LISTS, listPeople, type PeopleList } from '@/server/profile-people';
import { limit } from '@/server/ratelimit';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** GET ?handle=&list=connections|followers|following|mutuals&q=&cursor=: the people behind a number on a profile, for this viewer. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    if (!locals.user.emailVerified) throw new HttpError(403, 'Confirm your email address first.');
    const list = url.searchParams.get('list') ?? '';
    if (!(PEOPLE_LISTS as readonly string[]).includes(list)) throw new HttpError(400, 'Unknown list.');
    await limit(locals.runtime.env.DB, `people:${locals.user.id}`, 300, 10 * 60_000);
    const r = await listPeople(locals.runtime.env, locals.user, url.searchParams.get('handle') ?? '', list as PeopleList, url.searchParams.get('cursor'), url.searchParams.get('q'));
    return json(r, { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
