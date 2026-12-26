/**
 * Reading credits out of public sources (docs/credits.md). Pure: it turns a source's answer into people and what they did,
 * and says which of it a release doesn't have yet. Nothing here is ever published by itself: the owner looks at it first.
 * A role a source doesn't name is left out, never guessed. A credit on a whole album stays on the whole album.
 */
import type { CreditRole } from '../data/music.ts';

export interface FoundItem { role: CreditRole; detail: string; /** Song number on this release; null = the whole release. */ n: number | null }
export interface FoundPerson { key: string; name: string; source: FoundSource; /** Their id there, so the same person can be recognised later. */ sourceId: string; items: FoundItem[] }
export type FoundSource = 'musicbrainz' | 'spotify' | 'apple' | 'deezer';
export const SOURCE_NAME: Record<FoundSource, string> = { musicbrainz: 'MusicBrainz', spotify: 'Spotify', apple: 'Apple Music', deezer: 'Deezer' };
export interface SongFact { n: number; title: string; isrc: string; ms: number; artists: string[] }

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, n = 120) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
export const cleanIsrc = (v: unknown) => { const s = text(v, 20).replace(/[-\s]/g, '').toUpperCase(); return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(s) ? s : ''; };
export const songKey = (s: string) => s.toLowerCase().replace(/\s*[([](feat|ft|with)\b[^)\]]*[)\]]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

/** MusicBrainz's relation types, in Opus's words. Anything not listed is not imported. */
function mbRole(type: string, attrs: string[]): { role: CreditRole; detail: string } | null {
  const has = (w: string) => attrs.some((a) => a.toLowerCase() === w), r = (role: CreditRole, detail = '') => ({ role, detail });
  switch (type) {
    case 'producer': return has('executive') ? r('executive-producer') : has('co') ? r('co-producer') : has('additional') || has('associate') || has('assistant') ? r('additional-producer') : r('producer');
    case 'engineer': case 'recording': case 'sound': return has('assistant') ? r('assistant-engineer') : r('recording-engineer');
    case 'mix': return has('assistant') ? r('assistant-engineer') : r('mixing-engineer');
    case 'mastering': return has('assistant') ? r('assistant-engineer') : r('mastering-engineer');
    case 'programming': return r('programmer');
    case 'arranger': case 'instrument arranger': case 'vocal arranger': case 'orchestrator': return r('arranger');
    case 'vocal': return attrs.some((a) => /background|choir/i.test(a)) ? r('background-vocalist') : r('vocalist');
    case 'instrument': { const what = attrs.filter((a) => !/^(additional|guest|solo|minor)$/i.test(a)).slice(0, 3).join(', '); return r('instrumentalist', text(what, 60)); }
    case 'composer': return r('composer');
    case 'lyricist': return r('lyricist');
    case 'writer': return r('songwriter');
    case 'publishing': return r('publisher');
    case 'art direction': case 'creative direction': return r('creative-director');
    case 'artwork': case 'design': return r('artwork');
    case 'graphic design': return r('graphic-designer');
    case 'illustration': case 'design/illustration': return r('illustrator');
    case 'photography': return r('photographer');
    case 'video director': return r('video-director');
    default: return null;
  }
}

class People {
  private map = new Map<string, FoundPerson>();
  add(source: FoundSource, id: string, name: string, role: CreditRole, detail: string, n: number | null) {
    if (!name) return;
    const key = source + ':' + (id || name.toLowerCase()), p = this.map.get(key) ?? { key, name, source, sourceId: id, items: [] };
    const had = p.items.find((i) => i.role === role && i.n === n);
    if (!had) p.items.push({ role, detail, n }); else if (detail && !had.detail.toLowerCase().includes(detail.toLowerCase())) had.detail = [had.detail, detail].filter(Boolean).join(', ').slice(0, 80);
    this.map.set(key, p);
  }
  out() { return [...this.map.values()].slice(0, 200); }
}

function relations(host: unknown, add: (who: { id: string; name: string }, role: { role: CreditRole; detail: string }) => void) {
  for (const x of arr(rec(host).relations)) {
    const r = rec(x), who = rec(r['target-type'] === 'label' ? r.label : r.artist), role = mbRole(text(r.type, 40), arr(r.attributes).map((a) => text(a, 40)).filter(Boolean));
    const name = text(r['target-credit']) || text(who.name), id = text(who.id, 40);
    if (role && name && id) add({ id, name }, role);
  }
}

/** One recording's credits, with its writers and publishers (which MusicBrainz keeps on the song it is a performance of). */
function recording(people: People, json: unknown, n: number) {
  const add = (who: { id: string; name: string }, r: { role: CreditRole; detail: string }) => people.add('musicbrainz', who.id, who.name, r.role, r.detail, n);
  relations(json, add);
  for (const x of arr(rec(json).relations)) { const r = rec(x); if (r['target-type'] === 'work') relations(r.work, add); }
}

/** A whole release from MusicBrainz. Songs are numbered straight through, across discs, as Opus does. */
export function parseMbRelease(json: unknown): { people: FoundPerson[]; songs: SongFact[] } {
  const people = new People(), songs: SongFact[] = [];
  let n = 0;
  for (const m of arr(rec(json).media)) for (const t of arr(rec(m).tracks)) {
    n++;
    const tr = rec(t), rc = rec(tr.recording);
    songs.push({ n, title: text(tr.title) || text(rc.title), isrc: cleanIsrc(arr(rc.isrcs)[0]), ms: Number(tr.length) || Number(rc.length) || 0, artists: arr(tr['artist-credit']).map((a) => text(rec(a).name)).filter(Boolean) });
    recording(people, rc, n);
  }
  relations(json, (who, r) => people.add('musicbrainz', who.id, who.name, r.role, r.detail, null));
  return { people: people.out(), songs };
}

/** One song found by its ISRC. */
export function parseMbIsrc(json: unknown, n: number): FoundPerson[] {
  const people = new People();
  recording(people, arr(rec(json).recordings)[0], n);
  return people.out();
}

/** Song codes and lengths from Deezer's public album. */
export function parseDeezerTracks(json: unknown): SongFact[] {
  return arr(rec(json).data).map((x, i) => { const t = rec(x); return { n: i + 1, title: text(t.title, 200), isrc: cleanIsrc(t.isrc), ms: (Number(t.duration) || 0) * 1000, artists: [text(rec(t.artist).name)].filter(Boolean) }; }).filter((t) => t.title);
}

/**
 * Who performs each song, from a streaming service's own list. The release's artists are the song's artists; somebody named
 * in the title after "feat." or "with" is featured; anyone else listed is an artist on it too, because that is all the service says.
 */
export function performers(source: FoundSource, songs: { n: number; title: string; artists: string[] }[], releaseArtists: string[]): FoundPerson[] {
  const people = new People(), main = new Set(releaseArtists.map((a) => a.toLowerCase()));
  for (const s of songs) for (const a of s.artists) {
    const feat = /[([]?\b(?:feat|ft|with)\b\.?\s*(.+)$/i.exec(s.title)?.[1]?.toLowerCase() ?? '';
    people.add(source, '', a, !main.has(a.toLowerCase()) && feat.includes(a.toLowerCase()) ? 'featured-artist' : 'primary-artist', '', s.n);
  }
  return people.out();
}

/** People found in two sources stay two people: only somebody who knows them can say they are one. */
export const mergeFound = (...lists: FoundPerson[][]): FoundPerson[] => lists.flat();

/** The song on Opus a found song number means: the same place in the list with the same title, else the only song with that title. */
export function matchSong<T extends { id: string; position: number; title: string }>(songs: T[], fact: { n: number; title: string } | undefined): T | null {
  if (!fact) return null;
  const want = songKey(fact.title), same = songs.filter((s) => songKey(s.title) === want);
  return same.find((s) => s.position === fact.n) ?? (same.length === 1 ? same[0]! : null);
}

export type NewPerson = Omit<FoundPerson, 'items'> & { items: (FoundItem & { trackId: string | null })[] };
export interface Have { role: string; trackId: string | null; name: string; sourceId?: string | null }
/** What was found that the release doesn't already say, with each song resolved to the one on Opus. A song that can't be matched is left out. */
export function notYet(people: FoundPerson[], facts: { n: number; title: string }[], songs: { id: string; position: number; title: string }[], have: Have[]): NewPerson[] {
  const fact = new Map(facts.map((f) => [f.n, f]));
  return people.map((p) => ({
    ...p,
    items: p.items.flatMap((i) => {
      const song = i.n === null ? null : matchSong(songs, fact.get(i.n));
      if (i.n !== null && !song) return [];
      const trackId = song?.id ?? null;
      const mine = (h: Have) => (h.sourceId && p.sourceId ? h.sourceId === p.sourceId : h.name.trim().toLowerCase() === p.name.toLowerCase());
      return have.some((h) => h.role === i.role && h.trackId === trackId && mine(h)) ? [] : [{ ...i, trackId }];
    }),
  })).filter((p) => p.items.length);
}
