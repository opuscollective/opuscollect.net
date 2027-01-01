import type { APIRoute } from 'astro';
import { createPost, toggleRepost } from '@/server/posts';
import { announce } from '@/server/alerts';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { body, sessionId?, onFeed?, pics } creates a post. POST { repost: { post | track } } reposts, or takes a repost back. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = (await readJson(request)) as Record<string, unknown>;
    const env = locals.runtime.env;
    if (body.repost && typeof body.repost === 'object') return json(await toggleRepost(env, locals.user, body.repost as { post?: unknown; track?: unknown; on?: unknown }));
    const made = await createPost(env, locals.user, body);
    if (!made.draft) locals.runtime.ctx.waitUntil(announce(env, locals.user.id, 'post', { ref: made.id, href: '/p/' + made.id }));
    return json(made);
  } catch (e) { return fail(e); }
};
