import type { APIRoute } from 'astro';
import { quickCredit } from '@/server/releases';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { work, role }: put a found song on the member's profile with what they did on it. One tap, no verification. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await quickCredit(locals.runtime.env, locals.user, await readJson(request)));
  } catch (e) { return fail(e); }
};
