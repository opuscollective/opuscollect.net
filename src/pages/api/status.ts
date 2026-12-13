import type { APIRoute } from 'astro';
import { liveStatus, myStatus, saveStatus } from '@/server/status';
import { getMyProfile } from '@/server/profiles';
import { fail, json, readJson, HttpError } from '@/server/util';

export const prerender = false;

const mine = async (env: Env, userId: string) => {
  const p = await getMyProfile(env.DB, userId);
  return p && p.status === 'published' ? p.id : null;
};

/** GET: who is online, today's notes, which studios are open. Also the heartbeat: a signed-in call marks them seen. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const env = locals.runtime.env;
    const all = await liveStatus(env);
    // What members are creating is for members: a visitor never sees Session names or who is in them.
    const live = locals.user ? all : { ...all, creating: {} };
    if (!locals.user || !url.searchParams.has('me')) return json(live);
    return json({ ...live, me: await myStatus(env, locals.user.id, await mine(env, locals.user.id)) });
  } catch (e) { return fail(e); }
};

/** POST { note?, showOnline?, showActivity? }: the member's own status. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in first.');
    const env = locals.runtime.env;
    return json({ me: await saveStatus(env, locals.user.id, await mine(env, locals.user.id), await readJson(request)) });
  } catch (e) { return fail(e); }
};
