import type { APIRoute } from 'astro';
import { spotifyArtistId } from '@/lib/connected';
import { artistLinkOn } from '@/server/connected';
import { searchSpotifyArtists, spotifyArtist } from '@/server/spotify-catalog';
import { limit } from '@/server/ratelimit';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET ?q=: Spotify artist pages by name (or the one page a pasted link names), so a member picks their own instead of
 * hunting for its address. Read with the app's own token; nobody signs in to Spotify and the search is not kept.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const user = locals.user;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    if (!artistLinkOn(env)) throw new HttpError(503, 'Spotify isn’t set up here.');
    await limit(env.DB, `ca-artists:${user.id}`, 90, 3_600_000);
    const q = (url.searchParams.get('q') ?? '').slice(0, 300);
    const id = /spotify\.com|^spotify:/.test(q) ? spotifyArtistId(q) : null;
    if (id) { const a = await spotifyArtist(env, id); if (!a) throw new HttpError(502, 'Spotify didn’t answer.'); return json({ artists: [a] }); }
    const list = await searchSpotifyArtists(env, q);
    if (!list) throw new HttpError(502, 'Spotify didn’t answer.');
    return json({ artists: list });
  } catch (e) { return fail(e); }
};
