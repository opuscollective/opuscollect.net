import type { APIRoute } from 'astro';
import { deleteArt, serveArt, uploadArt } from '@/server/demos';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** GET: the Demo's artwork, to whoever may listen (?k= for a private link). Everyone else gets the same 404 as no Demo. */
export const GET: APIRoute = async ({ locals, params, request }) => serveArt(locals.runtime.env, locals.user, params.id ?? '', request);

/** PUT (owner): the body is the square JPEG the browser prepared. */
export const PUT: APIRoute = async ({ locals, params, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await uploadArt(locals.runtime.env, locals.user, params.id ?? '', request));
  } catch (e) { return fail(e); }
};

export const DELETE: APIRoute = async ({ locals, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await deleteArt(locals.runtime.env, locals.user, params.id ?? ''));
  } catch (e) { return fail(e); }
};
