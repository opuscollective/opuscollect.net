import type { APIRoute } from 'astro';
import { serveDemoAudio, uploadDemoAudio } from '@/server/demos';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** A demo's private file. GET plays it (members only). PUT is the owner's upload; the request body is the file. */
export const GET: APIRoute = async ({ locals, params, request }) => serveDemoAudio(locals.runtime.env, locals.user, params.id ?? '', request);

export const PUT: APIRoute = async ({ locals, params, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await uploadDemoAudio(locals.runtime.env, locals.user, params.id ?? '', request));
  } catch (e) { return fail(e); }
};
