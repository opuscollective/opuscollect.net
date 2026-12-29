/**
 * The places a member moves between without a reload (src/scripts/soft-nav.ts). Pure, so it can be tested.
 * A place joins the list once it has been checked arriving, leaving and coming back (scripts/qa-soft/).
 */
// Top-level words that are pages of their own, not a member's handle.
const WORDS = new Set(['about', 'account', 'airplay', 'api', 'bookings', 'business', 'c', 'charts', 'clans', 'collective', 'community', 'demos', 'directory', 'discover', 'events', 'explore', 'feedback', 'forgot-password', 'future', 'home', 'invite', 'join', 'lab', 'legal', 'm', 'me', 'messages', 'music', 'musicians', 'network', 'opportunities', 'organizations', 'p', 'party', 'projects', 'r', 'releases', 'reset-password', 'search', 'services', 'sessions', 'sign-in', 'sign-up', 'sounds', 'start', 'studios', 'summit', 'venues', 'verified', 'verify-email', 'works', 'world', '_astro', 'icons', 'images', 'fonts', 'data']);
// The places that change without a reload. A Session's own page, making and uploading, and the entrance stay loads.
const PLACES: RegExp[] = [
  /^\/account(\/(world|yours|accessibility|connected|following|help|invite|page|photos|profile))?$/,
  /^\/search$/, /^\/explore$/, /^\/discover$/, /^\/network$/,
  /^\/messages(\/(g\/)?[\w-]+)?$/,
  /^\/sounds(\/[\w-]+)?$/, /^\/demos(\/[\w-]+)?$/,
  /^\/r\/[\w-]+$/, /^\/p\/[\w-]+$/, /^\/works(\/(mine|explore|[\w-]+))?$/,
  /^\/events(\/mine)?$/, /^\/studios$/, /^\/me$/,
  // World: the map and the directory, a city, and its other addresses for one kind of listing.
  /^\/world(\/[\w-]+)?$/, /^\/musicians$/, /^\/clans$/,
];
const NOT = /^\/(sounds|demos)\/new$|^\/works\/(add|new|spotify)$|^\/world\/happening$/;

/** Whether this path changes without a reload. Both the page being left and the page asked for must pass. */
export function softPlace(path: string): boolean {
  const p = path.replace(/\/+$/, '') || '/';
  if (NOT.test(p)) return false;
  if (PLACES.some((r) => r.test(p))) return true;
  const seg = p.split('/').filter(Boolean);
  // A profile, and a sound on it.
  if (seg.length === 1) return !WORDS.has(seg[0]!) && /^[\w.-]+$/.test(seg[0]!);
  if (seg.length === 3) return !WORDS.has(seg[0]!) && (seg[1] === 'sounds' || seg[1] === 'demos');
  return false;
}
