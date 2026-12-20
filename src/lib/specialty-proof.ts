/**
 * A specialty is backed by real work (Bogo 2026-12-08: "in order to claim a specialty you must have something
 * uploaded for each one", so people aren't just claiming specialties). Music specialties are backed by a published
 * work the member holds a matching role on; visual ones by photos uploaded to their Opus portfolio.
 * The Primary Specialty always shows (a new member must be findable on day one); any other specialty is hidden from
 * everyone but its owner until it is backed. Nothing is ever removed from the member's own list.
 * Pure rules, checked by tests/specialty-proof.test.ts. Which role backs what is working copy: change it here.
 */
import type { Specialty } from '../data/specialties.ts';
import { SPECIALTY_BY_ID, familyOf } from '../data/taxonomy.ts';

export interface Backing {
  /** Credit role keys the member holds on published works. */ roles: string[];
  /** Photos in their portfolio. */ photos: number;
  /** Videos and links (highlights) on their profile: a reel, a lookbook, a site. */ links?: number;
}
type Rule = { roles?: string[]; photos?: boolean; any?: boolean; need: string; href: string; cta: string };

/** `roles`: any one of these roles on a published work. `photos`: at least one portfolio photo. `any`: any work at all. */
const RULES: Record<string, Rule> = {
  'recording-artist': { roles: ['primary-artist', 'featured-artist'], need: 'a release of your own', href: '/works/add', cta: 'Add a work' },
  vocalist: { roles: ['vocalist', 'primary-artist', 'featured-artist'], need: 'a work you sang on', href: '/works/add', cta: 'Add a work' },
  songwriter: { roles: ['songwriter'], need: 'a work you wrote on', href: '/works/add', cta: 'Add a work' },
  producer: { roles: ['producer', 'co-producer', 'executive-producer'], need: 'a work you produced', href: '/works/add', cta: 'Add a work' },
  'audio-engineer': { roles: ['recording-engineer', 'mixing-engineer', 'mastering-engineer'], need: 'a work you engineered', href: '/works/add', cta: 'Add a work' },
  'mixing-engineer': { roles: ['mixing-engineer'], need: 'a work you mixed', href: '/works/add', cta: 'Add a work' },
  'mastering-engineer': { roles: ['mastering-engineer'], need: 'a work you mastered', href: '/works/add', cta: 'Add a work' },
  dj: { any: true, need: 'a work', href: '/works/add', cta: 'Add a work' },
  instrumentalist: { roles: ['instrumentalist'], need: 'a work you played on', href: '/works/add', cta: 'Add a work' },
  composer: { roles: ['songwriter', 'arranger', 'producer'], need: 'a work you composed', href: '/works/add', cta: 'Add a work' },
  arranger: { roles: ['arranger'], need: 'a work you arranged', href: '/works/add', cta: 'Add a work' },
  photographer: { photos: true, need: 'photos', href: '/account/photos', cta: 'Add photos' },
  videographer: { roles: ['video-director'], photos: true, need: 'a video you directed, or stills', href: '/account/photos', cta: 'Add stills' },
  'visual-artist': { photos: true, need: 'photos of your work', href: '/account/photos', cta: 'Add your work' },
  'graphic-designer': { roles: ['artwork'], photos: true, need: 'your designs', href: '/account/photos', cta: 'Add your work' },
  'motion-designer': { roles: ['artwork', 'video-director'], photos: true, need: 'stills of your work', href: '/account/photos', cta: 'Add your work' },
  designer: { roles: ['artwork'], photos: true, need: 'your designs', href: '/account/photos', cta: 'Add your work' },
  'fashion-designer': { photos: true, need: 'photos of your pieces', href: '/account/photos', cta: 'Add your work' },
  stylist: { photos: true, need: 'photos of your looks', href: '/account/photos', cta: 'Add your work' },
  'makeup-artist': { photos: true, need: 'photos of your looks', href: '/account/photos', cta: 'Add your work' },
  hairstylist: { photos: true, need: 'photos of your work', href: '/account/photos', cta: 'Add your work' },
  model: { photos: true, need: 'photos', href: '/account/photos', cta: 'Add photos' },
  'video-editor': { roles: ['video-director'], photos: true, need: 'stills of your work', href: '/account/photos', cta: 'Add stills' },
  dancer: { photos: true, need: 'photos or stills', href: '/account/photos', cta: 'Add photos' },
  actor: { photos: true, need: 'photos or stills', href: '/account/photos', cta: 'Add photos' },
  writer: { photos: true, need: 'your work', href: '/account/photos', cta: 'Add your work' },
  'content-creator': { photos: true, need: 'your work', href: '/account/photos', cta: 'Add your work' },
  creative: { roles: ['artwork'], photos: true, need: 'your work', href: '/account/photos', cta: 'Add your work' },
};

/** Defaults for the rest of the taxonomy: music and audio roles by any work, everyone else by portfolio pieces or links. */
const AUDIO_DEFAULT: Rule = { any: true, need: 'a work', href: '/works/add', cta: 'Add a work' };
const PORTFOLIO_DEFAULT: Rule = { photos: true, need: 'your work', href: '/account/photos', cta: 'Add your work' };

/** The rule for a specialty: its own, else its family's, else its kind's default. */
export function ruleFor(s: Specialty): Rule | null {
  if (RULES[s]) return RULES[s]!;
  const root = familyOf(s);
  if (RULES[root]) return RULES[root]!;
  const def = SPECIALTY_BY_ID.get(s);
  if (!def) return null;
  return def.layout === 'audio' ? AUDIO_DEFAULT : PORTFOLIO_DEFAULT;
}

export function isBacked(s: Specialty, b: Backing): boolean {
  const r = ruleFor(s);
  if (!r) return true;
  // A portfolio specialty is also backed by a video or link to the work (highlights), since not every craft photographs.
  return !!((r.any && b.roles.length > 0) || (r.photos && (b.photos > 0 || (b.links ?? 0) > 0)) || r.roles?.some((x) => b.roles.includes(x)));
}
/** The specialties everyone else may see beyond the primary. */
export const backedOnly = <T extends Specialty>(extra: T[], b: Backing): T[] => extra.filter((s) => isBacked(s, b));
/** What the owner is told about a specialty that is not showing yet. */
export const proofAsk = (s: Specialty) => { const r = ruleFor(s) ?? PORTFOLIO_DEFAULT; return { need: r.need, href: r.href, cta: r.cta }; };
