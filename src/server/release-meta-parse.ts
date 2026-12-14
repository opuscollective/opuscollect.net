/** Pure parsing and merging for release details (no imports, so tests can run it directly). See release-meta.ts. */
export interface MetaTrack { n: number; disc: number; title: string; ms: number; explicit: boolean; artists: string[] }
export interface ImportedMeta {
  source: 'spotify' | 'apple'; sourceId: string; url: string; title: string;
  kind?: 'album' | 'single' | 'ep' | 'compilation'; releaseDate?: string; artists: string[];
  label?: string; copyright?: string; phonographic?: string; upc?: string; isrc?: string;
  explicit?: boolean; trackCount?: number; durationMs?: number; genre?: string; tracks: MetaTrack[];
}

const clean = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const httpsUrl = (v: unknown) => { try { const u = new URL(String(v)); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };
const names = (v: unknown) => arr(v).map((a) => clean(rec(a).name, 120)).filter(Boolean).slice(0, 12);
const date = (v: unknown) => /^\d{4}(-\d{2}(-\d{2})?)?/.exec(clean(v, 30))?.[0] ?? '';

/** Drop empty optional fields so JSON stays small and "missing" means missing. */
function compact(m: ImportedMeta): ImportedMeta {
  const o = m as unknown as Record<string, unknown>;
  for (const k of Object.keys(o)) if (o[k] === '' || o[k] === undefined || o[k] === 0 && k !== 'n') delete o[k];
  return m;
}

export function parseSpotifyAlbum(json: unknown): ImportedMeta | null {
  const a = rec(json);
  const id = clean(a.id, 40), title = clean(a.name, 200);
  if (!id || !title) return null;
  const tracks: MetaTrack[] = arr(rec(a.tracks).items).map((t, i) => {
    const r = rec(t);
    return { n: num(r.track_number) || i + 1, disc: num(r.disc_number) || 1, title: clean(r.name, 200), ms: num(r.duration_ms), explicit: r.explicit === true, artists: names(r.artists) };
  }).filter((t) => t.title).slice(0, 200);
  let copyright = '', phonographic = '';
  for (const c of arr(a.copyrights)) {
    const r = rec(c), text = clean(r.text, 300);
    if (!text) continue;
    if (r.type === 'P' && !phonographic) phonographic = text;
    else if (r.type === 'C' && !copyright) copyright = text;
  }
  const type = clean(a.album_type, 20).toLowerCase();
  const kind = type === 'album' || type === 'single' || type === 'compilation' ? type : type === 'ep' ? 'ep' : undefined;
  const label = clean(a.label, 120);
  const upc = clean(rec(a.external_ids).upc, 20);
  const total = num(a.total_tracks) || tracks.length;
  return compact({
    source: 'spotify', sourceId: id, url: httpsUrl(rec(a.external_urls).spotify) || `https://open.spotify.com/album/${id}`, title,
    kind, releaseDate: date(a.release_date), artists: names(a.artists), label, copyright, phonographic, upc,
    explicit: tracks.length ? tracks.some((t) => t.explicit) : undefined, trackCount: total,
    durationMs: tracks.reduce((s, t) => s + t.ms, 0), tracks,
  } as ImportedMeta);
}

export function parseItunesAlbum(json: unknown): ImportedMeta | null {
  const rows = arr(rec(json).results).map(rec);
  const c = rows.find((r) => r.wrapperType === 'collection');
  if (!c) return null;
  const id = clean(String(c.collectionId ?? ''), 20), title = clean(c.collectionName, 200);
  if (!id || !/^\d+$/.test(id) || !title) return null;
  const tracks: MetaTrack[] = rows.filter((r) => r.wrapperType === 'track').map((r, i) => ({
    n: num(r.trackNumber) || i + 1, disc: num(r.discNumber) || 1, title: clean(r.trackName, 200), ms: num(r.trackTimeMillis),
    explicit: r.trackExplicitness === 'explicit', artists: [clean(r.artistName, 120)].filter(Boolean),
  })).filter((t) => t.title).slice(0, 200);
  const text = clean(c.copyright, 300);
  const isP = /^(℗|\(P\))/i.test(text);
  const n = num(c.trackCount) || tracks.length;
  const artist = clean(c.artistName, 120);
  const kind = /\s-\s(EP)$/i.test(title) ? 'ep' : /\s-\s(Single)$/i.test(title) ? 'single' : undefined;
  return compact({
    source: 'apple', sourceId: id, url: httpsUrl(c.collectionViewUrl) || `https://music.apple.com/album/${id}`, title, kind,
    releaseDate: date(c.releaseDate), artists: artist ? [artist] : [], copyright: isP ? '' : text, phonographic: isP ? text : '',
    explicit: c.collectionExplicitness === 'explicit' ? true : c.collectionExplicitness === 'notExplicit' ? false : undefined,
    trackCount: n, durationMs: tracks.reduce((s, t) => s + t.ms, 0), genre: clean(c.primaryGenreName, 40), tracks,
  } as ImportedMeta);
}

/** Spotify track JSON → the pieces we need (the album to load, and this song's ISRC). */
export function parseSpotifyTrack(json: unknown): { albumId: string; isrc: string } | null {
  const t = rec(json), albumId = clean(rec(t.album).id, 40);
  return albumId ? { albumId, isrc: clean(rec(t.external_ids).isrc, 20).toUpperCase() } : null;
}

/** Ids found in a release's listen links. */
export function idsFromLinks(links: { spotify?: string; appleMusic?: string } | null | undefined): { spotifyAlbum?: string; spotifyTrack?: string; appleAlbum?: string; appleSong?: string } {
  const out: { spotifyAlbum?: string; spotifyTrack?: string; appleAlbum?: string; appleSong?: string } = {};
  const sp = /open\.spotify\.com\/(?:intl-[a-z-]+\/|embed\/)?(album|track)\/([A-Za-z0-9]{10,30})/.exec(String(links?.spotify ?? ''));
  if (sp) { if (sp[1] === 'album') out.spotifyAlbum = sp[2]; else out.spotifyTrack = sp[2]; }
  const ap = String(links?.appleMusic ?? '');
  if (/^https?:\/\/(music|itunes)\.apple\.com\//i.test(ap)) {
    const i = /[?&]i=(\d+)/.exec(ap)?.[1];
    const path = /\/(album|song)\/(?:[^/?#]+\/)?(\d+)/.exec(ap);
    if (i) { out.appleSong = i; if (path?.[1] === 'album') out.appleAlbum = path[2]; }
    else if (path?.[1] === 'song') out.appleSong = path[2];
    else if (path) out.appleAlbum = path[2];
  }
  return out;
}

export interface MetaManual { label?: string; copyright?: string; phonographic?: string }
export interface MetaDoc { imported: { spotify?: ImportedMeta; apple?: ImportedMeta }; manual: MetaManual; fetchedAt: number }
export type MetaFrom = 'you' | 'spotify' | 'apple';
export interface Field<T> { value: T; from: MetaFrom }
export interface DisplayMeta {
  label?: Field<string>; copyright?: Field<string>; phonographic?: Field<string>; releaseDate?: Field<string>; kind?: Field<string>;
  upc?: Field<string>; isrc?: Field<string>; genre?: Field<string>; explicit?: Field<boolean>; trackCount?: Field<number>; durationMs?: Field<number>;
  artists?: Field<string[]>; tracks: MetaTrack[]; sources: { name: string; url: string }[]; fetchedAt: number;
}

/** Merged view: your own entries win, then Spotify, then Apple. Tracks come from whichever source lists the most. */
export function displayMeta(doc: MetaDoc): DisplayMeta {
  const sp = doc.imported.spotify, ap = doc.imported.apple;
  const out: DisplayMeta = { tracks: [], sources: [], fetchedAt: doc.fetchedAt };
  const o = out as unknown as Record<string, Field<unknown> | undefined>;
  const pick = (key: string, manual?: string) => {
    if (manual) { o[key] = { value: manual, from: 'you' }; return; }
    for (const [m, from] of [[sp, 'spotify'], [ap, 'apple']] as const) {
      const v = (m as unknown as Record<string, unknown> | undefined)?.[key];
      if (v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)) { o[key] = { value: v, from }; return; }
    }
  };
  pick('label', doc.manual.label); pick('copyright', doc.manual.copyright); pick('phonographic', doc.manual.phonographic);
  for (const k of ['releaseDate', 'kind', 'upc', 'isrc', 'genre', 'explicit', 'trackCount', 'durationMs', 'artists']) pick(k);
  out.tracks = (sp?.tracks.length ?? 0) >= (ap?.tracks.length ?? 0) ? (sp?.tracks ?? []) : (ap?.tracks ?? []);
  if (sp) out.sources.push({ name: 'Spotify', url: sp.url });
  if (ap) out.sources.push({ name: 'Apple Music', url: ap.url });
  return out;
}
