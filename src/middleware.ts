import { defineMiddleware } from 'astro:middleware';
import { readSession } from './server/session';
import { trackDaily } from './server/track';

/**
 * Loads the signed-in member (if any) for server-rendered pages and API routes,
 * and adds security headers to every dynamic response.
 */
export const onRequest = defineMiddleware(async (ctx, next) => {
  ctx.locals.user = null;
  if (ctx.isPrerendered) return next();

  const env = ctx.locals.runtime?.env;
  if (env?.DB) {
    try { ctx.locals.user = await readSession(env.DB, ctx.cookies); } catch (e) { console.error('session', e); }
  }

  // State-changing API calls must come from our own pages (defence in depth alongside SameSite cookies).
  if (ctx.url.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(ctx.request.method)) {
    const origin = ctx.request.headers.get('origin');
    if (origin && origin !== ctx.url.origin) {
      return new Response(JSON.stringify({ error: 'Cross-site request blocked.' }), { status: 403, headers: { 'content-type': 'application/json' } });
    }
  }

  // "Do they return?" One row per member per day, on a page view only; a cookie keeps it to one database write a day.
  const user = ctx.locals.user;
  if (user && env && ctx.request.method === 'GET' && !ctx.url.pathname.startsWith('/api/') && !ctx.url.pathname.startsWith('/media/')) {
    const day = String(Math.floor(Date.now() / 86_400_000));
    if (ctx.cookies.get('opus_day')?.value !== day) {
      ctx.cookies.set('opus_day', day, { path: '/', httpOnly: true, sameSite: 'lax', secure: ctx.url.protocol === 'https:', maxAge: 86_400 });
      await trackDaily(env, user.id, 'came_back');
    }
  }

  const res = await next();
  res.headers.set('x-content-type-options', 'nosniff');
  if (!res.headers.has('referrer-policy')) res.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  res.headers.set('x-frame-options', 'DENY');
  res.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=(self)');
  if (!res.headers.has('cache-control')) res.headers.set('cache-control', 'private, no-store');
  return res;
});
