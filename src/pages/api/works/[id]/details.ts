import type { APIRoute } from 'astro';
import { displayMeta, getReleaseMeta, saveManual } from '@/server/release-meta';
import { adoptTracks, getVisibleRelease } from '@/server/releases';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

async function load(locals: App.Locals, id: string) {
  const env = locals.runtime.env;
  const found = await getVisibleRelease(env.DB, id, locals.user?.id ?? null);
  if (!found || (found.release.status !== 'published' && !found.isOwner)) throw new HttpError(404, 'Release not found.');
  return { env, found };
}

/** GET: the merged release details (published releases are public; a draft is the owner's). */
export const GET: APIRoute = async ({ locals, params }) => {
  try {
    const { env, found } = await load(locals, String(params.id ?? ''));
    return json(displayMeta(await getReleaseMeta(env, found.release.id, found.release.links)));
  } catch (e) { return fail(e); }
};

/** POST (owner): { adoptTracks: true } brings the source's tracklist onto Opus (once, when the release has none); { refresh: true } re-imports; { manual: { label, copyright, phonographic } } saves corrections ('' clears). */
export const POST: APIRoute = async ({ locals, params, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const { env, found } = await load(locals, String(params.id ?? ''));
    if (!found.isOwner) throw new HttpError(403, 'Only the owner can change release details.');
    const body = await readJson<{ refresh?: unknown; manual?: unknown; adoptTracks?: unknown }>(request);
    if (body.adoptTracks === true) {
      const tracks = displayMeta(await getReleaseMeta(env, found.release.id, found.release.links)).tracks.filter((t) => t.disc <= 1 || !t.disc).sort((a, b) => a.n - b.n);
      return json(await adoptTracks(env, locals.user, found.release.id, tracks.map((t) => t.title)));
    }
    if (body.manual && typeof body.manual === 'object') await saveManual(env, found.release.id, body.manual as Record<string, unknown>);
    return json(displayMeta(await getReleaseMeta(env, found.release.id, found.release.links, { refresh: body.refresh === true })));
  } catch (e) { return fail(e); }
};
