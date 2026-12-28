import type { APIRoute } from 'astro';
import { serverAction } from '@/server/discord-ecosystem';
import { saveScope } from '@/server/session-sync';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { action, ... }: one thing an admin does to the Opus Discord from /account/access/discord. Admins only, checked again here. */
export const POST: APIRoute = async ({ locals, request, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    if (locals.user.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
    const body = await readJson<Record<string, unknown>>(request, 8_000);
    // Which voice categories count as Sessions: kept on Opus, nothing in the server changes.
    if (body.action === 'scope') return json({ ok: true, ...(await saveScope(locals.runtime.env, locals.user, body.categories, body.skip)) });
    return json(await serverAction(locals.runtime.env, locals.user, body, url.origin));
  } catch (e) { return fail(e); }
};
