/**
 * Online (Bogo 2026-12-23): the live people on Home, in Connections and above Messages. Pure rules, no network and no
 * database, so `node --test` covers them (tests/online.test.ts). One presence system:
 *
 * - **Online** is a fact the server already has (a signed-in page asked for something in the last five minutes;
 *   src/server/status.ts). It means "has Opus open", never "is creating".
 * - **In a Session** is a fact too (src/server/presence.ts): it comes from the Session, nobody can claim it.
 * - **A creative status** (Recording, Producing, ... Available to collaborate, or their own words) is something the
 *   member SAYS, through their own picture. It ends by itself (four hours unless they pick another length, or "until I
 *   change it") and it is shown only while they are online, and only to their accepted connections.
 * - **Listening** is opt-in: off until the member turns on "Share what I'm listening to", then only for sounds played
 *   in Opus's own player that the viewer may open as well.
 *
 * - **In the studio** is the one automatic status (src/lib/studio.ts): opt-in, from the member's own Discord, only
 *   while they have Opus open. Anything they set themselves replaces it.
 *
 * Nothing here is ever guessed. A member who is invisible is listed nowhere, whatever else is true.
 */

import { studioLabel } from './studio.ts';
import { OPEN_MS, isOpenEnded } from './alerts.ts';

export const ACTIVITIES = [
  { key: 'recording', label: 'Recording' },
  { key: 'producing', label: 'Producing' },
  { key: 'writing', label: 'Writing' },
  { key: 'mixing', label: 'Mixing' },
  { key: 'designing', label: 'Designing' },
  { key: 'editing', label: 'Editing' },
  { key: 'listening', label: 'Listening' },
  { key: 'available', label: 'Available to collaborate' },
] as const;
/**
 * `studio` is the one status a member never picks: it is written by Opus from Discord for a member who switched
 * "Automatic status" on (src/lib/studio.ts). Its text is empty, or the music app's name when they share that too.
 */
export type ActivityKey = (typeof ACTIVITIES)[number]['key'] | 'custom' | 'studio';
/** What a member may choose themselves. */
const CHOSEN = new Set<string>([...ACTIVITIES.map((a) => a.key), 'custom']);
const KEYS = new Set<string>([...CHOSEN, 'studio']);
export const STUDIO_LINE = 'In the studio';
/** Written by Opus, not chosen: it yields to anything the member sets and is never offered as a choice. */
export const isAuto = (s: Pick<StatusDoc, 'k'> | null | undefined): boolean => s?.k === 'studio';

export const CUSTOM_MAX = 40;
/** How long a status lasts. `today` is worked out in the browser (minutes until the member's own midnight). */
export const DURATIONS = [
  { key: '30m', label: '30 minutes', mins: 30 },
  { key: '1h', label: '1 hour', mins: 60 },
  { key: '4h', label: '4 hours', mins: 240 },
  { key: 'today', label: 'Today', mins: 0 },
  { key: 'open', label: 'Until I change it', mins: -1 },
] as const;
export const DEFAULT_MINS = 240;
const MIN_MINS = 5, MAX_MINS = 24 * 60;

/** A member's own status, as it is stored. `until` is when it ends by itself. */
export interface StatusDoc { k: ActivityKey; t: string; at: number; until: number }

/** What a member sent, made safe. Null = clear the status (plain Online). */
export function cleanStatus(body: { kind?: unknown; text?: unknown; mins?: unknown }, now: number): StatusDoc | null {
  const k = typeof body.kind === 'string' && CHOSEN.has(body.kind) ? (body.kind as ActivityKey) : null;
  if (!k) return null;
  // eslint-disable-next-line no-control-regex
  const t = k === 'custom' && typeof body.text === 'string' ? body.text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CUSTOM_MAX) : '';
  if (k === 'custom' && !t) return null;
  const asked = typeof body.mins === 'number' && Number.isFinite(body.mins) ? Math.round(body.mins) : DEFAULT_MINS;
  if (asked === -1) return { k, t, at: now, until: now + OPEN_MS };
  const mins = Math.max(MIN_MINS, Math.min(MAX_MINS, asked));
  return { k, t, at: now, until: now + mins * 60_000 };
}

/** A stored status that is still true at `now`; anything stale, malformed or unknown is nothing. */
export function freshStatus(v: unknown, now: number): StatusDoc | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<StatusDoc>;
  if (typeof o.k !== 'string' || !KEYS.has(o.k) || typeof o.until !== 'number' || o.until <= now) return null;
  if (o.until - now > OPEN_MS + 60_000) return null;
  // An automatic status carries only a label Opus wrote itself, never free text.
  const t = o.k === 'studio' ? studioLabel(o.t) : typeof o.t === 'string' ? o.t.slice(0, CUSTOM_MAX) : '';
  if (o.k === 'custom' && !t) return null;
  return { k: o.k as ActivityKey, t, at: typeof o.at === 'number' ? o.at : now, until: o.until };
}

export const statusLabel = (s: Pick<StatusDoc, 'k' | 't'>): string =>
  s.k === 'custom' ? s.t : s.k === 'studio' ? STUDIO_LINE + (s.t ? ' · ' + s.t : '') : ACTIVITIES.find((a) => a.key === s.k)?.label ?? '';
/** Short form for under a picture: "Available" rather than the whole phrase; the app's name when the member shares it. */
export const statusShort = (s: Pick<StatusDoc, 'k' | 't'>): string => (s.k === 'available' ? 'Available' : s.k === 'studio' ? s.t || STUDIO_LINE : statusLabel(s));

/** "clears in 25 min", "clears in 3 h", or that it stays. */
export const clearsWords = (until: number, now: number): string => (isOpenEnded(until, now) ? 'stays until you change it' : 'clears in ' + endsIn(until, now));
export function endsIn(until: number, now: number): string {
  const m = Math.max(1, Math.round((until - now) / 60_000));
  return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`;
}

/** What someone is listening to, already resolved by the server to something this viewer may open. */
export interface Listening { href: string; title: string; by: string; cover: string | null; /** What the shell player needs to play the same sound. */ src: string; ms: number }
/** The Session a person is in, as this viewer may see it (private Sessions arrive with no id and no title). */
export interface OnlineSession { id: string; title: string; hosting: boolean; people: number; private: boolean; locked: boolean }

export type OnlineState = 'session' | 'available' | 'activity' | 'listening' | 'online' | 'away';
export type Mode = 'dnd' | 'idle';
export interface OnlinePerson {
  pid: string; handle: string; name: string; photo: string | null; verified: boolean;
  /** Their Primary Specialty, for the card. */
  role?: string;
  state: OnlineState;
  /** Do Not Disturb, or here with Opus untouched for a while. Told to connections only. */
  mode?: Mode;
  /** The one subdued line under the name; empty for plain Online. */
  line: string;
  /** The longer form for the card, when it says more than `line` ("In the studio · FL Studio"). */
  long?: string;
  session: OnlineSession | null;
  listening: Listening | null;
  /** Preview fixtures only (never set by the server's real path): drawn with an "Example" mark. */
  sample?: boolean;
}

/** A Session someone else can walk up to: public, not locked, and it has an address. */
export const joinable = (s: OnlineSession | null): boolean => !!s && !!s.id && !s.private && !s.locked;

/**
 * The order Bogo set: connections hosting joinable Sessions, then (my reading) anyone else in a joinable Session,
 * then available to collaborate, then anyone sharing creative activity (a status, a private Session, listening),
 * then everyone else who is online. Names break ties so the row never shuffles between refreshes.
 */
export function rank(p: OnlinePerson): number {
  if (joinable(p.session)) return p.session!.hosting ? 0 : 1;
  if (p.state === 'available') return 2;
  if (p.state === 'away') return 5;
  if (p.state !== 'online') return 3;
  return p.mode ? 4.5 : 4;
}
export const sortOnline = (list: OnlinePerson[]): OnlinePerson[] => [...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

/** Put one person together from the facts. A Session outranks a status; a status outranks listening. */
export function compose(base: Base, facts: { session: OnlineSession | null; status: StatusDoc | null; listening: Listening | null; dnd?: boolean; idle?: boolean }): OnlinePerson {
  const { session, status, listening } = facts;
  // Do Not Disturb stands beside whatever else is true. Away is only said when nothing else is.
  const mode: { mode?: Mode } = facts.dnd ? { mode: 'dnd' } : facts.idle && !session && !status && !listening ? { mode: 'idle' } : {};
  if (session) {
    const line = session.private && !session.title ? 'Private Session' : (session.hosting ? 'Hosting' : 'In Session');
    return { ...base, ...mode, state: 'session', line, session, listening: null };
  }
  if (status) return { ...base, ...mode, state: status.k === 'available' ? 'available' : 'activity', line: statusShort(status), ...(status.k === 'studio' && status.t ? { long: statusLabel(status) } : {}), session: null, listening: status.k === 'listening' ? listening : null };
  if (listening) return { ...base, ...mode, state: 'listening', line: 'Listening', session: null, listening };
  return { ...base, ...mode, state: 'online', line: mode.mode === 'dnd' ? 'Do Not Disturb' : mode.mode === 'idle' ? 'Away' : '', session: null, listening: null };
}

/* ---------- people who are not here right now (Bogo 2026-12-31: "Show connected creatives even when they are offline") ---------- */
const H = 60 * 60_000, D = 24 * H;
/** A time is told for a week, then not at all: an old one is only a reproach. */
export const SEEN_MAX_MS = 7 * D;
export const AWAY_MAX = 40;
/**
 * When someone was last here, coarsely, in the short form (under a picture) and the long one (the card). The server
 * sends only these words, never the time. Null = nothing is said: hidden, invisible, unknown, or over a week ago.
 */
export function seenWords(seen: number | null | undefined, now: number): { short: string; long: string } | null {
  if (!seen || now - seen >= SEEN_MAX_MS) return null;
  const ms = Math.max(0, now - seen);
  if (ms < H) { const m = Math.max(5, Math.floor(ms / 300_000) * 5); return { short: m + 'm ago', long: 'Active ' + m + ' minutes ago' }; }
  if (ms < D) { const h = Math.floor(ms / H); return { short: h + 'h ago', long: 'Active ' + (h === 1 ? 'an hour' : h + ' hours') + ' ago' }; }
  const d = Math.floor(ms / D);
  return { short: d + 'd ago', long: 'Last seen ' + (d === 1 ? 'a day' : d + ' days') + ' ago' };
}
/** Said in place of anything else while presence can't be read. */
export const UNKNOWN_LINE = 'Status unavailable';
type Base = Pick<OnlinePerson, 'pid' | 'handle' | 'name' | 'photo' | 'verified' | 'role'>;
export function composeAway(base: Base, seen: number | null, now: number): OnlinePerson {
  const w = seenWords(seen, now);
  return { ...base, state: 'away', line: w?.short ?? '', long: w?.long ?? 'Offline', session: null, listening: null };
}
/** Here in the last day first, latest first; then everyone else by name, so nobody moves unless something happened. */
export const sortAway = <T extends { name: string; seen: number | null }>(list: T[], now: number): T[] => {
  const recent = (x: T) => (x.seen && now - x.seen < D ? x.seen : 0);
  return [...list].sort((a, b) => recent(b) - recent(a) || a.name.localeCompare(b.name));
};

/** What the section is called: "Connections" with the online count (Bogo, 2026-12-31). The others stay on /lab/people for reference. */
export const HEADINGS = ['online', 'connections', 'people', 'live'] as const;
export type Heading = (typeof HEADINGS)[number];
export const HEADING: Heading = 'connections';
export function headingWords(kind: Heading, online: number): { title: string; count: string } {
  if (kind === 'connections') return { title: 'Connections', count: online ? online + ' online' : '' };
  if (kind === 'people') return { title: 'People', count: online ? online + ' online' : '' };
  if (kind === 'live') return { title: online ? online + ' online' : 'Connections', count: '' };
  return { title: 'Online', count: countLine(online) };
}

export type OnlineAction = 'profile' | 'message' | 'join' | 'invite' | 'listen' | 'start';
/**
 * The actions that are true for this person, in order. `hosting` is the live Session the VIEWER hosts (so they can
 * invite someone into it); a person already in a Session is not invited into another.
 */
export function actionsFor(p: OnlinePerson, viewer: { hosting: string | null }): OnlineAction[] {
  const out: OnlineAction[] = [];
  if (joinable(p.session)) out.push('join');
  if (p.listening) out.push('listen');
  out.push('message');
  // Someone who asked not to be disturbed is not invited from a face.
  if (p.mode === 'dnd') return [...out, 'profile'];
  // A Session of their own, private to the two of them until they open it. Someone already in one is not asked away.
  if (!p.session) out.push(viewer.hosting ? 'invite' : 'start');
  out.push('profile');
  return out;
}

/** The count beside the heading: only when there is someone to count. */
export const countLine = (n: number): string => (n > 0 ? String(n) : '');

/**
 * Does this request say the member is here? A page or a write does; so does the shell's beat (src/scripts/presence-beat.ts).
 * Reading an API does not: open tabs do that on timers, with nobody there.
 */
export const countsAsHere = (method: string, url: URL): boolean =>
  method !== 'GET' && method !== 'HEAD' ? true : url.pathname === '/api/presence' ? url.searchParams.has('beat') : !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/media/');

/** One beat every two minutes per browser (its tabs share it); a member is Online for five minutes after the last. */
export const BEAT_MS = 120_000;
/** With Opus in view but untouched for this long, and nothing else true, they are no longer called Online. */
export const IDLE_MS = 30 * 60_000;
/** A status keeps them here behind another app for this long after they last touched Opus, never all day. */
export const STATUS_IDLE_MS = 4 * 60 * 60_000;
/**
 * Should this tab beat? In view and used lately: yes. Otherwise only while something the member chose is still true:
 * a sound playing in Opus, or a status they set that has not ended (Opus behind FL Studio while "Producing").
 */
export const shouldBeat = (s: { hidden: boolean; idleFor: number; playing: boolean; statusUntil: number }, now: number): boolean =>
  s.playing || (s.statusUntil > now && s.idleFor < STATUS_IDLE_MS) || (!s.hidden && s.idleFor < IDLE_MS);

/** How often a page showing the row asks again, while it is in view. Never while hidden. */
export const REFRESH_MS = 60_000;
