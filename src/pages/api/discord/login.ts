import { MEMBER_LANDING } from '@/lib/features';
import type { APIRoute } from 'astro';
import { loginUrl } from '@/server/discord-link';
import { safeNext } from '@/lib/discord-link';
import { discordConsentParam } from '@/lib/consent';
import { ctxFrom } from '@/server/auth';
import { HttpError, randomId } from '@/server/util';

export const prerender = false;

/** GET ?next=: Continue with Discord. Off to Discord's own screen; it answers at /api/discord/linked. */
export const GET: APIRoute = async ({ locals, url, redirect, cookies, request }) => {
  const next = safeNext(url.searchParams.get('next'), '');
  if (locals.user) return redirect(next || MEMBER_LANDING, 303);
  const ctx = ctxFrom(locals.runtime.env, cookies, request);
  try {
    // The answer only counts in the browser that asked: a random value here and in Discord's round trip.
    const browser = randomId(24);
    cookies.set('opus_dc', browser, { path: '/api/discord', httpOnly: true, sameSite: 'lax', secure: ctx.secure, maxAge: 600 });
    return redirect(await loginUrl(ctx.env, url.origin, next, browser, ctx.ip, discordConsentParam(url.searchParams.get('ok'))), 303);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    return redirect('/sign-in?note=' + encodeURIComponent(e instanceof HttpError ? e.message : 'Something went wrong. Try again.'), 303);
  }
};
