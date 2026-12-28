/**
 * What a work is, for every kind of creative (Bogo 2026-12-26: a photographer's profile must feel as complete as a
 * recording artist's). A music release has a `kind` (single, EP, album, mixtape) and no medium; everything else has a
 * medium. Keys are stored in `releases.medium`: only ever added, never renamed. Tests: tests/mediums.test.ts.
 */
import { RELEASE_KINDS, type CreditRole, type ReleaseKind } from '../data/music.ts';
import { recognise } from './highlights.ts';

export interface MediumSpec {
  label: string;
  /** What the mark on a tile says about how it opens. */
  mark: 'music' | 'video' | 'images' | 'project';
  /** Roles offered first when it is added; the first is the one chosen. */
  roles: readonly CreditRole[];
  /** What the link field asks for; empty = no link asked. */
  link: string;
}
export const MEDIUMS = {
  'music-video': { label: 'Music video', mark: 'video', roles: ['video-director', 'cinematographer', 'editor', 'primary-artist', 'video-producer'], link: 'YouTube or Vimeo link' },
  film: { label: 'Film', mark: 'video', roles: ['video-director', 'cinematographer', 'editor', 'writer', 'video-producer', 'actor'], link: 'YouTube or Vimeo link' },
  video: { label: 'Video', mark: 'video', roles: ['video-director', 'editor', 'cinematographer', 'video-producer'], link: 'YouTube or Vimeo link' },
  photography: { label: 'Photography', mark: 'images', roles: ['photographer', 'retoucher', 'model', 'stylist'], link: '' },
  design: { label: 'Design', mark: 'images', roles: ['graphic-designer', 'artwork', 'illustrator'], link: 'Project link' },
  artwork: { label: 'Cover artwork', mark: 'images', roles: ['artwork', 'graphic-designer', 'illustrator', 'photographer'], link: '' },
  fashion: { label: 'Fashion', mark: 'images', roles: ['fashion-designer', 'stylist', 'model', 'makeup-artist'], link: 'Project link' },
  campaign: { label: 'Campaign', mark: 'project', roles: ['creative-director', 'photographer', 'video-director', 'graphic-designer'], link: 'Campaign link' },
  direction: { label: 'Creative direction', mark: 'project', roles: ['creative-director', 'video-director', 'stylist'], link: 'Project link' },
  project: { label: 'Project', mark: 'project', roles: ['creator', 'creative-director', 'writer'], link: 'Project link' },
} as const satisfies Record<string, MediumSpec>;
export type Medium = keyof typeof MEDIUMS;
export const MEDIUM_KEYS = Object.keys(MEDIUMS) as Medium[];
export const isMedium = (v: unknown): v is Medium => typeof v === 'string' && Object.hasOwn(MEDIUMS, v);

/** "Album", "Photography": the one word a work goes by, wherever it is listed. */
export const workKind = (r: { kind: ReleaseKind | string; medium?: string | null }): string =>
  isMedium(r.medium) ? MEDIUMS[r.medium].label : RELEASE_KINDS[r.kind as ReleaseKind] ?? 'Work';
export const markOf = (medium: string | null | undefined): MediumSpec['mark'] => (isMedium(medium) ? MEDIUMS[medium].mark : 'music');

export interface Shot { k: string; w: number; h: number }
export interface WorkMedia { url: string; shots: Shot[] }
export const SHOTS_MAX = 20;

/** The stored column, read back: only keys that belong to this work, only an https link. */
export function readMedia(raw: string | null | undefined, workId: string): WorkMedia {
  let o: Record<string, unknown> = {};
  try { const v: unknown = raw ? JSON.parse(raw) : {}; if (v && typeof v === 'object') o = v as Record<string, unknown>; } catch { /* nothing */ }
  const n = (v: unknown) => { const x = Math.round(Number(v)); return x > 0 && x < 20000 ? x : 0; };
  const shots: Shot[] = [];
  for (const s of Array.isArray(o.shots) ? o.shots : []) {
    const k = (s as { k?: unknown } | null)?.k;
    if (typeof k === 'string' && k.startsWith('r/' + workId + '/shot-') && shots.length < SHOTS_MAX) shots.push({ k, w: n((s as Shot).w), h: n((s as Shot).h) });
  }
  const url = typeof o.url === 'string' ? recognise(o.url)?.href ?? '' : '';
  return { url, shots };
}
