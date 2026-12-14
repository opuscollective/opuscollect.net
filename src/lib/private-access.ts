/**
 * Private early access: which addresses a visitor may open (pure rules, tests/private-access.test.ts).
 * The switch is PRIVATE_EARLY_ACCESS in features.ts; the Worker enforces it in src/server/private-gate.ts.
 *
 * Everything not listed here needs a signed-in member. Keep the list short: a new page is protected by default.
 */

/** The address search engines may index while Opus is private. Only the entrance. */
export const CANONICAL_HOST = 'opuscollect.net';
export const INDEXABLE = new Set(['/']);

/** Pages a visitor needs to get in, and the legal disclosures. */
const OPEN_PAGES = new Set(['/', '/sign-in', '/sign-up', '/sign-up/spotify', '/forgot-password', '/reset-password', '/verify-email', '/404', '/legal', '/legal/privacy', '/legal/terms', '/legal/content', '/robots.txt', '/sitemap.xml', '/favicon.ico', '/site.webmanifest']);
const OPEN_PREFIXES = ['/invite/', '/_astro/', '/fonts/', '/icons/', '/images/earth/', '/images/og/', '/.well-known/'];
/** A member's private calendar feed: the unguessable token in the address is the credential (src/server/calendar.ts). */
const CALENDAR_FEED = /^\/calendar\/[\w-]{20,64}\.ics$/;
const OPEN_FILES = new Set(['/images/oc-logo.png', '/data/countries-110m.json']);

/**
 * APIs a visitor needs: signing up, in and back in, the invitation check, Discord sign-in (login, and `linked`, where
 * Discord sends them back; it checks its own one-time state), Continue with Spotify (login, return, and the email
 * step `finish`, each checking its own one-time state or ticket), the Stripe webhook
 * (signed by Stripe, payments off), and browser error notes from the open pages. Each still checks its own rules.
 */
const OPEN_API_PREFIXES = ['/api/auth/'];
const OPEN_API = new Set(['/api/access', '/api/discord/login', '/api/discord/linked', '/api/connect/spotify/login', '/api/connect/spotify/return', '/api/connect/spotify/finish', '/api/pay/webhook', '/api/help']);

export type Gate = 'open' | 'page' | 'api' | 'media';

/** Normalise a path the way the router will see it: decoded once, no duplicate or trailing slash. */
export function normalisePath(raw: string): string {
  let p = raw;
  try { p = decodeURIComponent(raw); } catch { /* keep raw: a bad escape is never an open path */ }
  p = p.replace(/\/{2,}/g, '/');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p || '/';
}

/** What a request for this path needs while Opus is private. 'open' = anyone; otherwise a member, answered as a page, an API or media. */
export function classify(rawPath: string): Gate {
  const p = normalisePath(rawPath);
  // Never open: any path segment that tries to climb or hide (".." or a dot-segment), whatever it starts with.
  if (/(^|\/)\.\.?(\/|$)/.test(p)) return p.startsWith('/api/') ? 'api' : 'page';
  if (p.startsWith('/api/')) return OPEN_API.has(p) || OPEN_API_PREFIXES.some((x) => p.startsWith(x)) ? 'open' : 'api';
  if (p.startsWith('/media/')) return 'media';
  if (OPEN_PAGES.has(p) || OPEN_FILES.has(p) || CALENDAR_FEED.test(p) || OPEN_PREFIXES.some((x) => p.startsWith(x))) return 'open';
  return 'page';
}

/** Search engines index the entrance on the real domain only; every other response says noindex. */
export function indexable(host: string, rawPath: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, '');
  return (h === CANONICAL_HOST || h === 'www.' + CANONICAL_HOST) && INDEXABLE.has(normalisePath(rawPath));
}

/** Where a visitor goes after signing in: only a path on this site, never another host. */
export function safeNext(rawPath: string, search: string): string | null {
  const p = normalisePath(rawPath);
  if (p === '/' || !p.startsWith('/') || p.startsWith('//')) return null;
  const s = search.length < 300 ? search : '';
  return p + s;
}
