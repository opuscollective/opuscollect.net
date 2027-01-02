import { defineMiddleware } from 'astro:middleware';
import { readSession } from './server/session';
import { countsAsHere } from './lib/online';
import { trackDaily } from './server/track';
import { homeDay } from './lib/insights';
import { isRevoked } from './server/revoke';
import { parseAdminEmails, roleChange } from './lib/admin-role';
/** The example admin of a preview's example community (src/server/lab/community.ts): never on production. */
const labAdmin = (env: Env) => (env.ADMIN_EMAILS && (env.SITE_ENV === 'preview' || env.SITE_ENV === 'development') ? ' example-admin@example.invalid' : '');
import { EVENTS_ENABLED, MEMBER_LANDING } from './lib/features';
import { labOpen } from './lib/private-access';

/**
 * Loads the signed-in member (if any) for server-rendered pages and API routes,
 * and adds security headers to every dynamic response.
 */
export const onRequest = defineMiddleware(async (ctx, next) => {
  ctx.locals.user = null;
  if (ctx.isPrerendered) return next();

  // Events are off (Bogo 2026-12-24): their pages lead home and their API takes nothing. The plain list still answers
  // (with nothing), so pages that ask for a city's events keep working.
  if (!EVENTS_ENABLED) {
    const p = ctx.url.pathname;
    // Future is a calendar of events first, so it goes with them (it was already unlinked).
    if (p === '/events' || p.startsWith('/events/') || p === '/future') return ctx.redirect(MEMBER_LANDING, 302);
    if ((p === '/api/events' && ctx.request.method !== 'GET') || p.startsWith('/api/events/')) {
      return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404, headers: { 'content-type': 'application/json' } });
    }
  }

  const env = ctx.locals.runtime?.env;
  if (env?.DB) {
    try { ctx.locals.user = await readSession(env.DB, ctx.cookies, countsAsHere(ctx.request.method, ctx.url)); } catch (e) { console.error('session', e); }
    // A member whose access an admin ended (src/server/revoke.ts) is a visitor everywhere, on every route.
    if (ctx.locals.user && await isRevoked(env, ctx.locals.user.id)) {
      await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(ctx.locals.user.id).run().catch(() => {});
      ctx.cookies.delete('opus_session', { path: '/' });
      ctx.cookies.delete('opus_in', { path: '/' });
      ctx.locals.user = null;
    }
    // ADMIN_EMAILS is the one list of admins, checked on every request: an address taken off it stops being an admin
    // here and in the database (chat moderation and moderator emails read the column), and a listed, confirmed one becomes one.
    const u = ctx.locals.user;
    const change = u ? roleChange(u.role, u.email, u.emailConfirmed, parseAdminEmails(env.ADMIN_EMAILS + labAdmin(env))) : null;
    if (u && change) {
      u.role = change;
      await env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(change, u.id).run().catch((e) => console.error('role sync', e));
    }
  }

  // State-changing API calls must come from our own pages (defence in depth alongside SameSite cookies).
  if (ctx.url.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(ctx.request.method)) {
    const origin = ctx.request.headers.get('origin');
    // Browsers send Origin on every cross-site write; where one arrives without it, the browser's own
    // Sec-Fetch-Site says where the request came from. A request with neither is not from a page (a script or a
    // webhook), carries no member's cookies by itself (they are SameSite=Lax), and is judged by its own credentials.
    const site = ctx.request.headers.get('sec-fetch-site');
    if ((origin && origin !== ctx.url.origin) || (!origin && site && site !== 'same-origin' && site !== 'none')) {
      return new Response(JSON.stringify({ error: 'Cross-site request blocked.' }), { status: 403, headers: { 'content-type': 'application/json' } });
    }
  }

  // "Do they return?" One row per member per day, on a page view only; a cookie keeps it to one database write a day.
  const user = ctx.locals.user;
  if (user && env && ctx.request.method === 'GET' && !ctx.url.pathname.startsWith('/api/') && !ctx.url.pathname.startsWith('/media/') && ctx.url.pathname !== '/look.css') {
    // The day is Opus's home day (Central Time), the same day the dashboard counts in.
    const day = String(homeDay(Date.now()));
    if (ctx.cookies.get('opus_day')?.value !== day) {
      ctx.cookies.set('opus_day', day, { path: '/', httpOnly: true, sameSite: 'lax', secure: ctx.url.protocol === 'https:', maxAge: 86_400 });
      await trackDaily(env, user.id, 'came_back');
    }
  }

  const res = await next();
  res.headers.set('x-content-type-options', 'nosniff');
  if (!res.headers.has('referrer-policy')) res.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  // Nobody may frame Opus. Opus frames its own pages in three places, from this site only: a member's own profile inside
  // its editor's preview, and the screens of three playgrounds (previews and local builds).
  const framed = (ctx.routePattern === '/[handle]' && ctx.url.searchParams.get('embed') === '1')
    || ((ctx.url.pathname === '/lab/identity/frame' || ctx.url.pathname === '/lab/interactions/stage' || ctx.url.pathname === '/lab/home' || ctx.url.pathname === '/lab/connect') && labOpen(ctx.url.pathname, ctx.request.method, env?.SITE_ENV));
  res.headers.set('x-frame-options', framed ? 'SAMEORIGIN' : 'DENY');
  res.headers.set('permissions-policy', 'camera=(), microphone=(self), geolocation=(self)');
  if (!res.headers.has('cache-control')) res.headers.set('cache-control', 'private, no-store');
  return res;
});
