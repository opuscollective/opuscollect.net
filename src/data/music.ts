/**
 * Opus Music vocabulary: release types, credit roles and moods.
 * Keys are stored in the database. Never rename a key; change the label instead.
 */
import type { Specialty } from './specialties';

export const RELEASE_KINDS = { single: 'Single', ep: 'EP', album: 'Album', mixtape: 'Mixtape' } as const;
export type ReleaseKind = keyof typeof RELEASE_KINDS;

/** What kind of contribution a role is. Credits are read in this order (the industry's: who performed, who wrote, who made the record, who shaped the sound, who made it look like something). */
export const CREDIT_GROUPS = {
  performance: 'Performance',
  writing: 'Writing & arrangement',
  production: 'Production',
  engineering: 'Engineering',
  visual: 'Artwork & visuals',
  other: 'Other',
} as const;
export type CreditGroup = keyof typeof CREDIT_GROUPS;
export const CREDIT_GROUP_KEYS = Object.keys(CREDIT_GROUPS) as CreditGroup[];

/**
 * Credit roles, in the order they are read. `finds` is the specialty to search World for when a release needs this
 * role, so "I need a mixing engineer" searches Mixing Engineers. `group` is the kind of contribution. Roles are stored
 * as plain text on a credit, so adding one needs no migration; a key no longer listed here still shows by its own name.
 */
export const CREDIT_ROLES = {
  'primary-artist': { label: 'Primary Artist', group: 'performance', finds: ['recording-artist', 'vocalist'] },
  'featured-artist': { label: 'Featured Artist', group: 'performance', finds: ['recording-artist', 'vocalist'] },
  vocalist: { label: 'Vocalist', group: 'performance', finds: ['vocalist'] },
  'background-vocalist': { label: 'Background Vocalist', group: 'performance', finds: ['vocalist'] },
  instrumentalist: { label: 'Instrumentalist', group: 'performance', finds: ['instrumentalist'] },
  songwriter: { label: 'Songwriter', group: 'writing', finds: ['songwriter'] },
  composer: { label: 'Composer', group: 'writing', finds: ['composer'] },
  lyricist: { label: 'Lyricist', group: 'writing', finds: ['songwriter'] },
  arranger: { label: 'Arranger', group: 'writing', finds: ['arranger', 'composer'] },
  producer: { label: 'Producer', group: 'production', finds: ['producer'] },
  'co-producer': { label: 'Co-Producer', group: 'production', finds: ['producer'] },
  'additional-producer': { label: 'Additional Producer', group: 'production', finds: ['producer'] },
  'vocal-producer': { label: 'Vocal Producer', group: 'production', finds: ['producer'] },
  'executive-producer': { label: 'Executive Producer', group: 'production', finds: [] },
  'recording-engineer': { label: 'Recording Engineer', group: 'engineering', finds: ['audio-engineer'] },
  'mixing-engineer': { label: 'Mixing Engineer', group: 'engineering', finds: ['mixing-engineer'] },
  'mastering-engineer': { label: 'Mastering Engineer', group: 'engineering', finds: ['mastering-engineer'] },
  'assistant-engineer': { label: 'Assistant Engineer', group: 'engineering', finds: ['audio-engineer'] },
  artwork: { label: 'Artwork & Design', group: 'visual', finds: [] },
  photographer: { label: 'Photography', group: 'visual', finds: ['photographer'] },
  'creative-director': { label: 'Creative Direction', group: 'visual', finds: [] },
  'video-director': { label: 'Video Director', group: 'visual', finds: ['videographer'] },
  'a-and-r': { label: 'A&R', group: 'other', finds: [] },
} as const satisfies Record<string, { label: string; group: CreditGroup; finds: readonly Specialty[] }>;
export type CreditRole = keyof typeof CREDIT_ROLES;
export const CREDIT_ROLE_KEYS = Object.keys(CREDIT_ROLES) as CreditRole[];
export const isCreditRole = (v: unknown): v is CreditRole => typeof v === 'string' && v in CREDIT_ROLES;
export const roleLabel = (r: string) => (isCreditRole(r) ? CREDIT_ROLES[r].label : r);
export const roleGroup = (r: string): CreditGroup => (isCreditRole(r) ? CREDIT_ROLES[r].group : 'other');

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

export const LIMITS = { genres: 3, moods: 5, tracks: 40, credits: 400, releases: 200 } as const;
