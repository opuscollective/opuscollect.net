import type { APIRoute } from 'astro';
import { addAudio, addPicture, publishPost, removePost, setOnFeed } from '@/server/posts';
import { setLike, setSave } from '@/server/feed';
import { announce } from '@/server/alerts';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** PUT: one picture for a draft post (image bytes as the body), or with ?audio=1 its audio file. */
export const PUT: APIRoute = async ({ locals, request, params, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    if (url.searchParams.get('audio')) return json(await addAudio(locals.runtime.env, locals.user, params.id ?? '', request));
    return json(await addPicture(locals.runtime.env, locals.user, params.id ?? '', request));
  } catch (e) { return fail(e); }
};

/** POST { action: 'publish' | 'feed' | 'like' | 'save', on? }. */
export const POST: APIRoute = async ({ locals, request, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = (await readJson(request)) as { action?: unknown; on?: unknown };
    const env = locals.runtime.env, id = params.id ?? '';
    if (body.action === 'publish') {
      const r = await publishPost(env, locals.user, id);
      if (r.fresh) locals.runtime.ctx.waitUntil(announce(env, locals.user.id, 'post', { ref: id, href: '/p/' + id }));
      return json({ ok: true, id });
    }
    if (body.action === 'feed') return json(await setOnFeed(env.DB, locals.user, id, body.on));
    if (body.action === 'like') return json(await setLike(env, locals.user, id, body.on));
    if (body.action === 'save') return json(await setSave(env, locals.user, id, body.on));
    throw new HttpError(400, 'Unknown action.');
  } catch (e) { return fail(e); }
};

export const DELETE: APIRoute = async ({ locals, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await removePost(locals.runtime.env, locals.user, params.id ?? ''));
  } catch (e) { return fail(e); }
};
