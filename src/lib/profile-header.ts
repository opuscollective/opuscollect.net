/**
 * What stands under the words in the profile header (src/components/profile/ProfileLines.astro). The page builds this from
 * what one viewer may see, so nothing here has a rule about privacy in it: a field that is missing was not theirs to see,
 * or was never filled in, and is simply not drawn.
 */
export interface HeaderSound { src: string; title: string; by: string; cover: string; href: string; ms: number; /** A release: the clip's address is asked for on the press. */ ask?: string }
export interface Lines {
  handle: string;
  /** The one thing that is true right now: a Session, else the status they set. */
  now: { tone: 'live' | 'open' | 'quiet'; label: string; detail: string; href: string | null; /** What the viewer can do about it, e.g. "Request to join". */ act: string | null } | null;
  facts: { k: string; text: string; href?: string }[];
  orgs: { /** Reads into the name: "Founder at", "Bass in", "Member of". */ role: string; name: string; href: string; photo: string | null }[];
  links: Record<string, string | undefined>; custom: { label: string; url: string }[];
  artist: { href: string; name: string; state: string } | null;
  sound: HeaderSound | null;
  /** Works they and the viewer are both on. */
  together: { id: string; title: string }[];
}
