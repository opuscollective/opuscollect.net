import type { APIRoute } from 'astro';
import { createDemo, listPublicDemos } from '@/server/demos';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST: make a Demo (private unless asked). Its first file follows at /api/demos/<id>/files. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await createDemo(locals.runtime.env, locals.user, await readJson(request)));
  } catch (e) { return fail(e); }
};

/** GET ?need=<key>: public Demos still looking for people. Members only. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ demos: await listPublicDemos(locals.runtime.env.DB, locals.user, { need: url.searchParams.get('need') ?? '' }) });
  } catch (e) { return fail(e); }
};
