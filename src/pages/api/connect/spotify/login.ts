import type { APIRoute } from 'astro';
import { safeNext } from '@/lib/connected';
import { discordConsentParam } from '@/lib/consent';
import { ctxFrom } from '@/server/auth';
import { BROWSER_COOKIE, startUrl } from '@/server/spotify-connect';
import { HttpError, randomId } from '@/server/util';

export const prerender = false;

/**
 * GET ?next=&ok=1: off to Spotify's own screen. Signed in = connect Spotify to this account; signed out = Continue
 * with Spotify (sign in, or join with an invitation and `ok=1`, the 18+ and terms tick given on /sign-up).
 * Spotify answers at /api/connect/spotify/return.
 */
export const GET: APIRoute = async ({ locals, url, redirect, cookies, request }) => {
  const env = locals.runtime.env, me = locals.user;
  const next = safeNext(url.searchParams.get('next'), '');
  const ctx = ctxFrom(env, cookies, request);
  try {
    // The answer only counts in the browser that asked: a random value here and in the stored state.
    const browser = randomId(24);
    cookies.set(BROWSER_COOKIE, browser, { path: '/api/connect', httpOnly: true, sameSite: 'lax', secure: ctx.secure, maxAge: 600 });
    return redirect(await startUrl(env, url.origin, { userId: me?.id ?? null, confirmed: !!me?.emailConfirmed, browser, next, consent: discordConsentParam(url.searchParams.get('ok')), ip: ctx.ip }), 303);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    const say = encodeURIComponent(e instanceof HttpError ? e.message : 'Something went wrong. Try again.');
    return redirect((me ? '/account/connected?note=' : '/sign-in?note=') + say, 303);
  }
};
