/**
 * Private early access, enforced in the Worker before Astro or the static files see the request (src/worker.ts).
 * Static (prerendered) pages never pass through Astro's middleware, so this is the one place every address is
 * checked: pages, APIs, media, and prerendered pages alike, on every hostname the Worker answers (the real domain,
 * workers.dev, preview builds). Rules: src/lib/private-access.ts. Switch: PRIVATE_EARLY_ACCESS (features.ts).
 *
 * A request passes only with a live session in the database (the cookie alone proves nothing) whose member's
 * access has not been ended (src/server/revoke.ts). Everyone else gets the same answer whether or not the
 * address exists, so nothing can be learned by guessing: pages go to sign-in, APIs get 401, media gets 404.
 */
import { PRIVATE_EARLY_ACCESS, PUBLIC_PROFILE_LINKS } from '@/lib/features';
import { classify, indexable, labOpen, publicProfileRequest, safeNext } from '@/lib/private-access';
import { COOKIE, HINT } from './session';
import { isRevoked } from './revoke';
import { sha256 } from './util';

const NOINDEX = 'noindex, nofollow, noarchive';

function cookieValue(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}

/** The member id behind this request's session cookie, if the session is live and their access stands. */
export async function memberOf(request: Request, env: Env): Promise<string | null> {
  const token = cookieValue(request.headers.get('cookie'), COOKIE);
  if (!token || token.length > 100 || !env.DB) return null;
  const id = await sha256(token);
  // In: a live session whose account came through an invitation, or whose email is confirmed. An admin address
  // can make an account without an invitation (access.ts), so until that address is confirmed it opens nothing.
  type Row = { user_id: string; expires_at: number; ok: number };
  const row = await env.DB.prepare(`SELECT s.user_id, s.expires_at,
      (u.email_verified_at IS NOT NULL OR EXISTS (SELECT 1 FROM access_uses a WHERE a.user_id = u.id)) AS ok
      FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`).bind(id).first<Row>()
    // A database without migration 0030 has no access_uses: then only confirmed accounts are in.
    .catch(() => env.DB.prepare(`SELECT s.user_id, s.expires_at, (u.email_verified_at IS NOT NULL) AS ok
      FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`).bind(id).first<Row>())
    .catch(() => null);
  if (!row || row.expires_at < Date.now() || !row.ok) return null;
  if (await isRevoked(env, row.user_id)) return null;
  return row.user_id;
}

/**
 * Whether a signed-in account gets past the gate. False for an account that is neither confirmed nor invited (an
 * admin address before its code, or an account made before invitations): the sign-in and sign-up pages then ask
 * for the email code instead of sending them on into the app, which the gate would bounce straight back (a loop).
 */
export async function passesGate(request: Request, env: Env): Promise<boolean> {
  return !PRIVATE_EARLY_ACCESS || !!(await memberOf(request, env));
}

function denied(kind: 'page' | 'api' | 'media', url: URL): Response {
  const headers = new Headers({ 'cache-control': 'private, no-store', 'x-robots-tag': NOINDEX, vary: 'cookie' });
  // A stale "signed in" hint would show member chrome on the open pages; clear it with the denial.
  headers.append('set-cookie', `${HINT}=; Path=/; Max-Age=0; SameSite=Lax`);
  if (kind === 'api') {
    headers.set('content-type', 'application/json');
    return new Response(JSON.stringify({ error: 'Please sign in first.' }), { status: 401, headers });
  }
  if (kind === 'media') return new Response('Not found', { status: 404, headers });
  const next = safeNext(url.pathname, url.search);
  headers.set('location', next ? `/sign-in?next=${encodeURIComponent(next)}` : '/sign-in');
  return new Response(null, { status: 302, headers });
}

/** Null = let the request through. A Response = the visitor's answer. */
export async function privateGate(request: Request, env: Env): Promise<Response | null> {
  if (!PRIVATE_EARLY_ACCESS) return null;
  const url = new URL(request.url);
  const kind = classify(url.pathname);
  if (kind === 'open') return null;
  if (labOpen(url.pathname, request.method, env.SITE_ENV)) return null;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'x-robots-tag': NOINDEX } });
  if (await memberOf(request, env)) return null;
  if (await publicProfileOk(request, env, url)) return null;
  return denied(kind, url);
}

/**
 * PUBLIC_PROFILE_LINKS: a signed-out GET of a published profile page, or of the pictures it draws. Anything else, or any
 * miss, is denied like today. The owner must be in, by the same rule as memberOf (a confirmed email or an invitation
 * used) and not revoked, so an unpublished, revoked, unconfirmed or unknown handle all get the same sign-in redirect.
 */
async function publicProfileOk(request: Request, env: Env, url: URL): Promise<boolean> {
  const want = publicProfileRequest(url.pathname, request.method, PUBLIC_PROFILE_LINKS);
  if (!want || !env.DB) return false;
  try {
    // A profile's pictures are found by its id in the key; a release's artwork by the exact key, which is how the page reads it.
    const [from, bind] = want.kind === 'profile'
      ? ["profiles x WHERE x.handle = ? AND x.kind = 'musician' AND x.status = 'published'", want.handle]
      : want.table === 'profiles'
        ? ["profiles x WHERE x.id = ? AND x.kind = 'musician' AND x.status = 'published'", want.id]
        : ["releases x WHERE x.cover_key = ? AND x.status = 'published'", want.key];
    const sql = (invites: boolean) => `SELECT x.owner_user_id AS owner FROM ${from} AND EXISTS (SELECT 1 FROM users u WHERE u.id = x.owner_user_id
      AND (u.email_verified_at IS NOT NULL${invites ? ' OR EXISTS (SELECT 1 FROM access_uses a WHERE a.user_id = u.id)' : ''})) LIMIT 1`;
    // A database without migration 0030 has no access_uses: then only confirmed owners count (as in memberOf).
    const row = await env.DB.prepare(sql(true)).bind(bind).first<{ owner: string }>()
      .catch(() => env.DB.prepare(sql(false)).bind(bind).first<{ owner: string }>());
    if (!row?.owner) return false;
    return !(await isRevoked(env, row.owner));
  } catch { return false; }
}

/**
 * Headers every response leaves with: noindex on everything but the entrance on the real domain, and members'
 * pages never stored by a shared cache.
 */
export function finish(request: Request, res: Response): Response {
  const url = new URL(request.url);
  const open = indexable(url.host, url.pathname);
  const kind = classify(url.pathname);
  const isAsset = /^\/(_astro|fonts|icons|images)\//.test(url.pathname);
  if (open && !PRIVATE_EARLY_ACCESS) return res;
  const out = new Response(res.body, res);
  if (!open && !isAsset) out.headers.set('x-robots-tag', NOINDEX);
  // World's satellite pictures (public ESA data, nothing of a member's) change only when they are made again.
  if (res.status === 200 && /^\/data\/earth\/[\d/]+\.avif$/.test(url.pathname)) out.headers.set('cache-control', 'public, max-age=2592000');
  if (PRIVATE_EARLY_ACCESS && kind !== 'open') {
    out.headers.set('cache-control', 'private, no-store');
    out.headers.append('vary', 'cookie');
  }
  return out;
}
