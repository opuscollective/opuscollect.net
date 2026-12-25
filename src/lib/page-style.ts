/**
 * The look a member gives their page: an accent colour and a backdrop. Both come from a fixed Opus
 * palette so every page stays inside the design system. The same choice styles the profile and the
 * link-in-bio page. Keys are saved in page settings; keep them stable.
 */
export interface Accent { key: string; label: string; h: number; s: number }

export const ACCENTS: readonly Accent[] = [
  { key: 'ice', label: 'Ice', h: 213, s: 62 },
  { key: 'periwinkle', label: 'Periwinkle', h: 228, s: 90 },
  { key: 'violet', label: 'Violet', h: 268, s: 70 },
  { key: 'rose', label: 'Rose', h: 338, s: 72 },
  { key: 'ember', label: 'Ember', h: 16, s: 82 },
  { key: 'sand', label: 'Sand', h: 36, s: 46 },
  { key: 'moss', label: 'Moss', h: 152, s: 34 },
  { key: 'teal', label: 'Teal', h: 186, s: 60 },
  { key: 'mono', label: 'Mono', h: 240, s: 0 },
];

export interface Backdrop { key: string; label: string }

/** Backdrops are drawn in CSS (crisp at any size). A banner photo, when uploaded, sits on top of the banner. */
export const BACKDROPS: readonly Backdrop[] = [
  { key: 'aura', label: 'Aura' },
  { key: 'horizon', label: 'Horizon' },
  { key: 'waves', label: 'Waves' },
  { key: 'grid', label: 'Grid' },
  { key: 'spotlight', label: 'Spotlight' },
  { key: 'plain', label: 'Plain' },
];

export const DEFAULT_ACCENT = 'ice';
export const DEFAULT_BACKDROP = 'aura';

export interface PageStyle { accent: Accent; backdrop: string; css: string }

/** Resolve saved keys to a style. An unknown key (the retired Founder gold too) falls back. The same choices for everyone (Bogo 2026-12-25). */
export function pageStyle(accentKey: string | null | undefined, backdropKey: string | null | undefined): PageStyle {
  const accent = ACCENTS.find((a) => a.key === accentKey) ?? ACCENTS.find((a) => a.key === DEFAULT_ACCENT)!;
  const backdrop = (BACKDROPS.find((b) => b.key === backdropKey) ?? BACKDROPS.find((b) => b.key === DEFAULT_BACKDROP)!).key;
  return { accent, backdrop, css: `--pf-h:${accent.h};--pf-s:${accent.s}%` };
}
