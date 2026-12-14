import { MEMBER_LANDING } from '@/lib/features';
import type { APIRoute } from 'astro';
import { completeLink, completeLogin, isLoginState } from '@/server/discord-link';
import { ctxFrom } from '@/server/auth';
import { createSession } from '@/server/session';
import { HttpError } from '@/server/util';

export const prerender = false;

/**
 * Discord sends people back here, for both things it does on Opus: a member connecting their own Discord (ends
 * where they were headed), and Continue with Discord (signs them in, or makes their account, then on to setup).
 * One address for both, so the Discord app needs no extra redirect registered.
 */
export const GET: APIRoute = async ({ locals, url, redirect, cookies, request }) => {
  const env = locals.runtime.env;
  const code = url.searchParams.get('code') ?? '', state = url.searchParams.get('state') ?? '';
  const say = (e: unknown, fallback: string) => { if (!(e instanceof HttpError)) console.error(e); return encodeURIComponent(e instanceof HttpError ? e.message : fallback); };

  if (!locals.user) {
    // Said no on Discord's screen, or came back after the ten minutes the link lasts: say so in plain words.
    if (url.searchParams.get('error')) return redirect('/sign-in?note=' + encodeURIComponent('Discord sign-in was canceled. Nothing was changed.'), 303);
    if (!(await isLoginState(env, state).catch(() => false))) return redirect('/sign-in?note=' + encodeURIComponent('That Discord link expired. Try again.'), 303);
    const ctx = ctxFrom(env, cookies, request);
    try {
      const r = await completeLogin(env, code, state, url.origin, cookies.get('opus_dc')?.value ?? '', cookies);
      cookies.delete('opus_dc', { path: '/api/discord' });
      await createSession(env.DB, cookies, r.userId, request.headers.get('user-agent'), ctx.secure);
      // A new account, or one with no profile yet, goes to the one-screen setup; everyone else where they were headed.
      const has = await env.DB.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' LIMIT 1").bind(r.userId).first().catch(() => null);
      return redirect(r.next || (has ? MEMBER_LANDING : '/start'), 303);
    } catch (e) { return redirect((e instanceof HttpError && (e.field === 'invite' || e.field === 'consent') ? '/sign-up?note=' : '/sign-in?note=') + say(e, 'Something went wrong. Try again.'), 303); }
  }

  const back = (q: string) => redirect('/account/discord?' + q, 303);
  if (url.searchParams.get('error')) return back('note=canceled');
  try {
    const next = await completeLink(env, locals.user, code, state, url.origin);
    return redirect(next + (next.includes('?') ? '&' : '?') + 'discord=connected', 303);
  } catch (e) { return back('note=' + say(e, 'Something went wrong. Tap Connect again.')); }
};
