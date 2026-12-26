/**
 * How a post that is only words is set in a profile's grid (docs/profile-blueprint.md, "Text in the grid"). Pure, so
 * the page and the API draw the same tile: tests/say-tile.test.ts. The words are never changed, only how large they
 * stand; a link is said by its site, because an address is not something anyone reads.
 */
export type SayStep = 'xl' | 'l' | 'm' | 's' | 'xs';
export interface Say { lead: string; rest: string; step: SayStep; /** Which way the light falls, the same for a post everywhere it is drawn. */ light: number }

export const LIGHTS = 5;
const site = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
/** Enough to fill the largest tile at the smallest size; the grid never carries a whole announcement. */
const MOST = 420;

export function sayTile(body: string, id: string): Say {
  const t = body.replace(/https?:\/\/[^\s<>"']+/g, site).replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
  const cut = t.indexOf('\n'), first = cut < 0 ? t : t.slice(0, cut);
  // An announcement: a short first line, and then what it is about.
  const heads = cut > 0 && first.length <= 64 && t.length - cut > 24;
  const lead = heads ? first : '', all = heads ? t.slice(cut + 1) : t, rest = all.length > MOST ? all.slice(0, MOST).trimEnd() + '…' : all;
  const n = t.length, word = Math.max(0, ...(heads ? lead : t).split(/\s+/).map((w) => [...w].length));
  let step: SayStep = heads ? (n <= 150 ? 'm' : n <= 260 ? 's' : 'xs') : n <= 26 ? 'xl' : n <= 64 ? 'l' : n <= 130 ? 'm' : n <= 240 ? 's' : 'xs';
  // The longest word has to fit on a line of a phone's tile, so it is never broken for the sake of size.
  if (step === 'xl' && word > 8) step = 'l';
  if (step === 'l' && word > 11) step = 'm';
  let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { lead, rest, step, light: h % LIGHTS };
}
