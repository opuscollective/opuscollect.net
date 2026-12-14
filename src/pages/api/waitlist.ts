import type { APIRoute } from 'astro';
import { onRequestPost } from '@/server/legacy/waitlist.js';
import { limit } from '@/server/ratelimit';
import { clientIp, fail } from '@/server/util';

export const prerender = false;

/**
 * Waitlist signups: the "I don't have an invitation" form on /sign-up, which visitors use while Opus is private, so
 * the private gate lets it through (src/lib/private-access.ts). Saved to KV, then sent to Kit. Limited per address,
 * and the answer never says whether an email was already on the list.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  try { await limit(locals.runtime.env.DB, `waitlist:ip:${clientIp(request)}`, 10, 60 * 60_000); } catch (e) { return fail(e); }
  // A Worker's Request has a read-only `cf`, so the old handler gets a small stand-in instead of a changed request
  // (assigning to it threw, and every waitlist signup failed).
  const req = { headers: request.headers, json: () => request.json(), formData: () => request.formData(), cf: locals.runtime.cf };
  const ctx = locals.runtime.ctx;
  const res = await onRequestPost({ request: req as unknown as Request, env: locals.runtime.env, waitUntil: ctx ? (p: Promise<unknown>) => ctx.waitUntil(p) : undefined });
  if (!res.ok) return res;
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
};
