import type { APIRoute } from 'astro';
import { uploadFile } from '@/server/demos';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** POST: upload one audio file. The body is the file; role, kind, label, note, ms and peaks travel in the address. */
export const POST: APIRoute = async ({ locals, params, request, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await uploadFile(locals.runtime.env, locals.user, params.id ?? '', url, request));
  } catch (e) { return fail(e); }
};
