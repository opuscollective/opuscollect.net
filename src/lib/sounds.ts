/**
 * Sounds, the Opus Sound Library (Bogo 2026-12-16): Demos grow into eleven types of audio. Pure rules shared by the
 * pages, the browser scripts and the server (tests/sounds.test.ts). Nothing here decides who may see or hear anything:
 * that stays `demoAccess` in src/lib/demos.ts.
 */

/** One switch. False = everything says Demos and works as before (the type step, filters and /sounds are not offered). */
export const SOUNDS_ENABLED = true;

export type SoundGroup = 'songs' | 'blocks';
export const SOUND_GROUPS: Record<SoundGroup, string> = { songs: 'Songs in progress', blocks: 'Building blocks' };

export const SOUND_KINDS = [
  { key: 'demo', label: 'Unfinished song', plural: 'Unfinished songs', group: 'songs', line: 'An idea or a rough mix that needs people' },
  { key: 'verse', label: 'Open verse', plural: 'Open verses', group: 'songs', line: 'A verse left open for a new voice' },
  { key: 'remix', label: 'Remix opportunity', plural: 'Remix opportunities', group: 'songs', line: 'A song open to be reworked' },
  { key: 'beat', label: 'Instrumental', plural: 'Instrumentals', group: 'blocks', line: 'A beat or a full instrumental' },
  { key: 'melody', label: 'Melodic loop', plural: 'Melodic loops', group: 'blocks', line: 'A loop of chords, keys or a lead' },
  { key: 'drums', label: 'Drum loop', plural: 'Drum loops', group: 'blocks', line: 'A drum or percussion pattern' },
  { key: 'sample', label: 'Sample', plural: 'Samples', group: 'blocks', line: 'A short piece of sound to flip' },
  { key: 'oneshot', label: 'One-shot', plural: 'One-shots', group: 'blocks', line: 'A single hit or note' },
  { key: 'vocal', label: 'Vocal', plural: 'Vocals', group: 'blocks', line: 'Acapellas and vocal samples' },
  { key: 'stem', label: 'Stems', plural: 'Stems', group: 'blocks', line: 'Separated parts of a track' },
  { key: 'pack', label: 'Sound pack', plural: 'Sound packs', group: 'blocks', line: 'A set of sounds that belong together' },
] as const satisfies readonly { key: string; label: string; plural: string; group: SoundGroup; line: string }[];
export type SoundKind = (typeof SOUND_KINDS)[number]['key'];
const BY_KEY = new Map<string, (typeof SOUND_KINDS)[number]>(SOUND_KINDS.map((k) => [k.key, k]));
export const isKind = (v: unknown): v is SoundKind => typeof v === 'string' && BY_KEY.has(v);
/** The stored value of a row: unknown or empty is an unfinished song, as every Demo was. */
export const kindOf = (r: { kind?: string | null } | string | null | undefined): SoundKind => {
  const v = typeof r === 'string' ? r : r?.kind;
  return isKind(v) ? v : 'demo';
};
export const kindLabel = (k: unknown) => BY_KEY.get(kindOf(typeof k === 'string' ? k : null))!.label;
export const kindPlural = (k: unknown) => BY_KEY.get(kindOf(typeof k === 'string' ? k : null))!.plural;
export const kindGroup = (k: unknown): SoundGroup => BY_KEY.get(kindOf(typeof k === 'string' ? k : null))!.group;
export const isSongKind = (k: unknown) => kindGroup(k) === 'songs';
/** A one-shot has no tempo worth asking for. */
export const hasTempo = (k: unknown) => kindOf(typeof k === 'string' ? k : null) !== 'oneshot';
/** Stored "a,b" to known kinds, in the catalogue's order, no repeats. */
export const parseKinds = (v: unknown): SoundKind[] => {
  const set = new Set(Array.isArray(v) ? v.map(String) : String(v ?? '').split(','));
  return SOUND_KINDS.map((k) => k.key).filter((k) => set.has(k));
};

export const MOODS = ['dark', 'warm', 'dreamy', 'hard', 'uplifting', 'moody', 'smooth', 'bright'] as const;
export const INSTRUMENTS = ['guitar', 'keys', 'drums', 'bass', 'strings', 'synth', 'vocals', 'brass', 'woodwind', 'percussion'] as const;
export type Mood = (typeof MOODS)[number];
export type Instrument = (typeof INSTRUMENTS)[number];
export const moodLabel = (k: string) => (k ? k[0]!.toUpperCase() + k.slice(1) : '');
export const instrumentLabel = moodLabel;
export const pickMood = (v: unknown): Mood | '' => { const s = String(v ?? '').toLowerCase().trim(); return (MOODS as readonly string[]).includes(s) ? (s as Mood) : ''; };
export const pickInstrument = (v: unknown): Instrument | '' => { const s = String(v ?? '').toLowerCase().trim(); return (INSTRUMENTS as readonly string[]).includes(s) ? (s as Instrument) : ''; };

// ---------- musical keys ----------

const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export interface MusicalKey { note: string; mode: 'major' | 'minor'; semi: number }
/**
 * "d min", "Dm", "D minor", "F# maj", "Bb" to { note: 'D', mode: 'minor' } ... Flats and sharps keep their spelling;
 * `sameKey` compares the sound (Bb = A#). A lone note ("D") is major. Anything else is not a key (null).
 */
export function parseKey(v: unknown): MusicalKey | null {
  const m = /^\s*([A-Ga-g])\s*([#♯b♭]?)\s*(major|maj|minor|min|m)?\s*$/.exec(String(v ?? ''));
  if (!m) return null;
  const letter = m[1]!.toUpperCase(), acc = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2] ?? '';
  const mode = m[3] && /^m(in|inor)?$/i.test(m[3]) && m[3].toLowerCase() !== 'maj' ? 'minor' : 'major';
  const semi = (SEMI[letter]! + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12) % 12;
  return { note: letter + acc, mode, semi };
}
/** The canonical text of a key ("D minor", "F# major"), or '' when the text is not a key. */
export const normKey = (v: unknown): string => { const k = parseKey(v); return k ? k.note + ' ' + k.mode : ''; };
/** Enharmonic equality: Bb major is A# major. */
export const sameKey = (a: unknown, b: unknown): boolean => { const x = parseKey(a), y = parseKey(b); return !!x && !!y && x.semi === y.semi && x.mode === y.mode; };
export const KEY_NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

// ---------- the search sentence ----------

export interface SoundContext { cities: string[]; genres: string[]; specialties: { key: string; label: string; words: string[] }[] }
export interface QueryChip { label: string; words: string }
export interface SoundFacts {
  bpm?: { min: number; max: number };
  key?: { note: string; mode: 'major' | 'minor'; label: string };
  kinds?: SoundKind[];
  instrument?: Instrument;
  genre?: string;
  mood?: Mood;
  city?: string;
  specialty?: string;
  priceMax?: number;
}
export type SearchScope = 'demos' | 'services' | 'people' | null;
export interface ParsedQuery { facts: SoundFacts; rest: string; scope: SearchScope; chips: QueryChip[] }

const STOP = new Set(['in', 'a', 'an', 'the', 'for', 'and', 'with', 'of', 'some', 'to', 'on', 'at', 'near', 'by', 'sounds', 'sound', 'people']);
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const flex = (s: string) => reEsc(s.toLowerCase()).replace(/(?:\\-|\s)+/g, '[- ]?');

/**
 * Reads a typed search for facts it can be sure of, with no network and nothing learned. What it does not recognise
 * stays in `rest` as plain words. It never reads a gender or any other trait of a person: "female" is just a word.
 * `scope` suggests where the facts belong; each chip carries the words it came from so the page can take it away.
 */
export function parseSoundQuery(q: string, ctx: SoundContext = { cities: [], genres: [], specialties: [] }): ParsedQuery {
  const src = String(q ?? '').slice(0, 200);
  const low = src.toLowerCase();
  let work = low.length === src.length ? low : src;
  const facts: SoundFacts = {};
  const chips: QueryChip[] = [];
  const blank = (i: number, n: number) => { work = work.slice(0, i) + ' '.repeat(n) + work.slice(i + n); };
  /** Finds the first match, records it when `make` accepts it, and blanks its words. */
  const eat = (re: RegExp, make: (m: RegExpExecArray) => QueryChip | null) => {
    const g = new RegExp(re.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = g.exec(work))) {
      if (!m[0].length) { g.lastIndex++; continue; }
      const chip = make(m);
      if (!chip) continue;
      chips.push({ label: chip.label, words: src.slice(m.index, m.index + m[0].length).trim() });
      blank(m.index, m[0].length);
      g.lastIndex = m.index + m[0].length;
    }
  };
  const bpmOk = (n: number) => n >= 30 && n <= 300;

  eat(/\b(?:under|below|less than|up to|max)\s*\$?\s*(\d{1,5})\b/, (m) => { if (facts.priceMax != null) return null; facts.priceMax = +m[1]!; return { label: 'Under $' + m[1], words: '' }; });
  eat(/\b(\d{2,3})\s*(?:-|–|to)\s*(\d{2,3})\s*bpm\b/, (m) => {
    const a = +m[1]!, b = +m[2]!;
    if (facts.bpm || !bpmOk(a) || !bpmOk(b)) return null;
    facts.bpm = { min: Math.min(a, b), max: Math.max(a, b) };
    return { label: facts.bpm.min + ' to ' + facts.bpm.max + ' BPM', words: '' };
  });
  eat(/\b(\d{2,3})\s*bpm\b/, (m) => {
    const n = +m[1]!;
    if (facts.bpm || !bpmOk(n)) return null;
    facts.bpm = { min: n - 2, max: n + 2 };
    return { label: n + ' BPM', words: '' };
  });
  const setKey = (note: string, acc: string, mode: string) => {
    if (facts.key) return null;
    const k = parseKey(note + acc + ' ' + mode);
    if (!k) return null;
    facts.key = { note: k.note, mode: k.mode, label: k.note + ' ' + k.mode };
    return { label: facts.key.label, words: '' };
  };
  eat(/\b(?:in\s+)?([a-g])\s?([#♯b♭]?)\s*(major|minor|maj|min)\b(?:\s+keys?\b)?/, (m) => setKey(m[1]!, m[2]!, m[3]!));
  eat(/\bin\s+([a-g])([#b]?)m\b/, (m) => setKey(m[1]!, m[2]!, 'minor'));

  for (const s of ctx.specialties) {
    const words = [...s.words, s.label].map((w) => w.toLowerCase()).sort((a, b) => b.length - a.length);
    eat(new RegExp('\\b(?:' + words.map(flex).join('|') + ')s?\\b'), () => (facts.specialty ? null : ((facts.specialty = s.key), { label: s.label, words: '' })));
  }

  const kinds: SoundKind[] = [];
  const kind = (label: string, ...ks: SoundKind[]) => () => { for (const k of ks) if (!kinds.includes(k)) kinds.push(k); return { label, words: '' }; };
  eat(/\bopen verses?\b/, kind('Open verse', 'verse'));
  eat(/\bone[- ]?shots?\b/, kind('One-shot', 'oneshot'));
  eat(/\bdrum loops?\b/, kind('Drum loop', 'drums'));
  eat(/\bmelodic loops?\b/, kind('Melodic loop', 'melody'));
  eat(/\b(?:vocal samples?|acap+ellas?)\b/, kind('Vocal', 'vocal'));
  eat(/\b(?:sound )?packs?\b/, kind('Sound pack', 'pack'));
  eat(/\bstems?\b/, kind('Stems', 'stem'));
  eat(/\b(?:instrumentals?|beats?)\b/, kind('Instrumental', 'beat'));
  eat(/\b(?:unfinished(?: songs?)?|demos?)\b/, kind('Unfinished song', 'demo'));
  eat(/\bremix(?:es)?\b/, kind('Remix opportunity', 'remix'));
  eat(/\bsamples?\b/, kind('Sample', 'sample'));
  let looped = -1;
  eat(/\bloops?\b/, () => { looped = chips.length; return { label: 'Loops', words: '' }; });

  const INST: Record<string, Instrument> = { guitar: 'guitar', guitars: 'guitar', keys: 'keys', keyboard: 'keys', keyboards: 'keys', piano: 'keys', rhodes: 'keys', drums: 'drums', bass: 'bass',
    strings: 'strings', synth: 'synth', synths: 'synth', vocals: 'vocals', brass: 'brass', horns: 'brass', horn: 'brass', woodwind: 'woodwind', woodwinds: 'woodwind', flute: 'woodwind', sax: 'woodwind', percussion: 'percussion' };
  eat(new RegExp('\\b(' + Object.keys(INST).join('|') + ')\\b'), (m) => (facts.instrument ? null : ((facts.instrument = INST[m[1]!.toLowerCase()]), { label: instrumentLabel(facts.instrument!), words: '' })));
  const genres = [...ctx.genres].sort((a, b) => b.length - a.length);
  if (genres.length) eat(new RegExp('\\b(' + genres.map(flex).join('|') + ')\\b'), (m) => {
    if (facts.genre) return null;
    const g = genres.find((x) => new RegExp('^' + flex(x) + '$', 'i').test(m[1]!)) ?? m[1]!;
    facts.genre = g;
    return { label: g, words: '' };
  });
  eat(new RegExp('\\b(' + MOODS.join('|') + ')\\b'), (m) => (facts.mood ? null : ((facts.mood = m[1]!.toLowerCase() as Mood), { label: moodLabel(facts.mood), words: '' })));
  const cities = [...ctx.cities].sort((a, b) => b.length - a.length);
  if (cities.length) eat(new RegExp('\\b(?:(?:in|near)\\s+)?(' + cities.map(flex).join('|') + ')\\b'), (m) => {
    if (facts.city) return null;
    facts.city = cities.find((x) => new RegExp('^' + flex(x) + '$', 'i').test(m[1]!)) ?? m[1]!;
    return { label: facts.city, words: '' };
  });
  // A bare 60 to 200 counts as a tempo only beside a word that says it is a sound.
  if (!facts.bpm && (kinds.length || facts.instrument || facts.genre || facts.mood)) {
    eat(/\b(\d{2,3})\b/, (m) => { const n = +m[1]!; if (facts.bpm || n < 60 || n > 200) return null; facts.bpm = { min: n - 2, max: n + 2 }; return { label: n + ' BPM', words: '' }; });
  }

  // "loops" on its own is melodic and drum loops; with an instrument it is that kind of loop.
  if (looped >= 0) {
    const ks: SoundKind[] = facts.instrument === 'drums' || facts.instrument === 'percussion' ? ['drums'] : facts.instrument ? ['melody'] : ['melody', 'drums'];
    for (const k of ks) if (!kinds.includes(k)) kinds.push(k);
    chips[looped]!.label = ks.length === 2 ? 'Loops' : kindLabel(ks[0]);
  }
  if (kinds.length) facts.kinds = SOUND_KINDS.map((k) => k.key).filter((k) => kinds.includes(k));

  // Take the remaining words from the original text so they keep their case.
  const restWords: string[] = [];
  let pos = 0;
  for (const w of work.split(/(\s+)/)) {
    if (w && !/^\s+$/.test(w) && !STOP.has(w.toLowerCase())) restWords.push(src.slice(pos, pos + w.length));
    pos += w.length;
  }

  const soundFacts = !!(facts.bpm || facts.key || facts.kinds || facts.instrument || facts.mood);
  const scope: SearchScope = soundFacts ? 'demos'
    : facts.priceMax != null ? 'services'
    : facts.specialty || facts.city ? 'people' : null;
  return { facts, rest: restWords.join(' '), scope, chips };
}

/** Takes a chip's words out of a typed query. */
export function removeWords(q: string, words: string): string {
  const i = words ? q.toLowerCase().indexOf(words.toLowerCase()) : -1;
  return (i < 0 ? q : q.slice(0, i) + ' ' + q.slice(i + words.length)).replace(/\s+/g, ' ').trim();
}
