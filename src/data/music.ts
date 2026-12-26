/**
 * Opus Music vocabulary: release types, credit roles and moods.
 * Keys are stored in the database. Never rename a key; change the label instead.
 */
import type { Specialty } from './specialties';

export const RELEASE_KINDS = { single: 'Single', ep: 'EP', album: 'Album', mixtape: 'Mixtape' } as const;
export type ReleaseKind = keyof typeof RELEASE_KINDS;

/** What kind of contribution a role is. Credits are read in this order: who performed, wrote, produced and shaped the sound, then how it looks. */
export const CREDIT_GROUPS = { performance: 'Performance', writing: 'Writing', production: 'Production', engineering: 'Engineering', visual: 'Artwork and film', other: 'Everything else' } as const;
export type CreditGroup = keyof typeof CREDIT_GROUPS;
export const CREDIT_GROUP_KEYS = Object.keys(CREDIT_GROUPS) as CreditGroup[];

/**
 * Credit roles, in the order they are read. `finds` is the specialty to search World for when a release needs this role,
 * so "I need a mixing engineer" searches Mixing Engineers. `by` is how a song's credits say it ("Produced by").
 * `whole` marks what usually belongs to a whole project rather than to one song.
 */
export const CREDIT_ROLES = {
  'primary-artist': { label: 'Primary Artist', by: 'Performed by', group: 'performance', finds: ['recording-artist', 'vocalist'] },
  'featured-artist': { label: 'Featured Artist', by: 'Featuring', group: 'performance', finds: ['recording-artist', 'vocalist'] },
  vocalist: { label: 'Vocalist', by: 'Vocals by', group: 'performance', finds: ['vocalist'] },
  'background-vocalist': { label: 'Background Vocalist', by: 'Background vocals by', group: 'performance', finds: ['vocalist'] },
  instrumentalist: { label: 'Instrumentalist', by: 'Instruments by', group: 'performance', finds: ['instrumentalist'] },
  songwriter: { label: 'Songwriter', by: 'Written by', group: 'writing', finds: ['songwriter'] },
  composer: { label: 'Composer', by: 'Composed by', group: 'writing', finds: ['composer'] },
  lyricist: { label: 'Lyricist', by: 'Lyrics by', group: 'writing', finds: ['songwriter'] },
  arranger: { label: 'Arranger', by: 'Arranged by', group: 'writing', finds: ['arranger', 'composer'] },
  producer: { label: 'Producer', by: 'Produced by', group: 'production', finds: ['producer'] },
  'co-producer': { label: 'Co-Producer', by: 'Co-produced by', group: 'production', finds: ['producer'] },
  'additional-producer': { label: 'Additional Producer', by: 'Additional production by', group: 'production', finds: ['producer'] },
  'vocal-producer': { label: 'Vocal Producer', by: 'Vocals produced by', group: 'production', finds: ['producer'] },
  programmer: { label: 'Programmer', by: 'Programmed by', group: 'production', finds: ['producer'] },
  'executive-producer': { label: 'Executive Producer', by: 'Executive produced by', group: 'production', finds: [], whole: true },
  'recording-engineer': { label: 'Recording Engineer', by: 'Recorded by', group: 'engineering', finds: ['audio-engineer'] },
  'mixing-engineer': { label: 'Mixing Engineer', by: 'Mixed by', group: 'engineering', finds: ['mixing-engineer'] },
  'mastering-engineer': { label: 'Mastering Engineer', by: 'Mastered by', group: 'engineering', finds: ['mastering-engineer'] },
  'assistant-engineer': { label: 'Assistant Engineer', by: 'Assistant engineering by', group: 'engineering', finds: ['audio-engineer'] },
  artwork: { label: 'Artwork & Design', by: 'Artwork by', group: 'visual', finds: [], whole: true },
  'video-director': { label: 'Video Director', by: 'Video directed by', group: 'visual', finds: [] },
  // Everyone else a work needs (Bogo 2026-12-26: Works and Credits hold every medium). Keys are only added.
  'creative-director': { label: 'Creative Director', by: 'Creative direction by', group: 'visual', finds: [], whole: true },
  photographer: { label: 'Photographer', by: 'Photographed by', group: 'visual', finds: [], whole: true },
  cinematographer: { label: 'Cinematographer', by: 'Shot by', group: 'visual', finds: [] },
  editor: { label: 'Editor', by: 'Edited by', group: 'visual', finds: [] },
  'video-producer': { label: 'Video Producer', by: 'Video produced by', group: 'visual', finds: [] },
  'graphic-designer': { label: 'Graphic Designer', by: 'Designed by', group: 'visual', finds: [], whole: true },
  illustrator: { label: 'Illustrator', by: 'Illustrated by', group: 'visual', finds: [], whole: true },
  'fashion-designer': { label: 'Fashion Designer', by: 'Fashion by', group: 'visual', finds: [], whole: true },
  stylist: { label: 'Stylist', by: 'Styled by', group: 'visual', finds: [], whole: true },
  'makeup-artist': { label: 'Makeup Artist', by: 'Makeup by', group: 'visual', finds: [], whole: true },
  model: { label: 'Model', by: 'Modelled by', group: 'visual', finds: [], whole: true },
  actor: { label: 'Actor', by: 'Acted by', group: 'visual', finds: [] },
  retoucher: { label: 'Retoucher', by: 'Retouched by', group: 'visual', finds: [], whole: true },
  writer: { label: 'Writer', by: 'Words by', group: 'other', finds: [] },
  creator: { label: 'Creator', by: 'Created by', group: 'other', finds: [] },
  'a-and-r': { label: 'A&R', by: 'A&R by', group: 'other', finds: [], whole: true },
  publisher: { label: 'Publisher', by: 'Published by', group: 'other', finds: [] },
} as const satisfies Record<string, { label: string; by: string; group: CreditGroup; finds: readonly Specialty[]; whole?: boolean }>;
export type CreditRole = keyof typeof CREDIT_ROLES;
export const CREDIT_ROLE_KEYS = Object.keys(CREDIT_ROLES) as CreditRole[];
/** The roles a song asks about first. The full list is offered wherever a work of any medium is credited. */
export const MUSIC_ROLE_KEYS: CreditRole[] = ['primary-artist', 'featured-artist', 'producer', 'co-producer', 'songwriter', 'vocalist', 'instrumentalist', 'arranger',
  'recording-engineer', 'mixing-engineer', 'mastering-engineer', 'executive-producer', 'artwork', 'video-director'];
export const isCreditRole = (v: unknown): v is CreditRole => typeof v === 'string' && Object.hasOwn(CREDIT_ROLES, v);
export const roleLabel = (r: string) => (isCreditRole(r) ? CREDIT_ROLES[r].label : r);
export const roleBy = (r: string) => (isCreditRole(r) ? CREDIT_ROLES[r].by : r);
export const roleGroup = (r: string): CreditGroup => (isCreditRole(r) ? CREDIT_ROLES[r].group : 'other');
export const roleIsWhole = (r: string) => isCreditRole(r) && 'whole' in CREDIT_ROLES[r];

/** The vibe of a release. Members pick up the moods of the releases they're confirmed on. */
export const MOODS = [
  'Atmospheric', 'Dark', 'Dreamy', 'Energetic', 'Experimental', 'Gritty', 'Hype', 'Introspective', 'Laid-back',
  'Melodic', 'Moody', 'Nostalgic', 'Romantic', 'Smooth', 'Soulful', 'Spiritual', 'Triumphant', 'Uplifting',
] as const;
export type Mood = (typeof MOODS)[number];

export const RELEASE_LINK_KEYS = ['spotify', 'appleMusic', 'youtube', 'soundcloud', 'other'] as const;
export type ReleaseLinkKey = (typeof RELEASE_LINK_KEYS)[number];
export const RELEASE_LINK_LABEL: Record<ReleaseLinkKey, string> = {
  spotify: 'Spotify', appleMusic: 'Apple Music', youtube: 'YouTube', soundcloud: 'SoundCloud', other: 'Other link',
};

export const LIMITS = { genres: 3, moods: 5, tracks: 100, credits: 1500, releases: 200 } as const;
