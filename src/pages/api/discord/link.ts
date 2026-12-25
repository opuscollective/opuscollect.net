import type { APIRoute } from 'astro';
import { assertCanDisconnect } from '@/server/connected';
import { linkUrl, setAuto, setCard, unlink } from '@/server/discord-link';
import { safeNext } from '@/lib/discord-link';
import { HttpError, fail, json, readJson } from '@/server/util';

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
    await assertCanDisconnect(locals.runtime.env, locals.user.id, 'discord');
    return json(await unlink(locals.runtime.env, locals.user));
  } catch (e) { return fail(e); }
};

/** POST { auto: boolean }: whether joining a voice channel in the Opus server opens a session under the member's name. { card: boolean }: whether the bot may show their Opus profile there. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const b = await readJson(request);
    if ('card' in b) return json(await setCard(locals.runtime.env, locals.user, b.card === true));
    return json(await setAuto(locals.runtime.env, locals.user, b.auto === true));
  } catch (e) { return fail(e); }
};
