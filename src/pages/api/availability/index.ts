import type { APIRoute } from 'astro';
import { getAvailability, saveAvailability } from '@/server/availability';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** GET: the member's own availability document. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ availability: await getAvailability(locals.runtime.env, locals.user.id) });
  } catch (e) { return fail(e); }
};

/** POST { ...Availability }: validates, clamps and saves. Returns what was kept. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ availability: await saveAvailability(locals.runtime.env, locals.user.id, await readJson(request)) });
  } catch (e) { return fail(e); }
};
