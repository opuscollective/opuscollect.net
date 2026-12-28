import type { APIRoute } from 'astro';
import { FILTERS, type Filter } from '@/lib/chat';
import { inbox, openConversation, searchInbox, setTakesRequests } from '@/server/messages';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * GET /api/messages?filter=all|unread|requests|archived&cursor=   one page of my inbox, newest first, with the counts
 * GET /api/messages?q=words                                       my conversations and the people I can write to
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, q = url.searchParams.get('q');
    if (q !== null) return json(await searchInbox(env, locals.user, q));
    const f = url.searchParams.get('filter') as Filter;
    return json(await inbox(env, locals.user, { filter: FILTERS.includes(f) ? f : 'all', cursor: url.searchParams.get('cursor') }));
  } catch (e) { return fail(e); }
};

/** POST { to: handle }: the conversation with a member. POST { requests: boolean }: whether people I'm not connected with may write. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, b = await readJson<{ to?: unknown; requests?: unknown }>(request, 2_000);
    if (typeof b.requests === 'boolean') return json(await setTakesRequests(env.DB, locals.user.id, b.requests));
    return json(await openConversation(env, locals.user, b.to));
  } catch (e) { return fail(e); }
};
