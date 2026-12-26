import type { APIRoute } from 'astro';
import { saveMemberVisibility } from '@/server/identity';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST: who can find the member's page (Settings > Profile visibility). Publishing itself is /api/profile { publishOnly }. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson<Record<string, unknown>>(request);
    return json(await saveMemberVisibility(locals.runtime.env, locals.user, body));
  } catch (e) { return fail(e); }
};
