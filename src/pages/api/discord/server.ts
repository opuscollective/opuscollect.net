import type { APIRoute } from 'astro';
import { serverAction } from '@/server/discord-ecosystem';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { action, ... }: one thing an admin does to the Opus Discord from /account/access/discord. Admins only, checked again here. */
export const POST: APIRoute = async ({ locals, request, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    if (locals.user.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
    return json(await serverAction(locals.runtime.env, locals.user, await readJson<Record<string, unknown>>(request, 2_000), url.origin));
  } catch (e) { return fail(e); }
};
