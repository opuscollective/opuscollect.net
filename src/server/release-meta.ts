import { displayMeta, idsFromLinks, parseItunesAlbum, parseSpotifyAlbum, parseSpotifyTrack, type ImportedMeta, type MetaDoc, type MetaManual } from './release-meta-parse.ts';
export { displayMeta } from './release-meta-parse.ts';
export type { DisplayMeta, ImportedMeta, MetaDoc, MetaManual } from './release-meta-parse.ts';

const UA = { 'user-agent': 'OpusCollective/1.0 (+https://opuscollect.net)' };
const WEEK = 7 * 86_400_000;
const key = (id: string) => `rmeta:v1:${id}`;
const emptyDoc = (): MetaDoc => ({ imported: {}, manual: {}, fetchedAt: 0 });

async function readDoc(env: Env, id: string): Promise<MetaDoc | null> {
  const d = (await env.WAITLIST.get(key(id), 'json').catch(() => null)) as Partial<MetaDoc> | null;
  return d && typeof d === 'object' ? { imported: d.imported ?? {}, manual: d.manual ?? {}, fetchedAt: Number(d.fetchedAt) || 0 } : null;
}
const writeDoc = (env: Env, id: string, doc: MetaDoc) => env.WAITLIST.put(key(id), JSON.stringify(doc)).catch(() => undefined);

async function spotifyGet(env: Env, path: string): Promise<unknown> {
  if (!/^[0-9a-f]{32}$/i.test(env.SPOTIFY_CLIENT_ID ?? '') || !env.SPOTIFY_CLIENT_SECRET) return null;
  const { spotifyToken } = await import('./works-lookup');
  const ask = async (fresh: boolean) => {
    const { tok } = await spotifyToken(env, fresh);
    if (!tok) return null;
    return fetch(`https://api.spotify.com/v1/${path}`, { headers: { authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(5000) }).catch(() => null);
  };
  let r = await ask(false);
  if (r?.status === 401) r = await ask(true);
  return r?.ok ? r.json().catch(() => null) : null;
}

async function importSpotify(env: Env, ids: ReturnType<typeof idsFromLinks>): Promise<ImportedMeta | null> {
  let album = ids.spotifyAlbum, isrc = '';
  if (!album && ids.spotifyTrack) {
    const t = parseSpotifyTrack(await spotifyGet(env, `tracks/${ids.spotifyTrack}`));
    if (t) { album = t.albumId; isrc = t.isrc; }
  }
  if (!album) return null;
  const m = parseSpotifyAlbum(await spotifyGet(env, `albums/${album}`));
  if (m && isrc) m.isrc = isrc;
  return m;
}

async function appleGet(env: Env, query: string): Promise<unknown> {
  if (await env.WAITLIST.get('rmeta:apple-cool').catch(() => null)) return null;
  const r = await fetch(`https://itunes.apple.com/lookup?${query}`, { headers: UA, signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (r && (r.status === 403 || r.status === 429)) await env.WAITLIST.put('rmeta:apple-cool', '1', { expirationTtl: 60 }).catch(() => undefined);
  return r?.ok ? r.json().catch(() => null) : null;
}

async function importApple(env: Env, ids: ReturnType<typeof idsFromLinks>): Promise<ImportedMeta | null> {
  let album = ids.appleAlbum;
  if (!album && ids.appleSong) {
    const row = ((await appleGet(env, `id=${ids.appleSong}`)) as { results?: { collectionId?: number }[] } | null)?.results?.[0];
    if (row?.collectionId) album = String(row.collectionId);
  }
  if (!album || !/^\d+$/.test(album)) return null;
  return parseItunesAlbum(await appleGet(env, `id=${album}&entity=song&limit=200`));
}

/**
 * The stored details for a release, imported from Spotify and Apple when missing, older than a week (Spotify asks us
 * to keep cached metadata short) or on refresh. Never throws; a source that fails keeps its last good copy.
 */
export async function getReleaseMeta(env: Env, releaseId: string, links: { spotify?: string; appleMusic?: string } | null | undefined, opts: { refresh?: boolean; wait?: boolean } = {}): Promise<MetaDoc> {
  try {
    const doc = (await readDoc(env, releaseId)) ?? emptyDoc();
    const stale = !doc.fetchedAt || Date.now() - doc.fetchedAt > WEEK;
    if (!stale && !opts.refresh) return doc;
    const ids = idsFromLinks(links);
    if (!ids.spotifyAlbum && !ids.spotifyTrack && !ids.appleAlbum && !ids.appleSong) return doc;
    const [sp, ap] = await Promise.all([importSpotify(env, ids).catch(() => null), importApple(env, ids).catch(() => null)]);
    // Re-read so a correction saved while we were fetching is kept; imports only ever touch `imported`.
    const fresh = (await readDoc(env, releaseId)) ?? doc;
    const next: MetaDoc = { imported: { spotify: sp ?? doc.imported.spotify, apple: ap ?? doc.imported.apple }, manual: fresh.manual,
      // Nothing came back from either source: try again in a day rather than a week.
      fetchedAt: sp || ap ? Date.now() : Date.now() - WEEK + 86_400_000 };
    if (!next.imported.spotify) delete next.imported.spotify;
    if (!next.imported.apple) delete next.imported.apple;
    await writeDoc(env, releaseId, next);
    return next;
  } catch (e) {
    console.warn('release meta failed', e);
    return (await readDoc(env, releaseId).catch(() => null)) ?? emptyDoc();
  }
}

/** Set or clear (empty string) the owner's own entries. Max 200 characters each. */
export async function saveManual(env: Env, releaseId: string, patch: Record<string, unknown>): Promise<MetaDoc> {
  const doc = (await readDoc(env, releaseId)) ?? emptyDoc();
  const manual: MetaManual = { ...doc.manual };
  for (const k of ['label', 'copyright', 'phonographic'] as const) {
    if (typeof patch[k] !== 'string') continue;
    const v = (patch[k] as string).replace(/\s+/g, ' ').trim().slice(0, 200);
    if (v) manual[k] = v; else delete manual[k];
  }
  const next = { ...doc, manual };
  await writeDoc(env, releaseId, next);
  return next;
}
