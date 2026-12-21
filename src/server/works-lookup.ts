/**
 * Finding a work without typing it out.
 *
 * 1. Search inside Opus: Apple's public iTunes Search API (free, no key) returns title, artist, album,
 *    artwork, release date and genre for songs on Apple Music.
 * 2. Paste a link: Odesli (song.link, free without a key at low volume) turns a Spotify, Apple Music, YouTube,
 *    SoundCloud, Tidal... link into the song's title, artist, artwork and the same song on other platforms.
 * 3. Nothing found: the member fills it in by hand, exactly as before.
 *
 * Both services are called from the Worker, never the browser. Everything returned is a suggestion the member
 * reviews before adding. Parsers are pure so tests/works-lookup.test.ts can check them against sample responses.
 */

import { HttpError } from './util';
import { artworkHostOk, firstPreview, parseDeezer, parseItunes, parseItunesAlbums, parseSpotify, parseOdesli, parseOembed, pickPreview, type FoundWork } from './works-parse';
export type { FoundWork } from './works-parse';
export { artworkHostOk };

const UA = { 'user-agent': 'OpusCollective/1.0 (+https://opuscollect.net)' };
const httpsUrl = (v: unknown) => { try { const u = new URL(String(v)); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
const clean = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');

export const spotifyOn = (env: Env) => /^[0-9a-f]{32}$/i.test(env.SPOTIFY_CLIENT_ID ?? '') && !!env.SPOTIFY_CLIENT_SECRET;
/** The app's own token (client credentials: no member signs in to Spotify), kept in KV for just under its hour. */
export async function spotifyToken(env: Env, fresh = false): Promise<{ tok: string; why: string }> {
  if (!fresh) { const t = await env.WAITLIST.get('sp:tok').catch(() => null); if (t) return { tok: t, why: '' }; }
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body: 'grant_type=client_credentials', signal: AbortSignal.timeout(7000),
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + btoa(`${(env.SPOTIFY_CLIENT_ID ?? '').trim()}:${(env.SPOTIFY_CLIENT_SECRET ?? '').trim()}`) } }).catch(() => null);
  const d = (r?.ok ? await r.json().catch(() => null) : null) as { access_token?: string; expires_in?: number } | null;
  if (!d?.access_token) { console.warn('spotify token refused', r?.status ?? 'no answer'); return { tok: '', why: `Spotify refused the keys (${r?.status ?? 'no answer'})` }; }
  await env.WAITLIST.put('sp:tok', d.access_token, { expirationTtl: Math.max(60, (d.expires_in ?? 3600) - 300) }).catch(() => undefined);
  return { tok: d.access_token, why: '' };
}
/** `why` says in plain words what kept Spotify from answering ('' when it answered); the page shows it on previews. */
async function spotifySongs(env: Env, term: string): Promise<{ results: FoundWork[]; why: string }> {
  if (!env.SPOTIFY_CLIENT_ID && !env.SPOTIFY_CLIENT_SECRET) return { results: [], why: 'Spotify keys are not set on this build' };
  if (!env.SPOTIFY_CLIENT_ID) return { results: [], why: 'SPOTIFY_CLIENT_ID is not set on this build' };
  if (!env.SPOTIFY_CLIENT_SECRET) return { results: [], why: 'SPOTIFY_CLIENT_SECRET is not set on this build' };
  if (!spotifyOn(env)) return { results: [], why: 'SPOTIFY_CLIENT_ID is not a Spotify client id (32 letters and digits)' };
  let why = '';
  for (const fresh of [false, true]) {
    const t = await spotifyToken(env, fresh);
    if (!t.tok) return { results: [], why: t.why };
    const r = await fetch(`https://api.spotify.com/v1/search?type=track,album&limit=10&q=${encodeURIComponent(term)}`, { headers: { authorization: `Bearer ${t.tok}` }, signal: AbortSignal.timeout(7000) }).catch(() => null);
    if (r?.ok) return { results: parseSpotify(await r.json().catch(() => null)), why: '' };
    console.warn('spotify search refused', r?.status ?? 'no answer');
    why = `Spotify refused the search (${r?.status ?? 'no answer'})`;
    if (r?.status !== 401) break;
  }
  return { results: [], why };
}

export interface SongSearch { results: FoundWork[]; via: string[]; /** false = Apple refused the Worker: the page asks Apple from the browser. */ apple: boolean; /** Why Spotify gave nothing, previews only. */ spotifyNote?: string }
/**
 * Song suggestions from Spotify and Apple together (Bogo 2026-12-07: his mixtape is only on Spotify, other music only
 * on Apple): both are asked at once and the page merges and orders them (`rankFound`). `src: 'spotify'` asks Spotify
 * alone (the page does that once it is asking Apple from the browser), `src: 'deezer'` is the last stand-in. Apple
 * often refuses Cloudflare's shared addresses: that is `apple: false`, or a 502 when Spotify had nothing either.
 */
export async function searchSongs(q: string, src = 'all', env?: Env): Promise<SongSearch> {
  const term = clean(q, 100);
  if (term.length < 2) return { results: [], via: [], apple: true };
  if (src === 'deezer') {
    const r = await fetch(`https://api.deezer.com/search?limit=12&q=${encodeURIComponent(term)}`, { headers: UA, signal: AbortSignal.timeout(7000) }).catch(() => null);
    if (!r?.ok) throw new HttpError(502, 'Song search is unavailable right now. You can paste a link or enter it by hand.');
    return { results: parseDeezer(await r.json().catch(() => null)), via: ['deezer'], apple: false };
  }
  const ask = (entity: string, limit: number) => fetch(`https://itunes.apple.com/search?media=music&entity=${entity}&limit=${limit}&term=${encodeURIComponent(term)}`, { headers: UA, signal: AbortSignal.timeout(7000), cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit).catch(() => null);
  // `src: 'apple'` is the member's own pick of Apple Music alone: Spotify is not asked.
  const [sp, r, al] = await Promise.all([env && src !== 'apple' ? spotifySongs(env, term) : { results: [], why: '' }, src === 'spotify' ? null : ask('song', 15), src === 'spotify' ? null : ask('album', 6)]);
  const note = env?.SITE_ENV === 'preview' && sp.why ? sp.why : undefined;
  const apple = r?.ok ? [...(al?.ok ? parseItunesAlbums(await al.json().catch(() => null)) : []), ...parseItunes(await r.json().catch(() => null))] : [];
  if (src !== 'spotify' && !r?.ok) {
    console.warn('apple search refused', r?.status ?? 'no answer');
    if (!sp.results.length) throw new HttpError(502, `Song search is unavailable right now (Apple ${r?.status ?? 'timeout'}). You can paste a link or enter it by hand.`);
  }
  return { results: [...sp.results, ...apple], via: [...(sp.results.length ? ['spotify'] : []), ...(apple.length ? ['apple'] : [])], apple: !!r?.ok, spotifyNote: note };
}

const getJson = async (u: string, ms = 7000): Promise<unknown> => {
  try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json().catch(() => null) : null; } catch { return null; }
};

/**
 * A pasted link becomes a suggestion. song.link is asked first (it knows every platform's link for the song); when it
 * doesn't answer or doesn't know the song, the platform itself is asked: Apple's catalogue for an Apple Music link,
 * the public oEmbed of Spotify, YouTube and SoundCloud for theirs (all free, no key). null = nobody knew it.
 */
export async function lookupLink(link: string): Promise<FoundWork | null> {
  let url = httpsUrl(link.trim().split(/\s+/).find((x) => /^https:\/\//i.test(x)) ?? link);
  if (!url) throw new HttpError(400, 'That doesn’t look like a link.');
  // The Spotify app's Share gives a short link (spotify.link/…): follow it to the song's real address first.
  if (/^(spotify\.link|spotify\.app\.link)$/.test(new URL(url).hostname)) {
    try { const r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(7000) }); if (/(^|\.)spotify\.com$/.test(new URL(r.url).hostname)) url = r.url; } catch { /* asked as it is */ }
  }
  // Tracking tails and the country folder (open.spotify.com/intl-de/track/…) are dropped so every lookup sees the plain link.
  if (/(^|\.)spotify\.com$/.test(new URL(url).hostname)) { const u = new URL(url); u.search = ''; u.pathname = u.pathname.replace(/^\/intl-[a-z-]+\//i, '/'); url = u.href; }
  const viaOdesli = parseOdesli(await getJson(`https://api.song.link/v1-alpha.1/links?userCountry=US&url=${encodeURIComponent(url)}`));
  if (viaOdesli) return viaOdesli;
  const host = new URL(url).hostname.replace(/^www\./, '');
  if (/(^|\.)apple\.com$/.test(host)) {
    const song = /[?&]i=(\d+)/.exec(url)?.[1] ?? /\/song\/(?:[^/]+\/)?(\d+)/.exec(url)?.[1];
    const album = /\/album\/(?:[^/]+\/)?(\d+)/.exec(url)?.[1];
    if (song) { const w = parseItunes(await getJson(`https://itunes.apple.com/lookup?id=${song}`))[0]; if (w) return { ...w, source: 'link', links: { appleMusic: url } }; }
    if (album) {
      const tracks = parseItunes(await getJson(`https://itunes.apple.com/lookup?id=${album}&entity=song&limit=30`));
      const t = tracks[0];
      if (t) return { ...t, title: t.album.replace(/ - (EP|Single)$/i, '') || t.title, kind: tracks.length > 6 ? 'album' : tracks.length > 1 ? 'ep' : 'single', source: 'link', links: { appleMusic: url } };
    }
    return null;
  }
  const o = /(^|\.)spotify\.com$/.test(host) ? { key: 'spotify' as const, api: 'https://open.spotify.com/oembed?url=' }
    : /(^|\.)(youtube\.com|youtu\.be)$/.test(host) ? { key: 'youtube' as const, api: 'https://www.youtube.com/oembed?format=json&url=' }
    : /(^|\.)soundcloud\.com$/.test(host) ? { key: 'soundcloud' as const, api: 'https://soundcloud.com/oembed?format=json&url=' } : null;
  if (!o) return null;
  const w = parseOembed(await getJson(o.api + encodeURIComponent(url)), o.key, url);
  if (!w) return null;
  // Spotify's answer names the song but not the artist or the date: Apple's catalogue fills those in when it has the same title.
  if (!w.artist || !w.releaseDate) {
    const same = parseItunes(await getJson(`https://itunes.apple.com/search?media=music&entity=song&limit=8&term=${encodeURIComponent([w.title, w.artist].join(' ').trim())}`))
      .find((x) => x.title.toLowerCase() === w.title.toLowerCase() && (!w.artist || x.artist.toLowerCase().includes(w.artist.toLowerCase()) || w.artist.toLowerCase().includes(x.artist.toLowerCase())));
    if (same) return { ...same, source: 'link', artwork: w.artwork || same.artwork, links: { ...same.links, ...w.links } };
  }
  return w;
}

export async function fetchArtwork(u: string): Promise<{ body: ArrayBuffer; type: string }> {
  if (!artworkHostOk(u)) throw new HttpError(400, 'That artwork can’t be imported. Upload it instead.');
  const r = await fetch(u, { headers: UA });
  const type = (r.headers.get('content-type') || '').split(';')[0]!.trim();
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) throw new HttpError(502, 'Couldn’t get the artwork. Upload it instead.');
  const body = await r.arrayBuffer();
  if (body.byteLength > 5 * 1024 * 1024) throw new HttpError(413, 'That artwork is too large. Upload it instead.');
  return { body, type };
}

/** Artist pages on Apple Music by name, so a member picks theirs instead of hunting for the link. */
export async function searchArtists(q: string): Promise<{ name: string; genre: string; url: string }[]> {
  const term = clean(q, 80);
  if (term.length < 2) return [];
  const r = await fetch(`https://itunes.apple.com/search?media=music&entity=musicArtist&limit=6&term=${encodeURIComponent(term)}`, { headers: UA, cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit);
  if (!r.ok) throw new HttpError(502, 'Search is unavailable right now. Paste your Apple Music link instead.');
  const d = (await r.json().catch(() => null)) as { results?: unknown[] } | null;
  return (Array.isArray(d?.results) ? d!.results : []).map((x) => {
    const a = x as { artistName?: unknown; primaryGenreName?: unknown; artistLinkUrl?: unknown };
    let url = ''; try { const u = new URL(String(a.artistLinkUrl)); if (u.protocol === 'https:' && u.hostname === 'music.apple.com') { u.search = ''; url = u.href; } } catch { /* skipped */ }
    return { name: clean(a.artistName, 120), genre: clean(a.primaryGenreName, 40), url };
  }).filter((a) => a.name && a.url);
}

/**
 * A 30-second listen for a published work, from Apple's public catalogue (free, no key): the song's own Apple id when
 * the work has an Apple Music link, else a search by title and artist. The answer (or "none") is remembered in KV, so
 * Apple is asked about once a week per work. Nothing is stored or played from Opus: the browser plays Apple's own file.
 */
export interface PreviewAsk { title: string; artist: string; song?: string; album?: string }
/** `ask` comes back when Apple didn't answer the Worker: the browser asks Apple itself with it (play-preview.ts). */
/** True only when the catalogue has already said it has no clip for this work (remembered for a day). Never asks anyone. */
export const knownNoPreview = async (env: Env, releaseId: string): Promise<boolean> => (await env.WAITLIST.get(`pv2:${releaseId}`).catch(() => null)) === '';
export async function previewFor(env: Env, releaseId: string): Promise<string> { return (await previewOrAsk(env, releaseId)).url; }
export async function previewOrAsk(env: Env, releaseId: string): Promise<{ url: string; ask?: PreviewAsk }> {
  if (!/^[\w-]{1,40}$/.test(releaseId)) return { url: '' };
  const key = `pv2:${releaseId}`;
  const hit = await env.WAITLIST.get(key).catch(() => null);
  if (hit !== null) return { url: hit };
  const r = await env.DB.prepare(
    `SELECT r.title, r.links, (SELECT c.name FROM release_credits c WHERE c.release_id = r.id AND c.role = 'primary-artist' AND c.track_id IS NULL AND c.status <> 'declined' LIMIT 1) AS artist
     FROM releases r WHERE r.id = ? AND r.status = 'published'`).bind(releaseId).first<{ title: string; links: string | null; artist: string | null }>();
  if (!r) return { url: '' };
  let url = '';
  let asked = false;
  let want: PreviewAsk = { title: r.title, artist: r.artist ?? '' };
  try {
    const apple = String((JSON.parse(r.links || '{}') as Record<string, unknown>).appleMusic ?? '');
    const id = /[?&]i=(\d+)/.exec(apple)?.[1] ?? /\/song\/[^/]+\/(\d+)/.exec(apple)?.[1];
    const albumId = /\/album\/(?:[^/]+\/)?(\d+)/.exec(apple)?.[1];
    want = { ...want, song: id, album: albumId };
    const ask = async (u: string) => { const res = await fetch(u, { headers: UA, cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit); if (!res.ok) throw new Error('apple'); asked = true; return res.json().catch(() => null); };
    if (id) url = pickPreview(await ask(`https://itunes.apple.com/lookup?id=${id}`), r.title, '');
    if (!url && albumId) url = firstPreview(await ask(`https://itunes.apple.com/lookup?id=${albumId}&entity=song&limit=5`));
    if (!url) url = pickPreview(await ask(`https://itunes.apple.com/search?media=music&entity=song&limit=25&term=${encodeURIComponent([r.title, r.artist ?? ''].join(' ').trim())}`), r.title, r.artist ?? '');
  } catch { /* Apple didn't answer: try again next time, remember nothing */ }
  if (asked) await env.WAITLIST.put(key, url, { expirationTtl: url ? 7 * 86400 : 86400 }).catch(() => undefined);
  return asked ? { url } : { url, ask: want };
}
