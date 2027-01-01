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
const OPEN_PAGES = new Set(['/', '/sign-in', '/sign-up', '/sign-up/spotify', '/forgot-password', '/reset-password', '/verify-email', '/404', '/legal', '/legal/privacy', '/legal/terms', '/legal/content', '/robots.txt', '/sitemap.xml', '/favicon.ico', '/site.webmanifest', '/look.css']);
const OPEN_PREFIXES = ['/invite/', '/_astro/', '/fonts/', '/icons/', '/images/earth/', '/data/earth/', '/images/og/', '/.well-known/'];
/** A member's private calendar feed: the unguessable token in the address is the credential (src/server/calendar.ts). */
const CALENDAR_FEED = /^\/calendar\/[\w-]{20,64}\.ics$/;
const OPEN_FILES = new Set(['/images/oc-logo.png', '/data/countries-110m.json']);

/**
 * APIs a visitor needs: signing up, in and back in, the invitation check, Discord sign-in (login, and `linked`, where
 * Discord sends them back; it checks its own one-time state), Continue with Spotify (login, return, and the email
 * step `finish`, each checking its own one-time state or ticket), the waitlist ("I don't have an invitation" on /sign-up,
 * rate limited), the Opus bot's commands (every call is refused unless Discord signed it), the Stripe webhook
 * (signed by Stripe, payments off), and browser error notes from the open pages. Each still checks its own rules.
 */
const OPEN_API_PREFIXES = ['/api/auth/'];
const OPEN_API = new Set(['/api/access', '/api/waitlist', '/api/discord/login', '/api/discord/linked', '/api/discord/interactions', '/api/connect/spotify/login', '/api/connect/spotify/return', '/api/connect/spotify/finish', '/api/pay/webhook', '/api/help']);

/**
 * Design previews (the motion playground): open without signing in on preview and local builds only, so Bogo can
 * open one on his phone. They hold sample content and read no member data. On production they are never open here,
 * and the page itself answers 404.
 */
// The profile exploration also reads a YouTube still and title through Opus (public YouTube data by a checked id, nothing of a member's).
const LAB_PAGES = new Set(['/lab/motion', '/lab/player', '/lab/profile', '/lab/profile-top', '/lab/materials', '/lab/sign-in', '/lab/glass', '/lab/identity', '/lab/identity/frame', '/lab/sidebar', '/lab/name', '/lab/interactions', '/lab/sessions', '/lab/clock', '/lab/join', '/lab/collective', '/lab/interactions/stage', '/lab/identity/look.css', '/api/highlights/thumb', '/api/highlights/lookup', '/lab/world', '/lab/type', '/lab/people', '/lab/posts']);
export function labOpen(rawPath: string, method: string, siteEnv: string | undefined): boolean {
  if ((siteEnv !== 'preview' && siteEnv !== 'development') || (method !== 'GET' && method !== 'HEAD')) return false;
  const p = normalisePath(rawPath);
  // The playground's example pictures are the site's own placeholder photographs and covers, so they open with it.
  // The landmark playground draws World's own globe: its outline and its satellite picture, which hold nothing of a member's.
  // The joining walk-through searches the bundled list of towns (GeoNames), which is public.
  return LAB_PAGES.has(p) || /^\/lab\/as\/[\w-]{20,60}$/.test(p) || /^\/data\/geo\/[^/]+\.txt$/.test(p) || p === '/data/countries-50m.json' || /^\/data\/ground\/[\w-]+\.json$/.test(p) || /^\/images\/earth\/(?:day|night)-mercator-(?:2048|4096)\.webp$/.test(p) || /^\/images\/(?:placeholders\/(?:people\/)?)?[a-z0-9-]+\.(?:jpg|png|webp)$/.test(p);
}

import { RESERVED, USERNAME_RE } from '../server/usernames.ts';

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

/** What a signed-out request may reach when PUBLIC_PROFILE_LINKS is on (the flag is a parameter so the rules test in both states). */
export type PublicProfileRequest = { kind: 'profile'; handle: string } | { kind: 'media'; table: 'profiles' | 'releases'; id: string; key: string };

/**
 * With `on` false, nothing. With it true: a GET or HEAD of exactly `/<handle>` (a username that could belong to a
 * member, never a reserved name), or of a profile photo or release artwork under /media. The caller still has to check
 * that the profile or release is published; every other address stays as classify() says.
 */
export function publicProfileRequest(rawPath: string, method: string, on: boolean): PublicProfileRequest | null {
  if (!on || (method !== 'GET' && method !== 'HEAD')) return null;
  const p = normalisePath(rawPath);
  if (p.startsWith('/media/')) {
    const m = /^\/media\/(p|r)\/([\w-]+)\/(photo|cover|gallery)-[\w-]+\.(jpg|webp)$/.exec(p);
    if (!m) return null;
    const key = p.slice('/media/'.length);
    if (m[1] === 'p') return { kind: 'media', table: 'profiles', id: m[2]!, key };
    return m[3] === 'cover' ? { kind: 'media', table: 'releases', id: m[2]!, key } : null;
  }
  const m = /^\/([^/]+)$/.exec(p);
  if (!m) return null;
  const h = m[1]!;
  if (!USERNAME_RE.test(h) || RESERVED.has(h)) return null;
  return { kind: 'profile', handle: h };
}

/** True for a sign-in `next` that is a profile-shaped address (any name that could be a member's: it says nothing about whether one exists). */
export function isProfileNext(next: string): boolean {
  const m = /^\/([^/?#]+)(?:[?#].*)?$/.exec(next);
  return !!m && USERNAME_RE.test(m[1]!) && !RESERVED.has(m[1]!);
}
