import type { APIRoute } from 'astro';
import { cleanPins } from '@/lib/quick-actions';
import { feedbackChoices, quickState, savePins } from '@/server/quick-actions';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

const PRIVATE = { headers: { 'cache-control': 'private, no-store' } };

/** GET /api/quick-actions: what this member can start, in their order. `?for=feedback`: their Sounds feedback can be asked for. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    if (url.searchParams.get('for') === 'feedback') return json({ sounds: await feedbackChoices(env, locals.user) }, PRIVATE);
    return json(await quickState(env, locals.user), PRIVATE);
  } catch (e) { return fail(e); }
};

/** POST /api/quick-actions { pins: [...] } saves the member's own order; { reset: true } goes back to where they started. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const b = await readJson<{ pins?: unknown; reset?: unknown }>(request, 2000);
    const pins = b.reset === true ? null : cleanPins(b.pins);
    if (b.reset !== true && !pins) throw new HttpError(400, 'Choose from the list.');
    return json(await savePins(locals.runtime.env, locals.user, pins), PRIVATE);
  } catch (e) { return fail(e); }
};
