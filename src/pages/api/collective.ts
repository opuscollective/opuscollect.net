import type { APIRoute } from 'astro';
import { collectiveFacts } from '@/server/collective';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** GET: the Collective's real numbers, for its landmark on the map. Members only; counts, never a person. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in first.');
    return json(await collectiveFacts(locals.runtime.env), { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
