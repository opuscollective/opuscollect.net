import type { APIRoute } from 'astro';
import { personCard } from '@/server/person-card';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;
/** GET /api/people/<handle>: one person as this member may see them (src/server/person-card.ts). */
export const GET: APIRoute = async ({ locals, params }) => {
  try {
    if (!locals.user?.emailVerified) throw new HttpError(401, 'Sign in first.');
    const person = await personCard(locals.runtime.env, locals.user, String(params.handle ?? ''));
    if (!person) throw new HttpError(404, 'This profile isn’t available.');
    return json(person, { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
