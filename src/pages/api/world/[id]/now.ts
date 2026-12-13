import type { APIRoute } from 'astro';
import { worldNow, NO_NOW } from '@/server/world-now';
import { fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET /api/world/:id/now → what this member is doing now, for the signed-in viewer: their live public Session
 * (Opus Presence), their public Demos (playable, current version only) and their services. Private, never cached:
 * it changes the moment a Session starts or ends, and Demos are for confirmed members only.
 */
export const GET: APIRoute = async ({ locals, params }) => {
  try {
    const headers = { 'cache-control': 'private, no-store' };
    if (!locals.user) return json(NO_NOW, { headers });
    return json(await worldNow(locals.runtime.env, params.id ?? '', locals.user), { headers });
  } catch (e) { return fail(e); }
};
