import type { APIRoute } from 'astro';
import { changeFile, deleteFile, serveFile } from '@/server/demos';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** GET: play the file (inline), or download it with ?download=1. The permission is checked on every request. */
export const GET: APIRoute = async ({ locals, params, request, url }) =>
  serveFile(locals.runtime.env, locals.user, params.id ?? '', params.file ?? '', request, url.searchParams.get('download') === '1');

/** PATCH (owner): { downloadable } · { current: true } · { review: 'accepted' | 'changes' | 'new', note }. */
export const PATCH: APIRoute = async ({ locals, params, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await changeFile(locals.runtime.env, locals.user, params.id ?? '', params.file ?? '', await readJson(request, 4_000)));
  } catch (e) { return fail(e); }
};

export const DELETE: APIRoute = async ({ locals, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await deleteFile(locals.runtime.env, locals.user, params.id ?? '', params.file ?? ''));
  } catch (e) { return fail(e); }
};
