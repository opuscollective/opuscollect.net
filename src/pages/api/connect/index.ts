import type { APIRoute } from 'astro';
import { provider, spotifyArtistId } from '@/lib/connected';
import { artistLinkOn, assertCanDisconnect, removeLink, setArtist } from '@/server/connected';
import { spotifyArtist } from '@/server/spotify-catalog';
import { HttpError, fail, json, readJson } from '@/server/util';
import { limit } from '@/server/ratelimit';

export const prerender = false;

/**
 * POST { action: 'disconnect', provider } forgets a connected account (Discord keeps its own route, /api/discord/link).
 * POST { action: 'artist', link } links a Spotify artist page as the member's own, self-reported; { action: 'artist', link: '' } removes it.
 */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    const user = locals.user;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    const body = await readJson(request);
    if (body.action === 'disconnect') {
      const p = provider(body.provider);
      if (!p || p.id === 'discord') throw new HttpError(400, 'Choose an account to disconnect.');
      await assertCanDisconnect(env, user.id, p.id);
      await removeLink(env, user.id, p.id);
      return json({ ok: true });
    }
    if (body.action === 'artist') {
      if (typeof body.link === 'string' && !body.link.trim()) { await setArtist(env, user.id, null); return json({ ok: true, artist: null }); }
      if (!artistLinkOn(env)) throw new HttpError(503, 'Linking an artist page isn’t set up here.');
      const id = spotifyArtistId(body.link);
      if (!id) throw new HttpError(400, 'Paste the link to your artist page on Spotify (open.spotify.com/artist/…).', 'link');
      await limit(env.DB, `ca-artist:${user.id}`, 30, 3_600_000);
      const a = await spotifyArtist(env, id);
      if (!a) throw new HttpError(502, 'Spotify didn’t answer about that artist. Try again in a moment.', 'link');
      await setArtist(env, user.id, { provider: 'spotify', id: a.id, name: a.name, image: a.image });
      return json({ ok: true, artist: a });
    }
    throw new HttpError(400, 'Unknown action.');
  } catch (e) { return fail(e); }
};
