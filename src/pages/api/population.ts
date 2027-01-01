import type { APIRoute } from 'astro';
import { arrived, population } from '@/server/population';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** GET: Opus Population, worldwide and by city (src/server/population.ts). Members only: the private gate answers everyone else. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await population(locals.runtime.env));
  } catch (e) { return fail(e); }
};
/** POST: this member has been welcomed, and is not welcomed again. */
export const POST: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    await arrived(locals.runtime.env, locals.user.id);
    return json({ ok: true });
  } catch (e) { return fail(e); }
};
