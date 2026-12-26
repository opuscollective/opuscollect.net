import type { APIRoute } from 'astro';
import { addShot } from '@/server/releases';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** POST the image bytes (JPEG or WebP, max 5 MB), ?w=&h= its size: one more picture on a work that isn't music. Order and removal go with the work's save. */
export const POST: APIRoute = async ({ locals, request, params, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ ok: true, ...(await addShot(locals.runtime.env, locals.user, params.id ?? '', request, { w: url.searchParams.get('w'), h: url.searchParams.get('h') })) });
  } catch (e) { return fail(e); }
};
