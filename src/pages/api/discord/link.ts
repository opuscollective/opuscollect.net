import type { APIRoute } from 'astro';
import { linkUrl, unlink } from '@/server/discord-link';
import { safeNext } from '@/lib/discord-link';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** GET ?next=/sessions/…: off to Discord to connect the member's own account, then back to `next`. */
export const GET: APIRoute = async ({ locals, url, redirect }) => {
  const next = safeNext(url.searchParams.get('next'));
  if (!locals.user) return redirect('/sign-in?next=' + encodeURIComponent('/api/discord/link?next=' + encodeURIComponent(next)), 303);
  try { return redirect(await linkUrl(locals.runtime.env, locals.user, url.origin, next), 303); }
  catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    return redirect('/account/discord?note=' + encodeURIComponent(e instanceof HttpError ? e.message : 'Something went wrong. Try again.'), 303);
  }
};

/** DELETE: forget the member's Discord on Opus. */
export const DELETE: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await unlink(locals.runtime.env, locals.user));
  } catch (e) { return fail(e); }
};
