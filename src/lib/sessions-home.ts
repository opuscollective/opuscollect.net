/**
 * Sessions, its own page (/sessions): Live, Upcoming, Past. The rules of what comes first, what a room says about
 * itself and what can be done about it, with nothing read from a database here (src/server/sessions-home.ts does that,
 * and has already taken out everything this viewer may not see). Tests: tests/sessions-home.test.ts.
 */
import { localDay } from './booking-time.ts';

export type Tab = 'live' | 'upcoming' | 'past';
export const TABS: { key: Tab; label: string }[] = [{ key: 'live', label: 'Live' }, { key: 'upcoming', label: 'Upcoming' }, { key: 'past', label: 'Past' }];
export const tabOf = (v: string | null | undefined): Tab => (v === 'upcoming' || v === 'past' ? v : 'live');

export interface Face { name: string; photo: string | null; /** '' = on Discord without an Opus account: no page, no link. */ handle: string; /** One of the viewer's connections. */ friend?: boolean; you?: boolean; host?: boolean; verified?: boolean; guest?: boolean }
export interface HomeRoom {
  id: string; href: string; title: string;
  /** What it is for: the host's own words, short. */
  note: string; lookingFor: string;
  state: 'live' | 'soon' | 'ended';
  startAt: number; endAt: number | null;
  /** The place's own zone. An online Session of a host who hides their city has none to show ('UTC'). */
  tz: string;
  /** The host first, then only the people whose own setting lets this viewer see them here. */
  people: Face[];
  /** Everyone in it, the host included, whether or not they are named. A capacity of 0 = no limit. */
  count: number; capacity: number;
  remote: boolean; city: string; cityHref: string | null; studio: { name: string; href: string | null } | null;
  private: boolean;
  /** Who may come in: anyone, whoever the host lets in, the invited, or nobody for now (closed in Discord with no host on Opus to ask). */
  access: 'open' | 'ask' | 'private' | 'locked';
  /** In the call right now, as Discord says. Null = not known, or there is no call. */
  call: number | null;
  /** The viewer was in this call and has been out of it for a while: it is theirs to go back to, not where they are. */
  away: boolean;
  seat: 'host' | 'in' | 'invited' | 'asked' | null;
  /** Asking to come in (the host's own Sessions). */
  waiting: number;
  /** Connections this viewer shares with the host, where the host shows them. */
  mutual: number;
  /** Near the viewer's own city. */
  near: boolean;
  /** Looking for what this viewer does. */
  fits: boolean;
  /** The Sound it is about, where this viewer may hear it. */
  sound: { title: string; href: string } | null;
}
export interface HomeData {
  me: { name: string; photo: string | null; tz: string };
  /** Live and ahead, each once. */
  rooms: HomeRoom[];
  past: HomeRoom[]; more: number | null;
  /** The people this member has made the most Sessions with. */
  circle: { name: string; photo: string | null; href: string; n: number }[];
  /** Connections who are on Opus now and not in a Session (the same list as Home's Online). */
  online: { name: string; photo: string | null; handle: string }[];
  /** Session requests waiting for this member's answer. */
  requests: number;
}

const first = (n: string) => n.trim().split(/\s+/)[0] ?? n;
const list = (a: string[]) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

/* ---- Live: whose room it is to this viewer. Each room is in one place only, the first that fits. ---- */
export type Tier = 'yours' | 'invited' | 'connections' | 'mutual' | 'open';
export const TIERS: Tier[] = ['yours', 'invited', 'connections', 'mutual', 'open'];
export const TIER_NAME: Record<Tier, string> = { yours: '', invited: 'Invitations', connections: 'Your connections', mutual: 'People you may know', open: 'Across Opus' };
export function tierOf(r: HomeRoom): Tier {
  if (r.seat === 'host' || r.seat === 'in') return 'yours';
  if (r.seat === 'invited') return 'invited';
  if (r.people.some((p) => p.friend)) return 'connections';
  return r.mutual > 0 ? 'mutual' : 'open';
}

export type Door = 'open' | 'ask' | 'full' | 'locked' | 'private';
export const isFull = (r: HomeRoom) => r.capacity > 0 && r.count >= r.capacity;
/** Whether someone could come in. An ended Session has no door, so it can never say there is room. */
export function doorOf(r: HomeRoom): Door | null {
  if (r.state === 'ended') return null;
  if (r.private) return 'private';
  if (r.access === 'locked') return 'locked';
  return isFull(r) ? 'full' : r.access === 'open' ? 'open' : 'ask';
}
export const joinable = (r: HomeRoom) => (r.seat === 'invited' ? !isFull(r) : !r.seat && ['open', 'ask'].includes(doorOf(r) ?? ''));

/** Plain points, nothing learned: a room you can enter, one that wants what you do, one near you. Newest first after that. */
const points = (r: HomeRoom) => (r.seat === 'asked' ? 8 : 0) + (joinable(r) ? 4 : 0) + (r.fits ? 2 : 0) + (r.near ? 1 : 0) + r.people.filter((p) => p.friend).length;
const byRelevance = (a: HomeRoom, b: HomeRoom) => points(b) - points(a) || b.startAt - a.startAt || a.id.localeCompare(b.id);
const once = (rooms: HomeRoom[]) => [...new Map(rooms.map((r) => [r.id, r])).values()];

/* ---- Filters: offered only when there is enough to look through and the filter would change what is seen. ---- */
export type Filter = 'all' | 'online' | 'place' | 'near' | 'open';
export const FILTERS: { key: Filter; label: string }[] = [{ key: 'all', label: 'All' }, { key: 'online', label: 'Online' }, { key: 'place', label: 'In person' }, { key: 'near', label: 'Nearby' }, { key: 'open', label: 'Open' }];
export const FILTER_FROM = 12;
export function matches(r: HomeRoom, f: Filter): boolean {
  return f === 'online' ? r.remote : f === 'place' ? !r.remote : f === 'near' ? r.near : f === 'open' ? !r.seat && doorOf(r) === 'open' : true;
}
export function filtersFor(rooms: HomeRoom[]): Filter[] {
  const all = once(rooms).filter((r) => r.state === 'live' && !['yours', 'invited'].includes(tierOf(r)));
  if (all.length < FILTER_FROM) return [];
  const useful = FILTERS.map((f) => f.key).filter((f) => { if (f === 'all') return false; const n = all.filter((r) => matches(r, f)).length; return n > 0 && n < all.length; });
  return useful.length ? ['all', ...useful] : [];
}

/* ---- What can be done. One action per room, always one the server would accept. ---- */
export type Act = { do: 'go' | 'join' | 'enter' | 'ask' | 'accept'; label: string; strong: boolean } | null;
export function actOf(r: HomeRoom): Act {
  if (r.state === 'ended') return null;
  // Mine and still ahead: the whole line opens it, so it needs no button.
  if (r.seat === 'host' || r.seat === 'in') return r.state === 'live' ? { do: 'go', label: 'Return', strong: true } : null;
  if (r.seat === 'invited') return isFull(r) ? null : r.state === 'live' ? { do: 'join', label: 'Join', strong: true } : { do: 'accept', label: 'Accept', strong: true };
  if (r.seat === 'asked') return { do: 'go', label: 'Asked', strong: false };
  const d = doorOf(r);
  if (d === 'open') return r.state === 'live' ? { do: 'enter', label: 'Join', strong: true } : { do: 'ask', label: 'Join', strong: true };
  return d === 'ask' ? { do: 'ask', label: 'Ask to join', strong: false } : null;
}
export const DOOR_NAME: Record<Door, string> = { open: 'Open', ask: 'Ask to join', full: 'Full', locked: 'Locked', private: 'Private' };

/** "With Ines, Theo and 2 others": connections first, then whoever else may be named; the rest are only a number. */
export function withLine(r: HomeRoom, max = 2): string {
  const rest = r.people.filter((p) => !p.host && !p.you).sort((a, b) => Number(!!b.friend) - Number(!!a.friend));
  const others = r.count - 1 - (r.people.some((p) => p.you && !p.host) ? 1 : 0);
  if (others <= 0) return '';
  const names = rest.slice(0, max).map((p) => first(p.name)), left = others - names.length;
  if (!names.length) return `with ${left} ${left === 1 ? 'other' : 'others'}`;
  return 'with ' + list(left > 0 ? [...names, `${left} ${left === 1 ? 'other' : 'others'}`] : names);
}
/** The one line of purpose: who is wanted, else what is being made. */
export const purposeOf = (r: HomeRoom) => (r.lookingFor ? 'Looking for ' + r.lookingFor : r.note.split(/\n/)[0]!.trim());

/* ---- Upcoming: by day. An online Session is on the reader's day, one in a room is on that room's day. ---- */
export const zoneOf = (r: HomeRoom, tz: string) => (r.remote ? tz : r.tz);
export interface Day { day: string; rooms: HomeRoom[] }
export function upcoming(rooms: HomeRoom[], tz: string): { invited: HomeRoom[]; days: Day[]; open: Day[] } {
  const soon = once(rooms).filter((r) => r.state === 'soon').sort((a, b) => a.startAt - b.startAt || a.id.localeCompare(b.id));
  const days = (rs: HomeRoom[]) => { const m = new Map<string, HomeRoom[]>(); for (const r of rs) { const d = localDay(r.startAt, zoneOf(r, tz)); (m.get(d) ?? m.set(d, []).get(d)!).push(r); } return [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([day, rooms]) => ({ day, rooms })); };
  return { invited: soon.filter((r) => r.seat === 'invited'), days: days(soon.filter((r) => r.seat === 'host' || r.seat === 'in' || r.seat === 'asked')), open: days(soon.filter((r) => !r.seat)) };
}

/* ---- Past ---- */
/**
 * How long it ran, only where an end was written down, and always "about": Opus ends an emptied room a few minutes late,
 * and a planned end is a plan. With no end there is nothing to say.
 */
export function ranFor(startAt: number, endAt: number | null): string {
  const m = endAt === null ? 0 : Math.round((endAt - startAt) / 60_000);
  if (m <= 0 || m > 12 * 60) return '';
  if (m < 10) return 'A few minutes';
  if (m < 50) return `About ${Math.round(m / 5) * 5} min`;
  const h = Math.round(m / 30) / 2;
  return `About ${h} ${h === 1 ? 'hour' : 'hours'}`;
}
export function byMonth(rooms: HomeRoom[], tz: string): { month: string; rooms: HomeRoom[] }[] {
  const m = new Map<string, HomeRoom[]>();
  for (const r of rooms) { const k = localDay(r.startAt, zoneOf(r, tz)).slice(0, 7); (m.get(k) ?? m.set(k, []).get(k)!).push(r); }
  return [...m].map(([month, rs]) => ({ month, rooms: rs }));
}

/* ---- Browsing: two views of the same list (Bogo 2026-12-28: "Connections · Public"). Neither repeats the other. ---- */
export type Pool = 'connections' | 'public';
export const POOLS: { key: Pool; label: string }[] = [{ key: 'connections', label: 'Connections' }, { key: 'public', label: 'Public' }];
/** Live rooms that aren't the viewer's own and haven't asked them in. A room with a connection in it is under Connections only. */
export function poolOf(rooms: HomeRoom[], pool: Pool): HomeRoom[] {
  return once(rooms).filter((r) => r.state === 'live' && !['yours', 'invited'].includes(tierOf(r)) && (tierOf(r) === 'connections') === (pool === 'connections')).sort(byRelevance);
}
/** Where the page opens: with connections who are in a room, else with everyone. */
export const firstPool = (rooms: HomeRoom[]): Pool => (poolOf(rooms, 'connections').length ? 'connections' : 'public');
export const invitedTo = (rooms: HomeRoom[]) => once(rooms).filter((r) => r.seat === 'invited').sort((a, b) => a.startAt - b.startAt);
/** The Session the viewer is in now. One they stepped out of a while ago is `away`: a way back, not where they are. */
export const activeOf = (rooms: HomeRoom[]) => once(rooms).filter((r) => r.state === 'live' && !r.away && (r.seat === 'host' || r.seat === 'in')).sort((a, b) => b.startAt - a.startAt)[0] ?? null;
export const awayFrom = (rooms: HomeRoom[]) => once(rooms).filter((r) => r.state === 'live' && (r.seat === 'host' || r.seat === 'in') && r.id !== activeOf(rooms)?.id);
/** Looking through a list by name: the Session's, or anyone named in it. Offered from `SEARCH_FROM` rooms. */
export const SEARCH_FROM = 12;
export function finds(r: HomeRoom, q: string): boolean {
  const hay = [r.title, r.note, r.lookingFor, r.city, ...r.people.map((p) => p.name)].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
