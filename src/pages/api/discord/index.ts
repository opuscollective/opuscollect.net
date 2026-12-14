import type { APIRoute } from 'astro';
import { actOnServer, connectUrl, myServers } from '@/server/discord';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** GET: the member's connected Discord servers. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ servers: await myServers(locals.runtime.env.DB, locals.user.id) });
  } catch (e) { return fail(e); }
};

/** POST { action: 'connect' } gives the Discord address to open; { action: 'disconnect' | 'place', id, where } changes one server. */
export const POST: APIRoute = async ({ locals, request, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    const body = await readJson(request);
    if (body.action === 'connect') return json({ url: await connectUrl(env, locals.user, url.origin) });
    return json(await actOnServer(env, locals.user, body.id, body.action, body.where));
  } catch (e) { return fail(e); }
};
