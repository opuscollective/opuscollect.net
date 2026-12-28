import type { APIRoute } from 'astro';
import { discordFace } from '@/lib/discord-gateway';

export const prerender = false;

/**
 * The picture of someone in a Session who has no Opus account. Discord's own address for it carries their Discord id,
 * so Opus fetches it and hands it on under a random one. Members only.
 */
export const GET: APIRoute = async ({ params, locals }) => {
  const none = () => new Response(null, { status: 404, headers: { 'cache-control': 'private, no-store' } });
  if (!locals.user || !/^[\w-]{8,40}$/.test(params.face ?? '')) return none();
  const p = await locals.runtime.env.DB.prepare('SELECT discord_id AS d, avatar FROM discord_people WHERE face = ?').bind(params.face).first<{ d: string; avatar: string | null }>().catch(() => null);
  const url = p && discordFace(p.d, p.avatar);
  const r = url ? await fetch(url, { signal: AbortSignal.timeout(5000) }).catch(() => null) : null;
  if (!r?.ok || !/^image\/(png|webp|jpeg|gif)$/.test(r.headers.get('content-type') ?? '')) return none();
  return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type')!, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=86400' } });
};
