import type { APIRoute } from 'astro';
import { addPicture, publishPost, removePost, setOnFeed } from '@/server/posts';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** PUT: one picture for a draft post (image bytes as the body). */
export const PUT: APIRoute = async ({ locals, request, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await addPicture(locals.runtime.env, locals.user, params.id ?? '', request));
  } catch (e) { return fail(e); }
};

/** POST { action: 'publish' | 'feed', on? }: put a draft up, or put a session post on (or off) the author's feed. */
export const POST: APIRoute = async ({ locals, request, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = (await readJson(request)) as { action?: unknown; on?: unknown };
    const env = locals.runtime.env;
    if (body.action === 'publish') return json(await publishPost(env, locals.user, params.id ?? ''));
    if (body.action === 'feed') return json(await setOnFeed(env.DB, locals.user, params.id ?? '', body.on));
    throw new HttpError(400, 'Unknown action.');
  } catch (e) { return fail(e); }
};

export const DELETE: APIRoute = async ({ locals, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await removePost(locals.runtime.env, locals.user, params.id ?? ''));
  } catch (e) { return fail(e); }
};
