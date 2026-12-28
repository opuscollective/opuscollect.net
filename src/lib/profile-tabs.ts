/** The four tabs of a profile and the rules of moving between them. Pure: tests/profile-tabs.test.ts. */
export const PROFILE_TABS = [
  { id: 'posts', label: 'Posts', says: 'What they share' },
  { id: 'works', label: 'Works', says: 'What they create' },
  { id: 'library', label: 'Library', says: 'What they make available' },
  { id: 'credits', label: 'Credits', says: 'What they contribute to' },
] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number]['id'];
const IDS = PROFILE_TABS.map((t) => t.id) as readonly string[];
/** Addresses from before the four tabs keep working: #photos and #featured were works, #demos the library. */
const OLD: Record<string, ProfileTab> = { overview: 'posts', feed: 'posts', photos: 'works', featured: 'works', reel: 'works', demos: 'library', sounds: 'library' };
/** The tab an address means, or null when it means something else (#about, #connections) or nothing. */
export const tabOf = (hash: string): ProfileTab | null => {
  const h = hash.replace(/^#/, '').toLowerCase();
  return IDS.includes(h) ? (h as ProfileTab) : Object.hasOwn(OLD, h) ? OLD[h]! : null;
};
/** Where the finger's sideways journey ends: the next tab, the previous one, or back. `v` is in px per ms. */
export function settle(dx: number, v: number, width: number): -1 | 0 | 1 {
  if (Math.abs(dx) < 12) return 0;
  const flick = Math.abs(v) > 0.35 && Math.sign(v) === Math.sign(dx);
  if (!flick && Math.abs(dx) < width * 0.38) return 0;
  return dx < 0 ? 1 : -1;
}
/** Where a tab stands when it is chosen: its own remembered place, or the shared place while the header is still up. */
export function landing(y: number, bar: number, kept: number | undefined): number {
  return y < bar ? y : Math.max(bar, kept ?? bar);
}
