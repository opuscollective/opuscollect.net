/** Pure parsing for work lookups (no imports, so tests can run it directly). See works-lookup.ts. */
export interface FoundWork {
  title: string; artist: string; album: string; kind: 'single' | 'ep' | 'album';
  /** YYYY-MM-DD, or '' when unknown. */
  releaseDate: string; genre: string; artwork: string; source: 'apple' | 'link';
  links: { spotify?: string; appleMusic?: string; youtube?: string; soundcloud?: string; other?: string };
  /** True when the result is a whole project (album, EP, mixtape), not one song. */
  project?: boolean;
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

/** iTunes album results (entity=album) → whole projects. */
export function parseItunesAlbums(json: unknown): FoundWork[] {
  const results = (json as { results?: unknown[] } | null)?.results;
  if (!Array.isArray(results)) return [];
  const out: FoundWork[] = [];
  for (const r of results as Record<string, unknown>[]) {
    if (r.wrapperType !== 'collection') continue;
    const raw = clean(r.collectionName, 120), artist = clean(r.artistName, 80);
    if (!raw || !artist) continue;
    const n = Number(r.trackCount) || 0;
    if (n < 2) continue; // a one-song release is already in the songs
    out.push({ title: raw.replace(/ - (EP|Single)$/i, ''), artist, album: raw, kind: n > 6 ? 'album' : 'ep', project: true,
      releaseDate: /^\d{4}-\d{2}-\d{2}/.exec(clean(r.releaseDate, 30))?.[0] ?? '', genre: clean(r.primaryGenreName, 40),
      artwork: httpsUrl(r.artworkUrl100).replace(/\/\d+x\d+(bb)?\.(jpg|png|webp)$/i, '/600x600bb.jpg'), source: 'apple', links: { appleMusic: httpsUrl(r.collectionViewUrl) || undefined } });
  }
  return out;
}

const words = (x: string) => x.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * A title as the same song is known everywhere: "(feat. …)", "[with …]", "- Remastered 2011", "(Radio Edit)" and the
 * like set aside, case and accents ignored. Spotify and Apple often spell the same song differently; this is one key.
 * Versions people treat as different works (Remix, Live, Acoustic, Instrumental, Sped Up) are kept.
 */
export function sameTitle(t: string): string {
  const keep = /remix|live|acoustic|instrumental|sped|slowed|demo|version/i;
  let x = String(t ?? '');
  x = x.replace(/\s*[([]\s*(feat\.?|ft\.?|featuring|with)\b[^)\]]*[)\]]/gi, '');
  x = x.replace(/\s*[([]([^)\]]*)[)\]]/g, (m, inner: string) => (keep.test(inner) ? m : /remaster|radio edit|explicit|clean|single|album version|mono|stereo/i.test(inner) ? '' : m));
  x = x.replace(/\s+-\s+(.*)$/, (m, tail: string) => (keep.test(tail) ? m : /remaster|radio edit|explicit|clean|single version|album version|mono|stereo|feat|from /i.test(tail) ? '' : m));
  return words(x.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''));
}
/** Whether a catalogue's artist line ("SCNC, Bogo", "Bogo feat. Dre") is led by this name: the whole name, never a part of a word. */
export function sameArtist(line: string, name: string): boolean {
  const flat = (x: string) => words(x.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')), want = flat(name);
  return !!want && (flat(line) === want || line.split(/\s*(?:,|&|\+|;|\/|\bx\b|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\band\b)\s*/i).some((p) => flat(p) === want));
}
/**
 * Order suggestions by how much of what was typed they answer: "scenic bogo" puts Scenic by Bogo above a song that
 * only says Scenic. Every typed word found (in the title, artist or project) comes first, the member's own name
 * counts extra, and a whole project sits just above its own songs. The catalogue's own order breaks ties.
 */
export function rankFound<T extends { title: string; artist: string; album: string; project?: boolean }>(list: T[], q: string, me = ''): T[] {
  const toks = words(q).split(' ').filter(Boolean);
  const mine = words(me);
  // The same song from two catalogues is one row that keeps both listen links.
  const seen = new Map<string, T>();
  const one: T[] = [];
  for (const w of list) {
    const k = sameTitle(w.title) + '|' + words(w.artist) + '|' + (w.project ? 'p' : 's');
    const had = seen.get(k) as (T & { links?: Record<string, unknown>; releaseDate?: string; genre?: string }) | undefined;
    const x = w as T & { links?: Record<string, unknown>; releaseDate?: string; genre?: string };
    if (!had) { seen.set(k, w); one.push(w); continue; }
    if (had.links && x.links) had.links = { ...x.links, ...had.links };
    if (!had.releaseDate && x.releaseDate) had.releaseDate = x.releaseDate;
    if (!had.genre && x.genre) had.genre = x.genre;
  }
  return one
    .map((w, i) => {
      const a = ' ' + words(w.artist) + ' ', all = ' ' + words(w.title + ' ' + w.album) + a;
      let hit = 0, score = 0;
      for (const t of toks) { if (all.includes(' ' + t)) { hit++; score += a.includes(' ' + t) ? 3 : 2; } }
      if (toks.length && hit === toks.length) score += 20;
      if (mine && (a.includes(' ' + mine + ' ') || words(w.artist) === mine)) score += 6;
      if (w.project) score += 1;
      return { w, i, score };
    }).sort((x, y) => y.score - x.score || x.i - y.i).map((x) => x.w);
}

/** Spotify's search answer (tracks and albums) → suggestions. */
export function parseSpotify(json: unknown): FoundWork[] {
  const j = json as { tracks?: { items?: unknown[] }; albums?: { items?: unknown[] } } | null;
  const out: FoundWork[] = [];
  const names = (v: unknown) => (Array.isArray(v) ? v : []).map((a) => clean((a as Record<string, unknown>)?.name, 80)).filter(Boolean).join(', ').slice(0, 80);
  const album = (al: Record<string, unknown>) => {
    const d = clean(al.release_date, 12);
    const n = Number(al.total_tracks) || 0;
    const img = (Array.isArray(al.images) ? al.images : [])[0] as Record<string, unknown> | undefined;
    return { n, name: clean(al.name, 120), date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : /^\d{4}-\d{2}$/.test(d) ? d + '-01' : /^\d{4}$/.test(d) ? d + '-01-01' : '', art: httpsUrl(img?.url),
      kind: (al.album_type === 'album' || n > 6 ? 'album' : n > 1 ? 'ep' : 'single') as FoundWork['kind'] };
  };
  const link = (r: Record<string, unknown>) => httpsUrl((r.external_urls as Record<string, unknown> | undefined)?.spotify) || undefined;
  for (const r of (Array.isArray(j?.albums?.items) ? j!.albums!.items! : []) as Record<string, unknown>[]) {
    if (!r) continue;
    const a = album(r), artist = names(r.artists);
    if (!a.name || !artist || a.n < 2) continue;
    out.push({ title: a.name, artist, album: a.name, kind: a.kind === 'single' ? 'ep' : a.kind, project: true, releaseDate: a.date, genre: '', artwork: a.art, source: 'link', links: { spotify: link(r) } });
  }
  for (const r of (Array.isArray(j?.tracks?.items) ? j!.tracks!.items! : []) as Record<string, unknown>[]) {
    if (!r) continue;
    const title = clean(r.name, 120), artist = names(r.artists);
    if (!title || !artist) continue;
    const a = album((r.album ?? {}) as Record<string, unknown>);
    out.push({ title, artist, album: a.name, kind: a.kind, releaseDate: a.date, genre: '', artwork: a.art, source: 'link', links: { spotify: link(r) } });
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
