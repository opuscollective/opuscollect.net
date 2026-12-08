import type { APIRoute } from 'astro';
import { PHOTOS_MAX, addGalleryImage, getMyProfile, listGallery, removeGalleryImage } from '@/server/profiles';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/**
 * The member's own photo portfolio (Bogo 2026-12-08: photographers upload straight into Opus).
 * GET lists · POST (image bytes) adds one · DELETE ?id= removes one. Photos live in R2 under the profile, metadata stripped.
 */
const mine = async (locals: App.Locals) => {
  if (!locals.user) throw new HttpError(401, 'Please sign in first.');
  const p = await getMyProfile(locals.runtime.env.DB, locals.user.id);
  if (!p) throw new HttpError(400, 'Set up your profile first.');
  return p;
};
export const GET: APIRoute = async ({ locals }) => {
  try { const p = await mine(locals); return json({ photos: await listGallery(locals.runtime.env.DB, p.id), max: PHOTOS_MAX }); } catch (e) { return fail(e); }
};
export const POST: APIRoute = async ({ locals, request }) => {
  try { const p = await mine(locals); return json({ photo: await addGalleryImage(locals.runtime.env, locals.user!, request, p, PHOTOS_MAX) }); } catch (e) { return fail(e); }
};
export const DELETE: APIRoute = async ({ locals, url }) => {
  try { const p = await mine(locals); await removeGalleryImage(locals.runtime.env, p, url.searchParams.get('id')); return json({ ok: true }); } catch (e) { return fail(e); }
};
