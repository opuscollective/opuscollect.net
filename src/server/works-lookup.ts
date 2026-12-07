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
import { artworkHostOk, firstPreview, parseItunes, parseOdesli, pickPreview, type FoundWork } from './works-parse';
export type { FoundWork } from './works-parse';
export { artworkHostOk };

const UA = { 'user-agent': 'OpusCollective/1.0 (+https://opuscollect.net)' };
const httpsUrl = (v: unknown) => { try { const u = new URL(String(v)); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
const clean = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');

export async function searchSongs(q: string): Promise<FoundWork[]> {
  const term = clean(q, 100);
  if (term.length < 2) return [];
  const r = await fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=8&term=${encodeURIComponent(term)}`, { headers: UA, cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit);
  if (!r.ok) throw new HttpError(502, 'Song search is unavailable right now. You can paste a link or enter it by hand.');
  return parseItunes(await r.json().catch(() => null));
}

export async function lookupLink(link: string): Promise<FoundWork | null> {
  const url = httpsUrl(link);
  if (!url) throw new HttpError(400, 'That doesn’t look like a link.');
  const r = await fetch(`https://api.song.link/v1-alpha.1/links?userCountry=US&url=${encodeURIComponent(url)}`, { headers: UA });
  if (r.status === 404 || r.status === 400) return null;
  if (!r.ok) throw new HttpError(502, 'Link lookup is unavailable right now. You can enter it by hand.');
  return parseOdesli(await r.json().catch(() => null));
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
export async function previewFor(env: Env, releaseId: string): Promise<string> {
  if (!/^[\w-]{1,40}$/.test(releaseId)) return '';
  const key = `pv2:${releaseId}`;
  const hit = await env.WAITLIST.get(key).catch(() => null);
  if (hit !== null) return hit;
  const r = await env.DB.prepare(
    `SELECT r.title, r.links, (SELECT c.name FROM release_credits c WHERE c.release_id = r.id AND c.role = 'primary-artist' AND c.track_id IS NULL AND c.status <> 'declined' LIMIT 1) AS artist
     FROM releases r WHERE r.id = ? AND r.status = 'published'`).bind(releaseId).first<{ title: string; links: string | null; artist: string | null }>();
  if (!r) return '';
  let url = '';
  let asked = false;
  try {
    const apple = String((JSON.parse(r.links || '{}') as Record<string, unknown>).appleMusic ?? '');
    const id = /[?&]i=(\d+)/.exec(apple)?.[1] ?? /\/song\/[^/]+\/(\d+)/.exec(apple)?.[1];
    const albumId = /\/album\/(?:[^/]+\/)?(\d+)/.exec(apple)?.[1];
    const ask = async (u: string) => { const res = await fetch(u, { headers: UA, cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit); if (!res.ok) throw new Error('apple'); asked = true; return res.json().catch(() => null); };
    if (id) url = pickPreview(await ask(`https://itunes.apple.com/lookup?id=${id}`), r.title, '');
    if (!url && albumId) url = firstPreview(await ask(`https://itunes.apple.com/lookup?id=${albumId}&entity=song&limit=5`));
    if (!url) url = pickPreview(await ask(`https://itunes.apple.com/search?media=music&entity=song&limit=25&term=${encodeURIComponent([r.title, r.artist ?? ''].join(' ').trim())}`), r.title, r.artist ?? '');
  } catch { /* Apple didn't answer: try again next time, remember nothing */ }
  if (asked) await env.WAITLIST.put(key, url, { expirationTtl: url ? 7 * 86400 : 86400 }).catch(() => undefined);
  return url;
}
