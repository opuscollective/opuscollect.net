import type { APIRoute } from 'astro';
import { addComment, listComments, removeComment } from '@/server/feed';
import { commentHtml } from '@/lib/feed-html';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;
const noStore = { headers: { 'cache-control': 'private, no-store' } };

/** GET ?cursor=: a page of comments, oldest first, drawn here so every place shows a comment the same way. */
export const GET: APIRoute = async ({ locals, params, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const page = await listComments(locals.runtime.env, locals.user, params.id ?? '', url.searchParams.get('cursor'));
    const t = Date.now();
    return json({ items: page.comments.map((c) => ({ id: c.id, parent: c.parent, moment: c.moment, html: commentHtml(c, t) })), next: page.next, timed: page.timed }, noStore);
  } catch (e) { return fail(e); }
};

/** POST { body, parent?, moment? } adds a comment; `moment` is a place in the post's sound, in milliseconds. */
export const POST: APIRoute = async ({ locals, params, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const r = await addComment(locals.runtime.env, locals.user, params.id ?? '', (await readJson(request)) as { body?: unknown; parent?: unknown; moment?: unknown });
    return json({ id: r.comment.id, parent: r.comment.parent, moment: r.comment.moment, html: commentHtml(r.comment, Date.now()), comments: r.comments });
  } catch (e) { return fail(e); }
};

/** DELETE ?c=<comment id>: its author, or the post's author, takes a comment down. */
export const DELETE: APIRoute = async ({ locals, params, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await removeComment(locals.runtime.env, locals.user, params.id ?? '', url.searchParams.get('c')));
  } catch (e) { return fail(e); }
};
