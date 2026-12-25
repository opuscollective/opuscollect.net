/**
 * What the profile header is drawn from (src/components/profile/ProfileHeader.astro). The page builds this from what one
 * viewer may see, so the component has no rule about privacy in it: a field that is missing was not theirs to see, or was
 * never filled in, and is simply not drawn.
 */
export type Direction = 'a' | 'b' | 'c';
/** a = Social-first, b = Cinematic identity, c = Opus signature (the one members get). */
export const DIRECTIONS: Record<Direction, string> = { a: 'Social-first', b: 'Cinematic identity', c: 'Opus signature' };
export const isDirection = (v: unknown): v is Direction => v === 'a' || v === 'b' || v === 'c';

export interface HeaderStat { key: 'works' | 'followers' | 'connections'; n: number; label: string; /** What pressing it opens: a tab of the page, or the list of people. Null: only a number. */ opens: 'works' | 'people' | null; /** Hidden from everyone else; the owner keeps the door to manage them. */ only?: boolean }
export interface HeaderSound { src: string; title: string; by: string; cover: string; href: string; ms: number; /** A release: the clip's address is asked for on the press. */ ask?: string }
export interface HeaderView {
  pid: string; handle: string; name: string; /** The viewer's own profile. */ own: boolean;
  photo: string | null; /** The picture is a release's cover, standing in for a photograph. */ photoIsArt: boolean; photoAlt: string;
  verified: boolean; /** "Connected", "Follows you" or ''. */ relation: string;
  roles: string[]; bio: string;
  place: { label: string; href: string | null } | null;
  age: number | null; birthday: string | null; birthdayToday: boolean; since: number; nowIn: { label: string; href: string } | null;
  stats: HeaderStat[];
  orgs: { /** Reads into the name: "Founder at", "Bass in", "Member of". */ role: string; name: string; href: string; photo: string | null }[];
  mutual: { line: string; people: { name: string; photo: string | null }[]; total: number } | null;
  together: { id: string; title: string }[];
  /** The one thing that is true right now: a Session, else the status they set. */
  now: { tone: 'live' | 'open' | 'quiet'; label: string; detail: string; href: string | null; /** What the viewer can do about it, e.g. "Request to join". */ act: string | null } | null;
  availability: { label: string; sheet: string | null; open: boolean } | null;
  links: Record<string, string | undefined>; custom: { label: string; url: string }[];
  artist: { href: string; name: string; state: string } | null;
  sound: HeaderSound | null;
  banner: { src: string; style: string; dim: number } | null;
}
