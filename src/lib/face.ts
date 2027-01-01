/**
 * What stands in for a member with no photograph (Bogo 2027-01-01: "more sophisticated default avatars that complement the
 * monochromatic interface and still allow members to be visually distinguished"). Their initials on one of six graphites,
 * both read from the name, so someone looks the same on every screen and no two people beside each other look like the same
 * empty circle. No colour and no silhouette: a photograph is always the strongest thing in a row. Drawn by
 * `.st-blank[data-i]` in system.css; an element with no name to read keeps the quiet Opus mark.
 * SUPERSEDES "never initials" for people only: a place, a group or a work still has its picture or the mark.
 */
export const TONES = 6;

/** "Pia Producer" to "PP", "Scenic" to "S", "DJ Kool Herc" to "DH". Nothing readable in it: nothing. */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').normalize('NFC').match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’.-]*/gu) ?? [];
  if (!words.length) return '';
  const first = (w: string) => [...w][0]!.toLocaleUpperCase('en-US').slice(0, 2);
  return words.length === 1 ? first(words[0]!) : first(words[0]!) + first(words[words.length - 1]!);
}
export function tone(name: string | null | undefined): number {
  let h = 2166136261;
  for (const c of (name ?? '').trim().toLowerCase()) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) % TONES;
}
/** For a tag built as a string: put beside `st-blank`. Empty when there is a photo or no name. */
export const faceAttrs = (name: string | null | undefined, photo?: string | null): string => {
  const i = photo ? '' : initials(name);
  return i ? ` data-i="${i.replace(/[^\p{L}\p{N}]/gu, '')}" data-tone="${tone(name)}"` : '';
};
/** The same, to spread on an element in a page. */
export const faceProps = (name: string | null | undefined, photo?: string | null): Record<string, string | undefined> => {
  const i = photo ? '' : initials(name);
  return i ? { 'data-i': i, 'data-tone': String(tone(name)) } : {};
};
/** And for an element a script already holds; takes them off again when a photo arrives. */
export function setFace(el: HTMLElement, name: string | null | undefined, photo?: string | null): void {
  const i = photo ? '' : initials(name);
  if (i) { el.dataset.i = i; el.dataset.tone = String(tone(name)); } else { delete el.dataset.i; delete el.dataset.tone; }
}
