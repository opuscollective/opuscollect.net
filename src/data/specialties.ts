/**
 * Specialties: the professional roles a member works in.
 * A member has one Primary Specialty and any number of additional specialties.
 * Specialty (what you do) and Genre (the music you make) are separate on purpose.
 * Opus is for every creative (Bogo 2026-12-19); music stays the main audience and leads every list.
 *
 * The list itself lives in src/data/taxonomy.ts (disciplines, families, search words, layouts). This file keeps the
 * names the app already used, derived from it.
 *
 * Keys are stable identifiers stored in the database and used in URLs (?specialty=producer).
 * Never rename a key; change the label instead.
 */
import { DISCIPLINES, TAXONOMY, SPECIALTY_BY_ID } from './taxonomy.ts';

/** A specialty id from the taxonomy. */
export type Specialty = string;

export const SPECIALTY_KEYS: readonly Specialty[] = TAXONOMY.map((s) => s.id);

export const SPECIALTIES: Record<Specialty, { label: string; plural: string; blurb: string }> = Object.fromEntries(
  TAXONOMY.map((s) => [s.id, { label: s.label, plural: s.plural, blurb: s.blurb }]),
);

/** The specialties by home discipline, core roles first, for pickers and filters. Every key is in exactly one group. */
export const SPECIALTY_GROUPS: { key: string; label: string; items: readonly Specialty[]; core: readonly Specialty[] }[] = DISCIPLINES.map((d) => {
  const items = TAXONOMY.filter((s) => s.disciplines[0] === d.id);
  return { key: d.id, label: d.label, items: items.map((s) => s.id), core: items.filter((s) => s.core).map((s) => s.id) };
}).filter((g) => g.items.length > 0);

/** Extra words a type-to-search picker matches for a specialty (lower case). */
export const SPECIALTY_WORDS: Partial<Record<Specialty, string[]>> = Object.fromEntries(
  TAXONOMY.filter((s) => s.words.length).map((s) => [s.id, s.words]),
);

/** Whether a specialty is a music or audio role (the ones Works, credits and Sounds are built around). */
export const isMusicSpecialty = (s: Specialty | string) => SPECIALTY_BY_ID.get(s)?.layout === 'audio';

/** Old URL values (from the "discipline" era) mapped to current keys. */
const LEGACY: Record<string, Specialty> = { 'multi-disciplinary': 'recording-artist' };

export function toSpecialty(v: string | null | undefined): Specialty | '' {
  if (!v) return '';
  if (SPECIALTY_BY_ID.has(v)) return v;
  return LEGACY[v] ?? '';
}

/** Primary first, then additional, without duplicates. */
export const allSpecialties = (primary: Specialty, additional: Specialty[] = []) => [primary, ...additional.filter((s) => s !== primary)];
