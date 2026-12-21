import type { APIRoute } from 'astro';
import { displayMeta, getReleaseMeta } from '@/server/release-meta';
import { getVisibleRelease } from '@/server/releases';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET: a release's track list for the profile's Featured block (opened in place, without leaving the profile).
 * The tracks on Opus, with lengths and explicit marks from the imported details when a source has them; with no
 * tracks on Opus the imported list stands in, exactly as on `/r/<id>`. Published releases only (a draft is its owner's).
 */
export const GET: APIRoute = async ({ locals, params }) => {
  try {
    const env = locals.runtime.env;
    const found = await getVisibleRelease(env.DB, String(params.id ?? ''), locals.user?.id ?? null);
    if (!found || (found.release.status !== 'published' && !found.isOwner)) throw new HttpError(404, 'Release not found.');
    const r = found.release;
    // The stored details only: a slow source never holds this answer (the release page refreshes them).
    const job = getReleaseMeta(env, r.id, r.links).catch(() => null);
    locals.runtime.ctx?.waitUntil?.(job);
    const doc = await Promise.race([job, new Promise<null>((ok) => setTimeout(() => ok(null), 1500))]);
    const meta = doc ? displayMeta(doc) : null;
    const find = (pos: number, title: string) => meta?.tracks.find((t) => t.n === pos && t.disc <= 1 && t.title.toLowerCase().startsWith(title.toLowerCase().slice(0, 12))) ?? meta?.tracks.find((t) => t.title.toLowerCase() === title.toLowerCase());
    const tracks = r.tracks.length > 0
      ? r.tracks.map((t) => { const m = find(t.position, t.title); return { n: t.position, title: t.title, ms: m?.ms ?? 0, explicit: !!m?.explicit }; })
      : (meta?.tracks ?? []).map((t) => ({ n: t.n, title: t.title, ms: t.ms, explicit: !!t.explicit }));
    return json({ tracks }, { headers: { 'Cache-Control': 'private, max-age=300' } });
  } catch (e) { return fail(e); }
};
