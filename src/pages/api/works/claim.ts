import type { APIRoute } from 'astro';
import { claimCredit } from '@/server/credits';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { id, roles, songs?, detail?, remove? }: a member says they worked on a published work. On somebody else's it waits for the owner's yes. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson<Record<string, unknown>>(request);
    return json(await claimCredit(locals.runtime.env, locals.user, String(body.id ?? ''), body));
  } catch (e) { return fail(e); }
};
