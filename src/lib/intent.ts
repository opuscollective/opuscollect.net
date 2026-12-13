/**
 * Why someone came to Opus (Bogo 2026-12-12: intention-driven onboarding, no tutorials). Asked once, in one tap,
 * right after their page goes live; it decides the first thing Opus offers them and the order of Home's next steps.
 * Private: never shown to anyone else, never used to rank them. They can change it by tapping another on Home.
 * Only intentions Opus can serve today are listed: add "Offer my services" when available-for-hire returns.
 */
export interface Intent { key: string; label: string; line: string; href: string; act: string; needs?: 'demos' }
export const INTENTS: Intent[] = [
  { key: 'create', label: 'Find people to create with', line: 'Artists, producers and engineers, starting with your city.', href: '/world', act: 'See who’s near you' },
  { key: 'finish', label: 'Finish a song', line: 'Put an unfinished idea up and say what it needs.', href: '/demos/new', act: 'Upload a Demo', needs: 'demos' },
  { key: 'showcase', label: 'Show my work', line: 'Search a song you worked on and say what you did.', href: '/works/add', act: 'Add your first work' },
  { key: 'studio', label: 'Find a studio', line: 'Rooms you can ask to book, by city.', href: '/studios', act: 'Browse studios' },
  { key: 'list', label: 'List my studio', line: 'A free page with your rooms, hours and booking requests.', href: '/business', act: 'List your studio' },
  { key: 'explore', label: 'Just looking around', line: 'Walk the map and see who is on Opus.', href: '/world', act: 'Open World' },
];
export const intentOf = (key: unknown) => INTENTS.find((i) => i.key === key) ?? null;
