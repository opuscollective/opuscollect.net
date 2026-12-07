/** Pure parsing for work lookups (no imports, so tests can run it directly). See works-lookup.ts. */
export interface FoundWork {
  title: string; artist: string; album: string; kind: 'single' | 'ep' | 'album';
  /** YYYY-MM-DD, or '' when unknown. */
  releaseDate: string; genre: string; artwork: string; source: 'apple' | 'link';
  links: { spotify?: string; appleMusic?: string; youtube?: string; soundcloud?: string; other?: string };
}

const clean = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const httpsUrl = (v: unknown) => { try { const u = new URL(String(v)); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };

/** iTunes search result items → suggestions. Artwork is asked at 600px. */
export function parseItunes(json: unknown): FoundWork[] {
  const results = (json as { results?: unknown[] } | null)?.results;
  if (!Array.isArray(results)) return [];
  const out: FoundWork[] = [];
  for (const r of results as Record<string, unknown>[]) {
    const title = clean(r.trackName, 120), artist = clean(r.artistName, 80);
    if (!title || !artist) continue;
    const album = clean(r.collectionName, 120);
    const art = httpsUrl(r.artworkUrl100).replace(/\/\d+x\d+(bb)?\.(jpg|png|webp)$/i, '/600x600bb.jpg');
    const date = /^\d{4}-\d{2}-\d{2}/.exec(clean(r.releaseDate, 30))?.[0] ?? '';
    const tracks = Number(r.trackCount) || 0;
    out.push({
      title, artist, album,
      kind: tracks > 6 ? 'album' : tracks > 1 && / - EP$/i.test(album) ? 'ep' : 'single',
      releaseDate: date, genre: clean(r.primaryGenreName, 40), artwork: art, source: 'apple',
      links: { appleMusic: httpsUrl(r.trackViewUrl) || undefined },
    });
  }
  return out;
}

/** Spotify's search answer (tracks) → suggestions. */
export function parseSpotify(json: unknown): FoundWork[] {
  const items = (json as { tracks?: { items?: unknown[] } } | null)?.tracks?.items;
  if (!Array.isArray(items)) return [];
  const out: FoundWork[] = [];
  for (const r of items as Record<string, unknown>[]) {
    if (!r) continue;
    const title = clean(r.name, 120);
    const artist = (Array.isArray(r.artists) ? r.artists : []).map((a) => clean((a as Record<string, unknown>)?.name, 80)).filter(Boolean).join(', ').slice(0, 80);
    if (!title || !artist) continue;
    const al = (r.album ?? {}) as Record<string, unknown>;
    const d = clean(al.release_date, 12);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : /^\d{4}-\d{2}$/.test(d) ? d + '-01' : /^\d{4}$/.test(d) ? d + '-01-01' : '';
    const n = Number(al.total_tracks) || 0;
    const img = (Array.isArray(al.images) ? al.images : [])[0] as Record<string, unknown> | undefined;
    out.push({ title, artist, album: clean(al.name, 120), kind: al.album_type === 'album' || n > 6 ? 'album' : n > 1 ? 'ep' : 'single', releaseDate: date, genre: '', artwork: httpsUrl(img?.url), source: 'link',
      links: { spotify: httpsUrl((r.external_urls as Record<string, unknown> | undefined)?.spotify) || undefined } });
  }
  return out;
}

/** Deezer's public search answer → suggestions (the stand-in when Apple can't be reached; it has no date or genre). */
export function parseDeezer(json: unknown): FoundWork[] {
  const data = (json as { data?: unknown[] } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: FoundWork[] = [];
  for (const r of data as Record<string, unknown>[]) {
    const title = clean(r.title, 120), artist = clean((r.artist as Record<string, unknown> | undefined)?.name, 80);
    if (!title || !artist) continue;
    const al = r.album as Record<string, unknown> | undefined;
    out.push({ title, artist, album: clean(al?.title, 120), kind: 'single', releaseDate: '', genre: '', artwork: httpsUrl(al?.cover_xl) || httpsUrl(al?.cover_big), source: 'link', links: { other: httpsUrl(r.link) || undefined } });
  }
  return out;
}

/** Odesli /links response → one suggestion, or null when it knows nothing useful. */
export function parseOdesli(json: unknown): FoundWork | null {
  const j = json as { entityUniqueId?: string; entitiesByUniqueId?: Record<string, Record<string, unknown>>; linksByPlatform?: Record<string, { url?: string }> } | null;
  if (!j?.entitiesByUniqueId) return null;
  const ents = Object.values(j.entitiesByUniqueId);
  const main = (j.entityUniqueId && j.entitiesByUniqueId[j.entityUniqueId]) || ents.find((e) => e.title && e.artistName) || ents[0];
  const title = clean(main?.title, 120), artist = clean(main?.artistName, 80);
  if (!title) return null;
  const thumb = httpsUrl(main?.thumbnailUrl) || httpsUrl(ents.find((e) => e.thumbnailUrl)?.thumbnailUrl);
  const L = j.linksByPlatform ?? {};
  const u = (k: string) => httpsUrl(L[k]?.url) || undefined;
  return {
    title, artist, album: '', kind: main?.type === 'album' ? 'album' : 'single', releaseDate: '', genre: '', artwork: thumb, source: 'link',
    links: { spotify: u('spotify'), appleMusic: u('appleMusic'), youtube: u('youtubeMusic') ?? u('youtube'), soundcloud: u('soundcloud') },
  };
}


/** Artwork may only come from the cover-art hosts the lookups return. */
const ART_HOSTS = ['mzstatic.com', 'scdn.co', 'ytimg.com', 'sndcdn.com', 'dzcdn.net', 'tidal.com', 'googleusercontent.com', 'audiomack.com'];
export const artworkHostOk = (u: string) => { try { const h = new URL(u).hostname; return new URL(u).protocol === 'https:' && ART_HOSTS.some((d) => h === d || h.endsWith('.' + d)); } catch { return false; } };


const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
/** The 30-second preview for one song from an iTunes search or lookup answer: the first result whose title matches (and artist, when known). Apple's audio hosts only. */
export function pickPreview(json: unknown, title: string, artist: string): string {
  const results = (json as { results?: unknown[] } | null)?.results;
  if (!Array.isArray(results)) return '';
  const t = norm(title), a = norm(artist);
  let album = '';
  for (const r of results as Record<string, unknown>[]) {
    const u = httpsUrl(r.previewUrl);
    if (!u || !/(^|\.)(itunes\.apple\.com|mzstatic\.com)$/.test(new URL(u).hostname)) continue;
    const ra = norm(clean(r.artistName, 200));
    if (a && ra && !ra.includes(a) && !a.includes(ra)) continue;
    const like = (x: string) => !!x && (x === t || x.startsWith(t) || t.startsWith(x));
    if (like(norm(clean(r.trackName, 200)))) return u;
    // A mixtape, album or EP has no song by its own name: its first song with a preview stands for it.
    if (!album && like(norm(clean(r.collectionName, 200)))) album = u;
  }
  return album;
}

/** The first preview in an answer that is already about one album (an Apple lookup by the album's own id). */
export function firstPreview(json: unknown): string {
  const results = (json as { results?: unknown[] } | null)?.results;
  for (const r of (Array.isArray(results) ? results : []) as Record<string, unknown>[]) {
    const u = httpsUrl(r.previewUrl);
    if (u && /(^|\.)(itunes\.apple\.com|mzstatic\.com)$/.test(new URL(u).hostname)) return u;
  }
  return '';
}

/** A platform's own oEmbed answer for a song link → a suggestion. YouTube and SoundCloud name the uploader; "Song by Artist" and "Artist - Song" titles are split. */
export function parseOembed(json: unknown, key: 'spotify' | 'youtube' | 'soundcloud', url: string): FoundWork | null {
  const j = json as Record<string, unknown> | null;
  let title = clean(j?.title, 160);
  if (!title) return null;
  let artist = key === 'spotify' ? '' : clean(j?.author_name, 80).replace(/ - Topic$/i, '');
  const by = / by (.+)$/i.exec(title), dash = /^(.+?) [-–—] (.+)$/.exec(title);
  if (key === 'soundcloud' && by) { artist = artist || by[1]!.trim(); title = title.slice(0, by.index).trim(); }
  else if (key === 'youtube' && dash) { artist = dash[1]!.trim(); title = dash[2]!.replace(/\s*[([](official|audio|video|lyric|visuali[sz]er)[^)\]]*[)\]]/gi, '').trim() || dash[2]!.trim(); }
  return { title: title.slice(0, 120), artist: artist.slice(0, 80), album: '', kind: /\/(album|sets|playlist)\b/.test(url) ? 'album' : 'single', releaseDate: '', genre: '', artwork: httpsUrl(j?.thumbnail_url), source: 'link', links: { [key]: url } };
}
