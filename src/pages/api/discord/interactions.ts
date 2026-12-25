import type { APIRoute } from 'astro';
import { answer } from '@/server/discord-interactions';
import { readCapped } from '@/server/util';

export const prerender = false;

/**
 * POST: a command or a button in the Opus Discord. Open to the internet because Discord calls it, and answered only
 * when Discord's signature over the exact bytes checks out (src/lib/discord-ecosystem.ts signedByDiscord).
 */
export const POST: APIRoute = async ({ request, locals, url }) => {
  const send = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  // Without a signature nothing is read at all.
  if (!request.headers.get('x-signature-ed25519') || !request.headers.get('x-signature-timestamp')) return send(401, { error: 'Not signed by Discord.' });
  let body: string;
  try { body = new TextDecoder().decode(await readCapped(request, 64_000, 'Too long.')); } catch { return send(413, { error: 'Too long.' }); }
  const ctx = locals.runtime.ctx;
  const r = await answer(locals.runtime.env, request, body, url.origin, (p) => ctx.waitUntil(p.catch((e: unknown) => console.error('discord later', e))));
  return send(r.status, r.body);
};
