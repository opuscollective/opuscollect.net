import type { APIRoute } from 'astro';
import { mine, patchIdentity, readIdentity, resetLook } from '@/server/identity';
import { getMyProfile } from '@/server/profiles';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;
const own = { headers: { 'cache-control': 'private, no-store' } };

/** GET: the signed-in member's own facts and settings, for their editor. Never anyone else's. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, p = await getMyProfile(env.DB, locals.user.id);
    if (!p) throw new HttpError(404, 'Set up your profile first.');
    return json({ profile: p, identity: mine(await readIdentity(env, p)) }, own);
  } catch (e) { return fail(e); }
};

/** POST: autosave. Only what is sent changes; the answer is what is now stored. `{ reset: 'look' }` restores the default look. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson<Record<string, unknown>>(request);
    return json(body?.reset === 'look' ? await resetLook(locals.runtime.env, locals.user) : await patchIdentity(locals.runtime.env, locals.user, body), own);
  } catch (e) { return fail(e); }
};
