import type { APIRoute } from 'astro';
import { suggestions } from '@/server/people';
import { fail, json } from '@/server/util';

export const prerender = false;

/** GET: people the signed-in member could connect with. Empty for visitors. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) return json({ people: [] });
    return json({ people: await suggestions(locals.runtime.env, locals.user.id) });
  } catch (e) { return fail(e); }
};
