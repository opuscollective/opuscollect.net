import { MEMBER_LANDING } from '@/lib/features';
import { refusal } from '@/lib/connected';
import type { APIRoute } from 'astro';
import { ctxFrom } from '@/server/auth';
import { BROWSER_COOKIE, PENDING_COOKIE, handleReturn } from '@/server/spotify-connect';
import { createSession } from '@/server/session';

export const prerender = false;

/**
 * Spotify sends people back here, for both things it does on Opus: connecting (ends in Settings or where they were
 * headed) and Continue with Spotify (signs in an account it is connected to, or starts a new one at the email step).
 * A refusal on Spotify's screen, a stale link and every rule in src/lib/connected.ts end in one plain sentence.
 */
export const GET: APIRoute = async ({ locals, url, redirect, cookies, request }) => {
  const env = locals.runtime.env, me = locals.user?.id ?? null;
  const ctx = ctxFrom(env, cookies, request);
  const browser = cookies.get(BROWSER_COOKIE)?.value ?? '';
  cookies.delete(BROWSER_COOKIE, { path: '/api/connect' });
  const note = (path: string, text: string) => redirect(path + (path.includes('?') ? '&' : '?') + 'note=' + encodeURIComponent(text), 303);
  try {
    const r = await handleReturn(env, { code: url.searchParams.get('code') ?? '', state: url.searchParams.get('state') ?? '', error: url.searchParams.get('error') ?? '', origin: url.origin, browser, me, meConfirmed: !!locals.user?.emailConfirmed });
    switch (r.kind) {
      case 'refuse': {
        const where = r.mode === 'link' && me ? '/account/connected' : r.reason === 'consent' ? '/sign-up' : '/sign-in';
        return note(where, refusal(r.reason));
      }
      case 'linked': return redirect(r.next + (r.next.includes('?') ? '&' : '?') + 'spotify=connected', 303);
      case 'create':
        cookies.set(PENDING_COOKIE, r.ticket, { path: '/', httpOnly: true, sameSite: 'lax', secure: ctx.secure, maxAge: 900 });
        return redirect('/sign-up/spotify', 303);
      case 'signin': {
        if (r.userId !== me) await createSession(env.DB, cookies, r.userId, request.headers.get('user-agent'), ctx.secure);
        const has = await env.DB.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' LIMIT 1").bind(r.userId).first().catch(() => null);
        return redirect(r.next || (has ? MEMBER_LANDING : '/start'), 303);
      }
    }
  } catch (e) {
    console.error('spotify return', e instanceof Error ? e.message : 'error');
    return note(me ? '/account/connected' : '/sign-in', 'Something went wrong with Spotify. Try again.');
  }
};
