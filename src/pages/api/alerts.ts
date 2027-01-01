import type { APIRoute } from 'astro';
import { alertPrefs, savePrefs } from '@/server/alerts';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;
const PRIVATE = { headers: { 'cache-control': 'private, no-store' } };

/** GET /api/alerts[?about=<handle>]: what the member wants to hear, by default and about one connection. Only ever their own choices. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in first.');
    return json(await alertPrefs(locals.runtime.env, locals.user, (url.searchParams.get('about') ?? '').slice(0, 60)), PRIVATE);
  } catch (e) { return fail(e); }
};
/** POST { about?: handle, set: { <kind>: true | false | null } }. Null = back to their defaults. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in first.');
    await savePrefs(locals.runtime.env, locals.user, await readJson<{ about?: unknown; set?: unknown }>(request));
    return json({ ok: true }, PRIVATE);
  } catch (e) { return fail(e); }
};
