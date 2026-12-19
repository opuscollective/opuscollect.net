/**
 * Specialties: the professional roles a member works in.
 * A member has one Primary Specialty and any number of additional specialties.
 * Specialty (what you do) and Genre (the music you make) are separate on purpose.
 * Opus is for every creative (Bogo 2026-12-19); music stays the main audience and leads every list.
 *
 * Keys are stable identifiers stored in the database and used in URLs (?specialty=producer).
 * Never rename a key; change the label instead.
 */
export const SPECIALTY_KEYS = [
  // Music (the heart of Opus)
  'recording-artist',
  'vocalist',
  'songwriter',
  'producer',
  'audio-engineer',
  'mixing-engineer',
  'mastering-engineer',
  'dj',
  'instrumentalist',
  'composer',
  'arranger',
  // Art and design
  'visual-artist',
  'graphic-designer',
  'motion-designer',
  'designer',
  // Fashion and beauty
  'fashion-designer',
  'stylist',
  'makeup-artist',
  'hairstylist',
  'model',
  // Photo and film
  'photographer',
  'videographer',
  'video-editor',
  // Performance and writing
  'dancer',
  'actor',
  'writer',
  'content-creator',
  // Anything else
  'creative',
] as const;

export type Specialty = (typeof SPECIALTY_KEYS)[number];

export const SPECIALTIES: Record<Specialty, { label: string; plural: string; blurb: string }> = {
  'recording-artist': { label: 'Recording Artist', plural: 'Recording Artists', blurb: 'Artists, rappers and performers releasing original work.' },
  vocalist: { label: 'Vocalist', plural: 'Vocalists', blurb: 'Lead, session and background vocalists.' },
  songwriter: { label: 'Songwriter', plural: 'Songwriters', blurb: 'Writers and topliners behind the songs people remember.' },
  producer: { label: 'Music Producer', plural: 'Music Producers', blurb: 'Producers and beatmakers shaping the sound from the ground up.' },
  'audio-engineer': { label: 'Audio Engineer', plural: 'Audio Engineers', blurb: 'Recording engineers who capture the performance.' },
  'mixing-engineer': { label: 'Mixing Engineer', plural: 'Mixing Engineers', blurb: 'Engineers who balance and shape the final mix.' },
  'mastering-engineer': { label: 'Mastering Engineer', plural: 'Mastering Engineers', blurb: 'The last ears before release.' },
  dj: { label: 'DJ', plural: 'DJs', blurb: 'Club, radio and touring DJs.' },
  instrumentalist: { label: 'Instrumentalist', plural: 'Instrumentalists', blurb: 'Session and touring players on every instrument.' },
  composer: { label: 'Composer', plural: 'Composers', blurb: 'Composers for records, film, games and media.' },
  arranger: { label: 'Arranger', plural: 'Arrangers', blurb: 'Arrangers for strings, horns, choirs and bands.' },
  'visual-artist': { label: 'Visual Artist', plural: 'Visual Artists', blurb: 'Painters, illustrators, sculptors and mixed-media artists.' },
  'graphic-designer': { label: 'Graphic Designer', plural: 'Graphic Designers', blurb: 'Cover art, flyers, logos and GFX.' },
  'motion-designer': { label: 'Motion Designer', plural: 'Motion Designers', blurb: 'Animators, visualizers and motion graphics.' },
  designer: { label: 'Designer', plural: 'Designers', blurb: 'Brand, product, interior, set and other design.' },
  'fashion-designer': { label: 'Fashion Designer', plural: 'Fashion Designers', blurb: 'Clothing, accessories and custom pieces.' },
  stylist: { label: 'Stylist', plural: 'Stylists', blurb: 'Wardrobe and creative styling for shoots, stages and videos.' },
  'makeup-artist': { label: 'Makeup Artist', plural: 'Makeup Artists', blurb: 'Beauty, editorial and special-effects makeup.' },
  hairstylist: { label: 'Hairstylist', plural: 'Hairstylists', blurb: 'Hair for shoots, stages, sets and everyday.' },
  model: { label: 'Model', plural: 'Models', blurb: 'Fashion, commercial and music video models.' },
  photographer: { label: 'Photographer', plural: 'Photographers', blurb: 'Portrait, fashion, cover art and live photographers.' },
  videographer: { label: 'Videographer', plural: 'Videographers', blurb: 'Directors, camera operators and music video crews.' },
  'video-editor': { label: 'Video Editor', plural: 'Video Editors', blurb: 'Editors and colorists who finish the picture.' },
  dancer: { label: 'Dancer', plural: 'Dancers', blurb: 'Dancers and choreographers.' },
  actor: { label: 'Actor', plural: 'Actors', blurb: 'Screen, stage and voice actors.' },
  writer: { label: 'Writer', plural: 'Writers', blurb: 'Poets, screenwriters, journalists and authors.' },
  'content-creator': { label: 'Content Creator', plural: 'Content Creators', blurb: 'Creators who make video, podcasts and social content.' },
  creative: { label: 'Other Creative', plural: 'Other Creatives', blurb: 'Every other kind of creative.' },
};

/** The specialties in groups, for pickers and filters. Every key is in exactly one group (tests/specialties.test.ts). */
export const SPECIALTY_GROUPS: { key: string; label: string; items: readonly Specialty[] }[] = [
  { key: 'music', label: 'Music', items: ['recording-artist', 'vocalist', 'songwriter', 'producer', 'audio-engineer', 'mixing-engineer', 'mastering-engineer', 'dj', 'instrumentalist', 'composer', 'arranger'] },
  { key: 'art', label: 'Art and design', items: ['visual-artist', 'graphic-designer', 'motion-designer', 'designer'] },
  { key: 'fashion', label: 'Fashion and beauty', items: ['fashion-designer', 'stylist', 'makeup-artist', 'hairstylist', 'model'] },
  { key: 'film', label: 'Photo and film', items: ['photographer', 'videographer', 'video-editor'] },
  { key: 'stage', label: 'Performance and writing', items: ['dancer', 'actor', 'writer', 'content-creator'] },
  { key: 'other', label: 'Other', items: ['creative'] },
];

/** Extra words a type-to-search picker matches for a specialty (lower case). */
export const SPECIALTY_WORDS: Partial<Record<Specialty, string[]>> = {
  'recording-artist': ['artist', 'rapper', 'singer', 'musician'], vocalist: ['singer'], producer: ['beatmaker', 'beats'],
  'audio-engineer': ['recording engineer', 'sound'], instrumentalist: ['guitar', 'bass', 'drums', 'piano', 'keys', 'musician'],
  'visual-artist': ['artist', 'painter', 'illustrator', 'sculptor', 'art'], 'graphic-designer': ['gfx', 'graphics', 'cover art', 'flyer', 'logo', 'design'],
  'motion-designer': ['animator', 'animation', 'visualizer', 'design'], designer: ['design', 'interior', 'product', 'brand'],
  'fashion-designer': ['fashion', 'clothing', 'design'], stylist: ['wardrobe', 'fashion'], 'makeup-artist': ['mua', 'makeup', 'beauty'],
  hairstylist: ['hair', 'barber', 'beauty'], photographer: ['photo', 'photography'], videographer: ['video', 'director', 'film'],
  'video-editor': ['editor', 'colorist', 'film'], dancer: ['dance', 'choreographer'], actor: ['acting', 'voice'],
  writer: ['poet', 'author', 'screenwriter'], 'content-creator': ['youtuber', 'podcast', 'influencer', 'streamer'],
};

/** Whether a specialty is a music role (the ones Works, credits and Sounds are built around). */
export const isMusicSpecialty = (s: Specialty | string) => (SPECIALTY_GROUPS[0]!.items as readonly string[]).includes(s);

/** Old URL values (from the "discipline" era) mapped to current keys. */
const LEGACY: Record<string, Specialty> = { 'multi-disciplinary': 'recording-artist' };

export function toSpecialty(v: string | null | undefined): Specialty | '' {
  if (!v) return '';
  if ((SPECIALTY_KEYS as readonly string[]).includes(v)) return v as Specialty;
  return LEGACY[v] ?? '';
}

/** Primary first, then additional, without duplicates. */
export const allSpecialties = (primary: Specialty, additional: Specialty[] = []) => [primary, ...additional.filter((s) => s !== primary)];
