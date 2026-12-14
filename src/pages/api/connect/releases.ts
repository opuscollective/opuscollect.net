import type { APIRoute } from 'astro';
import { releaseToWork } from '@/lib/connected';
import { artistLinkOn, readConnections } from '@/server/connected';
import { artistReleases } from '@/server/spotify-catalog';
import { limit } from '@/server/ratelimit';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET: the albums and singles of the member's linked Spotify artist page, shaped like song search results, for
 * "Find my releases" on /works/add. A list to review, never a credit: each one is added only by the member's own tap.
 */
export const GET: APIRoute = async ({ locals }) => {
  try {
    const user = locals.user;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    if (!artistLinkOn(env)) throw new HttpError(503, 'Spotify isn’t set up here.');
    const artist = (await readConnections(env, user.id)).artist;
    if (!artist) throw new HttpError(404, 'Link your artist page in Connected accounts first.');
    await limit(env.DB, `ca-releases:${user.id}`, 30, 3_600_000);
    const list = await artistReleases(env, artist.id);
    if (!list) throw new HttpError(502, 'Spotify didn’t answer.');
    return json({ artist: artist.name, releases: list.map((r) => releaseToWork(r, artist.name)) });
  } catch (e) { return fail(e); }
};
