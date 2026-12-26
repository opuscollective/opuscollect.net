/**
 * Asking public sources about a release's credits (docs/credits.md, "Where credits come from"). All free:
 *  - Spotify and Apple Music, already read for Release details: who performs each song.
 *  - Deezer's public album, by UPC: each song's ISRC.
 *  - MusicBrainz, by UPC and then by ISRC: writers, producers, engineers, players. One call a second, and off on production
 *    until its licence for businesses is settled (`MUSICBRAINZ=1`), because its volunteers ask companies to pay for that.
 * Each part may fail by itself; `notes` says plainly what was asked and what came back.
 */
import { cleanIsrc, matchSong, mergeFound, parseDeezerTracks, parseMbIsrc, parseMbRelease, performers, type FoundPerson, type SongFact } from '@/lib/credit-import';
import { displayMeta, getReleaseMeta } from './release-meta';
import type { FoundDoc, Song } from './credits';

const UA = { 'user-agent': 'OpusCollective/1.0 (+https://opuscollect.net)', accept: 'application/json' };
const MB = 'https://musicbrainz.org/ws/2/';
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const get = async (url: string, ms = 7000): Promise<{ status: number; json: unknown }> => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) }).catch(() => null);
  return { status: r?.status ?? 0, json: r?.ok ? await r.json().catch(() => null) : null };
};
export const musicBrainzOn = (env: Env) => env.SITE_ENV !== 'production' || env.MUSICBRAINZ === '1';

async function deezer(upc: string): Promise<SongFact[]> {
  const album = (await get(`https://api.deezer.com/album/upc:${upc}`)).json as { id?: number } | null;
  if (!album?.id) return [];
  return parseDeezerTracks((await get(`https://api.deezer.com/album/${Number(album.id)}/tracks?limit=100`)).json);
}

/** MusicBrainz asks for one call a second and answers 503 when it is busy: one more try, then say so. */
function mb() {
  let last = 0, busy = false;
  const ask = async (path: string): Promise<unknown> => {
    for (let i = 0; i < 2; i++) {
      const gap = last + 1100 - Date.now();
      if (gap > 0) await wait(gap);
      const r = await get(MB + path, 9000);
      last = Date.now();
      if (r.json) return r.json;
      if (r.status !== 503 && r.status !== 0 && r.status !== 429) return null;
    }
    busy = true;
    return null;
  };
  return { ask, busy: () => busy };
}

export async function lookUp(env: Env, id: string, title: string, links: { spotify?: string; appleMusic?: string }, songs: Song[]): Promise<Omit<FoundDoc, 'skip'> & { isrcs: { id: string; isrc: string }[] }> {
  const doc = await getReleaseMeta(env, id, links), meta = displayMeta(doc), notes: string[] = [];
  // A release that is one song: whatever is said about the song is said about the release.
  const single = songs.length < 2 && meta.tracks.length < 2;
  const facts: { n: number; title: string }[] = (meta.tracks.length ? meta.tracks : songs.map((s) => ({ title: s.title }))).map((t, i) => ({ n: i + 1, title: t.title }));
  const sources: FoundPerson[][] = [];
  const fromSpotify = !!doc.imported.spotify && meta.tracks === doc.imported.spotify.tracks, artists = meta.artists?.value ?? [];
  if (meta.tracks.length) {
    sources.push(performers(fromSpotify ? 'spotify' : 'apple', meta.tracks.map((t, i) => ({ n: i + 1, title: t.title, artists: t.artists })), artists));
    notes.push(`${fromSpotify ? 'Spotify' : 'Apple Music'} lists who performs each song. It doesn’t share writers, producers or engineers.`);
  } else notes.push('Neither Spotify nor Apple Music answered.');

  const upc = (meta.upc?.value ?? '').replace(/\D/g, ''), codes = new Map<string, string>();
  if (meta.isrc && single) codes.set('1', cleanIsrc(meta.isrc.value));
  if (/^\d{8,14}$/.test(upc)) {
    const dz = await deezer(upc).catch(() => []);
    for (const f of dz) if (f.isrc) { const s = matchSong(songs, f); if (s) codes.set(s.id, f.isrc); else if (single && dz.length === 1) codes.set('1', f.isrc); }
  }
  for (const s of songs) if (s.isrc) codes.set(s.id, s.isrc);

  if (musicBrainzOn(env)) {
    const m = mb(), people: FoundPerson[] = [];
    let known = false;
    if (upc) {
      const short = upc.replace(/^0+/, ''), hit = (await m.ask(`release?query=${encodeURIComponent(`barcode:(${[...new Set([upc, short, '0' + short])].join(' OR ')})`)}&limit=3&fmt=json`)) as { releases?: { id?: string; barcode?: string }[] } | null;
      const mbid = hit?.releases?.find((x) => (x.barcode ?? '').replace(/^0+/, '') === short)?.id;
      if (mbid && /^[0-9a-f-]{36}$/.test(mbid)) {
        const full = await m.ask(`release/${mbid}?inc=recordings+artist-credits+isrcs+artist-rels+label-rels+recording-level-rels+work-level-rels+work-rels&fmt=json`);
        if (full) {
          known = true;
          const got = parseMbRelease(full);
          // Its songs are matched to this release's by title, never by number alone.
          const at = new Map(got.songs.map((s) => [s.n, facts.find((f) => f.n === s.n && matchSong([{ id: '', position: f.n, title: f.title }], s)) ?? facts.filter((f) => matchSong([{ id: '', position: s.n, title: f.title }], s))[0]]));
          for (const p of got.people) people.push({ ...p, items: p.items.flatMap((i) => (i.n === null ? [i] : at.get(i.n) ? [{ ...i, n: at.get(i.n)!.n }] : [])) });
        }
      }
    }
    if (!known && codes.size) {
      const list = [...codes].slice(0, 8);
      for (const [sid, isrc] of list) {
        if (m.busy()) break;
        const s = songs.find((x) => x.id === sid), found = parseMbIsrc(await m.ask(`isrc/${isrc}?inc=artist-credits+artist-rels+work-rels+work-level-rels+label-rels&fmt=json`), s ? facts.find((f) => f.title === s.title)?.n ?? s.position : 1);
        if (found.length) known = true;
        for (const p of found) { const had = people.find((x) => x.key === p.key); if (had) had.items.push(...p.items); else people.push(p); }
      }
    }
    sources.push(people.filter((p) => p.items.length));
    notes.push(people.length ? 'MusicBrainz, a public music encyclopedia, has credits for this release.' : m.busy() ? 'MusicBrainz was busy and didn’t answer. Look again in a minute.' : known ? 'MusicBrainz knows this release but has no credits for it yet.' : `MusicBrainz has nothing on “${title}” yet.`);
  }
  // One song: its credits are the release's credits.
  const people = mergeFound(...sources).map((p) => (single ? { ...p, items: p.items.filter((i, x, all) => all.findIndex((y) => y.role === i.role) === x).map((i) => ({ ...i, n: null })) } : p));
  return { at: Date.now(), people, facts, notes, isrcs: [...codes].filter(([k, v]) => v && songs.some((s) => s.id === k)).map(([k, v]) => ({ id: k, isrc: v })) };
}
