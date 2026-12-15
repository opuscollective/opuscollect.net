/**
 * Spotify's public catalogue for a linked artist page, read with the app's own token (client credentials, the same
 * one song search uses: `spotifyToken` in works-lookup.ts). No member's Spotify sign-in is involved.
 *  - Get Artist: name and picture, to show "Linked artist" (followers and popularity are not shown, and on the
 *    Personal tier Spotify no longer returns them).
 *  - Get Artist's Albums: albums and singles for "Find my releases" on /works/add, a review list the member adds from.
 * Everything here fails quietly (null / []): Spotify being slow or refusing never breaks a page.
 */
import { SPOTIFY_ID, parseArtistAlbums, parseArtistSearch, type ArtistHit, type ArtistRelease } from '@/lib/connected';
import { spotifyOn, spotifyToken } from './works-lookup';

const API = 'https://api.spotify.com/v1';

async function get(env: Env, path: string): Promise<unknown> {
  if (!spotifyOn(env)) return null;
  for (const fresh of [false, true]) {
    const t = await spotifyToken(env, fresh).catch(() => ({ tok: '', why: '' }));
    if (!t.tok) return null;
    const r = await fetch(API + path, { headers: { authorization: `Bearer ${t.tok}` }, signal: AbortSignal.timeout(6000) }).catch(() => null);
    if (r?.ok) return r.json().catch(() => null);
    if (r?.status !== 401) { console.warn('spotify catalogue', r?.status ?? 'no answer'); return null; }
  }
  return null;
}

export interface SpotifyArtist { id: string; name: string; image: string | null; url: string }
export async function spotifyArtist(env: Env, id: string): Promise<SpotifyArtist | null> {
  if (!SPOTIFY_ID.test(id)) return null;
  const a = (await get(env, `/artists/${id}`)) as { id?: unknown; name?: unknown; images?: { url?: unknown; width?: unknown }[] } | null;
  if (!a || a.id !== id || typeof a.name !== 'string' || !a.name.trim()) return null;
  const imgs = Array.isArray(a.images) ? a.images.filter((i) => typeof i?.url === 'string' && /^https:\/\/i\.scdn\.co\//.test(i.url as string)) : [];
  const pick = imgs.find((i) => Number(i.width) <= 320 && Number(i.width) >= 160) ?? imgs[0];
  return { id, name: a.name.trim().slice(0, 120), image: pick ? String(pick.url) : null, url: `https://open.spotify.com/artist/${id}` };
}

/** Up to 30 albums and singles, newest first. `null` = Spotify did not answer (the page says so); [] = none. */
export async function artistReleases(env: Env, id: string): Promise<ArtistRelease[] | null> {
  if (!SPOTIFY_ID.test(id)) return [];
  const out: ArtistRelease[] = [];
  for (let offset = 0; offset < 30; offset += 10) {
    const page = await get(env, `/artists/${id}/albums?include_groups=album,single&limit=10&offset=${offset}`);
    if (!page) return offset ? out : null;
    const got = parseArtistAlbums(page);
    out.push(...got);
    if (got.length < 10 || !(page as { next?: unknown }).next) break;
  }
  const seen = new Set<string>();
  return out.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true))).sort((a, b) => b.date.localeCompare(a.date));
}

/** Artist pages by name, for a member finding their own. `null` = Spotify did not answer. */
export async function searchSpotifyArtists(env: Env, q: string): Promise<ArtistHit[] | null> {
  const term = q.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (term.length < 2) return [];
  const d = await get(env, `/search?type=artist&limit=8&q=${encodeURIComponent(term)}`);
  return d ? parseArtistSearch(d) : null;
}
