/**
 * Why someone came to Opus (Bogo 2026-12-12: intention-driven onboarding, no tutorials). Asked once, in one tap,
 * right after their page goes live; it orders the next steps (src/server/next-steps.ts) and seeds Discover's "looking for"
 * (`lookingFromIntent` in src/lib/discover.ts), so it is never asked twice. Private: never shown to anyone else, never used
 * to rank them. They change it in Discover's Your interests ("What brings you to Opus"), never by being asked again.
 * Only intentions Opus can serve today are listed: add "Offer my services" when available-for-hire returns.
 */
export interface Intent { key: string; label: string; line: string; href: string; act: string; needs?: 'demos' }
export const INTENTS: Intent[] = [
  { key: 'create', label: 'Find people to create with', line: 'Starting with your city.', href: '/world', act: 'See who’s near you' },
  { key: 'finish', label: 'Finish a song', line: 'Say what it needs.', href: '/sounds/new', act: 'Upload sound', needs: 'demos' },
  { key: 'showcase', label: 'Show my work', line: 'Search a song, tap what you did.', href: '/works/add', act: 'Add your first work' },
  { key: 'studio', label: 'Find a studio', line: 'Rooms by city.', href: '/studios', act: 'Browse studios' },
  { key: 'list', label: 'List my studio', line: 'Free. You approve bookings.', href: '/business', act: 'List your studio' },
  { key: 'explore', label: 'Just looking around', line: 'See who is on Opus.', href: '/world', act: 'Open World' },
];
export const intentOf = (key: unknown) => INTENTS.find((i) => i.key === key) ?? null;
