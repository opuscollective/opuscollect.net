/**
 * How much of a member's picture may stand behind their name. The picture runs into the page behind the header; the words
 * stand on the part where it is leaving. These are the shares of it that keep them readable, worked out from how bright the
 * picture really is there, so a dark photograph on the dark page stays deep and a white one steps back. With nothing
 * measured (no script, a picture this page may not read) the safest answer is used: pure white on dark, pure black on light.
 *   name    large type and the handle's neighbour, held to 4.5:1 against --text
 *   quiet   everything under it, held to 4.5:1 against the header's second grey
 */
export interface Shares { name: number; quiet: number }
export type Tone = 'dark' | 'light';
/** The page's own colour as a grey, and the least (light) or most (dark) grey each kind of word can stand on. */
export const GROUND = { dark: { page: 11, name: 111, quiet: 84, most: 0.78, mostQuiet: 0.5 }, light: { page: 250, name: 126, quiet: 203, most: 0.78, mostQuiet: 0.5 } } as const;

/** `at` is the picture's own extreme behind the words, 0 to 255: its brightest part on the dark page, its darkest on the light. */
export function shares(tone: Tone, at = tone === 'dark' ? 255 : 0): Shares {
  const g = GROUND[tone], room = Math.abs(at - g.page);
  const of = (limit: number, most: number) => {
    // A picture on the page's own side of the limit can be there in full, up to the most that still reads as leaving.
    if (tone === 'dark' ? at <= limit : at >= limit) return most;
    return Math.min(most, Math.abs(limit - g.page) / Math.max(1, room));
  };
  const r = (n: number) => Math.floor(n * 100) / 100;
  return { name: r(of(g.name, g.most)), quiet: r(of(g.quiet, g.mostQuiet)) };
}

/** The value a share of the way up a list of greys: the bright (or dark) end without being ruled by one pixel. */
export function pick(greys: number[], share: number): number {
  if (!greys.length) return share > 0.5 ? 255 : 0;
  const s = [...greys].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * share)))]!;
}

/** How a name is set beside the picture: three sizes, so a long one keeps its place instead of pushing the actions away. */
export const nameSize = (n: string): 'l' | 'm' | 's' => (n.length <= 11 ? 'l' : n.length <= 20 ? 'm' : 's');
