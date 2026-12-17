/**
 * The Explore filters of /sounds as plain GET parameters (shareable, working without a script). Pure: the page reads
 * them with `readSoundQuery`, the server only ever sees the narrowing `filter` they make, and the chips under the
 * controls are drawn from `activeChips`.
 */
import { INSTRUMENTS, MOODS, SOUND_KINDS, instrumentLabel, isKind, kindPlural, moodLabel, normKey, pickInstrument, pickMood, type SoundKind } from './sounds.ts';
import { NEEDS, needLabel } from './demos.ts';

export interface SoundQuery {
  kind: SoundKind | ''; bpmMin: number | null; bpmMax: number | null; exact: boolean; key: string; genre: string; mood: string; instrument: string; needs: boolean; need: string; q: string;
}
const num = (v: string | null) => { const n = Math.round(Number(v)); return v && Number.isFinite(n) && n >= 30 && n <= 300 ? n : null; };

export function readSoundQuery(sp: URLSearchParams): SoundQuery {
  const kind = sp.get('kind') ?? '';
  const exact = sp.get('exact') === '1';
  const lo = num(sp.get('bpm_min')), hi = num(sp.get('bpm_max'));
  const mode = sp.get('key_mode') === 'minor' ? 'minor' : 'major';
  const note = sp.get('key_note') ?? '';
  return {
    kind: isKind(kind) ? kind : '',
    bpmMin: exact ? (lo ?? hi) : lo, bpmMax: exact ? null : hi, exact: exact && (lo ?? hi) != null,
    key: note ? normKey(note + ' ' + mode) : '',
    genre: (sp.get('genre') ?? '').trim().slice(0, 40),
    mood: pickMood(sp.get('mood')), instrument: pickInstrument(sp.get('instrument')),
    needs: sp.get('needs') === '1',
    need: NEEDS.some(([k]) => k === sp.get('need')) ? sp.get('need')! : '',
    q: (sp.get('q') ?? '').trim().slice(0, 60),
  };
}

/** What the server's public list takes: exact tempo is plus or minus two, as in the search sentence. */
export function toFilter(q: SoundQuery) {
  const ex = q.exact && q.bpmMin != null;
  return {
    kinds: q.kind ? [q.kind] : undefined,
    bpmMin: ex ? q.bpmMin! - 2 : q.bpmMin ?? undefined, bpmMax: ex ? q.bpmMin! + 2 : q.bpmMax ?? undefined,
    key: q.key || undefined, genre: q.genre || undefined, mood: q.mood || undefined, instrument: q.instrument || undefined,
    needs: q.needs || undefined, q: q.q || undefined,
  };
}

export interface ActiveChip { label: string; drop: string[] }
/** One removable chip per active filter; `drop` lists the parameters taking it away. */
export function activeChips(q: SoundQuery): ActiveChip[] {
  const out: ActiveChip[] = [];
  if (q.kind) out.push({ label: kindPlural(q.kind), drop: ['kind'] });
  if (q.bpmMin != null || q.bpmMax != null) {
    out.push({ label: q.exact ? q.bpmMin + ' BPM' : q.bpmMin != null && q.bpmMax != null ? q.bpmMin + ' to ' + q.bpmMax + ' BPM' : q.bpmMin != null ? q.bpmMin + ' BPM and up' : 'Up to ' + q.bpmMax + ' BPM', drop: ['bpm_min', 'bpm_max', 'exact'] });
  }
  if (q.key) out.push({ label: q.key, drop: ['key_note', 'key_mode'] });
  if (q.genre) out.push({ label: q.genre, drop: ['genre'] });
  if (q.mood) out.push({ label: moodLabel(q.mood), drop: ['mood'] });
  if (q.instrument) out.push({ label: instrumentLabel(q.instrument), drop: ['instrument'] });
  if (q.needs) out.push({ label: 'Open to collaborate', drop: ['needs'] });
  if (q.need) out.push({ label: 'Needs ' + needLabel(q.need).toLowerCase(), drop: ['need'] });
  if (q.q) out.push({ label: '“' + q.q + '”', drop: ['q'] });
  return out;
}
/** The parameters that are not filters (tab) stay; the dropped ones go. */
export function hrefWithout(base: string, sp: URLSearchParams, drop: string[]): string {
  const n = new URLSearchParams(sp);
  for (const d of drop) n.delete(d);
  const s = n.toString();
  return s ? base + '?' + s : base;
}
export const FILTER_PARAMS = ['kind', 'bpm_min', 'bpm_max', 'exact', 'key_note', 'key_mode', 'genre', 'mood', 'instrument', 'needs', 'need', 'q'];
export { SOUND_KINDS, MOODS, INSTRUMENTS };
