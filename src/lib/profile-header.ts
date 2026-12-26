/**
 * What stands under the words in the profile header (src/components/profile/ProfileLines.astro). The page builds this from
 * what one viewer may see, so nothing here has a rule about privacy in it: a field that is missing was not theirs to see,
 * or was never filled in, and is simply not drawn.
 */
export interface HeaderSound { src: string; title: string; by: string; cover: string; href: string; ms: number; /** A release: the clip's address is asked for on the press. */ ask?: string }
/** The one thing that is true right now: a Session, else the status they set. */
export interface Now { tone: 'live' | 'open' | 'quiet'; label: string; detail: string; href: string | null; /** What the viewer can do about it, e.g. "Request to join". */ act: string | null }
export interface Lines {
  handle: string; /** What to call them in a sentence. */ first: string;
  orgs: { /** Reads into the name: "Founder at", "Bass in", "Member of". */ role: string; name: string; href: string; photo: string | null }[];
  links: Record<string, string | undefined>; custom: { label: string; url: string }[];
  sound: HeaderSound | null;
  /** Who this viewer is also connected to. */
  mutuals: { n: number; people: { name: string; photo: string | null }[] };
}

/** A number for the header: whole to 9,999, then 12.4K and 1.2M. */
export const short = (n: number): string => {
  const cut = (x: number, unit: string) => x.toFixed(1).replace(/\.0$/, '') + unit;
  return n < 10_000 ? n.toLocaleString('en-US') : n < 999_950 ? cut(n / 1000, 'K') : cut(n / 1_000_000, 'M');
};
