/**
 * Quick Actions: the one list of things a member can start (Bogo 2026-12-25: "reduce the distance between opening Opus and
 * accomplishing a meaningful creative task"). Home, Create, Cmd/Ctrl+K and, later, the Opus Discord bot all read this file, so an action has one name, one icon, one rule for who may use it and one place it
 * goes. An action is never a new way of making something: it is the shortest door to the way that already exists, and
 * whatever that way asks for (rights, who can hear, review before publishing) is still asked there.
 *
 * Pure: no database, no DOM. What is true about the member arrives as `Facts` (src/server/quick-actions.ts). What a press
 * does in the browser is src/scripts/quick-actions.ts. Tests: tests/quick-actions.test.ts. Notes: docs/quick-actions.md.
 */
export type ActionKey = 'session' | 'sound' | 'post' | 'feedback' | 'work' | 'idea' | 'people' | 'studio' | 'share' | 'profile' | 'opportunity';

/**
 * What a press does. `go` opens a page; `compose` opens the feed's composer (`attach`: with the member's own music listed);
 * `file` opens the device's file picker at once; `record` opens the recorder; `feedback` asks which Sound.
 */
export type Behaviour = 'go' | 'compose' | 'attach' | 'file' | 'record' | 'feedback';

export interface ActionDef {
  key: ActionKey;
  name: string;
  /** What it does, in a few words. The accessible description everywhere, and the second line where there is room. */
  line: string;
  /** Other words people type for it in search. */
  words: string;
  behaviour: Behaviour;
  /**
   * The same action as an address, for anywhere that cannot run a script on this page: another page, a notification, the
   * Discord bot. It always works on its own and never skips a step.
   */
  link: string;
  /** Whether the bot may offer it as a link button. Nothing is ever done from Discord: the button opens Opus. */
  bot: boolean;
  /** Phosphor, 256 box, 16 stroke (src/data/lab/licenses/phosphor-MIT.txt). */
  icon: string;
}

export const ACTIONS: readonly ActionDef[] = [
  { key: 'session', name: 'Start session', line: 'Open a private room', words: 'call room collaborate live meet write together', behaviour: 'go', link: '/sessions/new?private=1', bot: true,
    icon: '<path d="M48 96v64M88 32v192M128 64v128M168 96v64M208 80v96"/>' },
  { key: 'sound', name: 'Upload sound', line: 'Choose audio from this device', words: 'demo song beat audio file track music add', behaviour: 'file', link: '/sounds/new?kind=demo', bot: true,
    icon: '<path d="M128 144V32M216 144v64H40v-64M88 72l40-40 40 40"/>' },
  { key: 'post', name: 'Create post', line: 'Words, pictures or audio', words: 'new post write share update feed', behaviour: 'compose', link: '/account/world?do=post', bot: true,
    icon: '<path d="M92.690 216H48a8 8 0 0 1-8-8v-44.690a8 8 0 0 1 2.340-5.650L165.660 34.340a8 8 0 0 1 11.310 0L221.660 79a8 8 0 0 1 0 11.310L98.340 213.660a8 8 0 0 1-5.650 2.340ZM136 64l56 56"/>' },
  { key: 'feedback', name: 'Request feedback', line: 'Ask for ears on an unfinished Sound', words: 'notes critique review opinion listen', behaviour: 'feedback', link: '/account/world?do=feedback', bot: true,
    icon: '<path d="M96 112h68M96 144h68M132 216H48a8 8 0 0 1-8-8v-84a92 92 0 0 1 92-92 92 92 0 0 1 92 92 92 92 0 0 1-92 92Z"/>' },
  { key: 'work', name: 'Add work', line: 'Find a release or credit and add it', words: 'release credit song album discography portfolio resume', behaviour: 'go', link: '/works/add', bot: true,
    icon: '<circle cx="128" cy="128" r="96"/><circle cx="128" cy="128" r="24"/><path d="M64 128a64 64 0 0 1 64-64M192 128a64 64 0 0 1-64 64"/>' },
  { key: 'idea', name: 'Record idea', line: 'Capture it before it goes. Only you hear it', words: 'voice memo microphone hum melody lyrics note', behaviour: 'record', link: '/account/world?do=idea', bot: false,
    icon: '<rect x="88" y="24" width="80" height="144" rx="40"/><path d="M128 200v40M200 128a72 72 0 0 1-144 0"/>' },
  { key: 'people', name: 'Find collaborators', line: 'Search creatives by what they do', words: 'people creatives producer vocalist engineer network connect', behaviour: 'go', link: '/search?scope=people', bot: true,
    icon: '<circle cx="84" cy="108" r="52"/><path d="M10.230 200a88 88 0 0 1 147.540 0M172 160a87.930 87.930 0 0 1 73.770 40M152.690 59.700A52 52 0 1 1 172 160"/>' },
  { key: 'studio', name: 'Book studio', line: 'See studios and request a time', words: 'studios room recording rent space', behaviour: 'go', link: '/studios', bot: true,
    icon: '<path d="M128 120v96M128 40v48M200 200v16M200 40v128M224 168h-48M56 168v48M56 40v96M32 136h48M152 88h-48"/>' },
  { key: 'share', name: 'Share music', line: 'Post one of your Sounds or releases', words: 'post song release promote feed', behaviour: 'attach', link: '/account/world?do=share', bot: true,
    icon: '<path d="m108 148 52-52M223.690 42.180a8 8 0 0 0-9.870-9.870l-192 58.220a8 8 0 0 0-1.250 14.930L108 148l42.540 87.420a8 8 0 0 0 14.930-1.250Z"/>' },
  { key: 'profile', name: 'Edit profile', line: 'Change what people see first', words: 'bio photo page settings banner', behaviour: 'go', link: '/account/profile', bot: true,
    icon: '<circle cx="128" cy="128" r="96"/><circle cx="128" cy="120" r="40"/><path d="M63.800 199.370a72 72 0 0 1 128.400 0"/>' },
  { key: 'opportunity', name: 'Create opportunity', line: 'Post paid work', words: 'hire job paid service gig', behaviour: 'go', link: '/opportunities/new', bot: true,
    icon: '<rect x="32" y="64" width="192" height="144" rx="8"/><path d="M168 64V48a16 16 0 0 0-16-16h-48a16 16 0 0 0-16 16v16M224 118.310A191.090 191.090 0 0 1 128 144a191.140 191.140 0 0 1-96-25.680M112 112h32"/>' },
];
export const ACTION = Object.fromEntries(ACTIONS.map((a) => [a.key, a])) as Record<ActionKey, ActionDef>;
export const isAction = (k: unknown): k is ActionKey => typeof k === 'string' && Object.hasOwn(ACTION, k);
export const actionIcon = (key: ActionKey, cls = 'qa-ic') => '<svg class="' + cls + '" viewBox="0 0 256 256" aria-hidden="true">' + ACTION[key].icon + '</svg>';

/**
 * Create (+): what someone brings into existence, the same five in the same order for everyone, everywhere (Bogo
 * 2026-12-31). Not Quick Actions: pins never change it. A new way of making something does not get a sixth row by existing.
 */
export const CREATE = ['session', 'idea', 'sound', 'post', 'work'] as const satisfies readonly ActionKey[];

/** What is true about this member on this build. Read on the server; a script can never claim one. */
export interface Facts {
  /** Their email is confirmed. */
  confirmed: boolean;
  /** Their profile is published. */
  published: boolean;
  /** They have started a profile, published or not. */
  profile: boolean;
  /** Features this build has: the feed, Sounds, Services, invite-only Sessions, and Sessions over Discord. */
  feed: boolean; sounds: boolean; services: boolean; sessions: boolean; remote: boolean;
  /** How many of their own things could go in a post (public Sounds, published releases). */
  shareable: number;
  /** Real studios that can be looked at. */
  studios: number;
}

/** Not possible here at all: never drawn, never mentioned. */
const OFF = 'off' as const;
/** One step away: said only in Customize, with the way to do that step. */
export interface Step { why: string; href: string; go: string }
export type Standing = 'on' | typeof OFF | Step;

const CONFIRM: Step = { why: 'Confirm your email first', href: '/verify-email', go: 'Confirm' };
const PUBLISH: Step = { why: 'Publish your profile first', href: '/start', go: 'Finish' };

/** The one rule for who may start what. The page or API behind the action still checks for itself. */
export function standing(key: ActionKey, f: Facts): Standing {
  const member = !f.confirmed ? CONFIRM : !f.published ? PUBLISH : 'on';
  switch (key) {
    case 'session': return f.sessions ? member : OFF;
    case 'sound': case 'idea': case 'feedback': return !f.sounds ? OFF : f.confirmed ? 'on' : CONFIRM;
    case 'post': return f.feed ? member : OFF;
    case 'share': return !f.feed ? OFF : member !== 'on' ? member : f.shareable > 0 ? 'on' : { why: 'Publish a Sound or release first', href: '/works/add', go: 'Add work' };
    case 'work': return f.profile ? 'on' : PUBLISH;
    case 'people': return f.confirmed ? 'on' : CONFIRM;
    case 'studio': return f.studios > 0 ? 'on' : OFF;
    case 'profile': return 'on';
    case 'opportunity': return f.services ? member : OFF;
  }
}
export const canStart = (key: ActionKey, f: Facts) => standing(key, f) === 'on';

/** At most this many are pinned: four is a two by two grid, and what is read at a glance. */
export const MAX_PINS = 4;

/** The order everything else follows. Common before rare. */
const GENERAL: readonly ActionKey[] = ['session', 'sound', 'post', 'work', 'people', 'idea', 'feedback', 'share', 'studio', 'opportunity', 'profile'];
/** Where a member starts, by what they do (src/lib/quick-start.ts says which). A beginning, not a rule: they can pin anything. */
export const STARTS = {
  music: ['session', 'sound', 'idea', 'post'],
  producer: ['sound', 'session', 'people', 'work'],
  voice: ['idea', 'session', 'sound', 'people'],
  audio: ['session', 'work', 'people', 'post'],
  visual: ['post', 'work', 'people', 'profile'],
  business: ['people', 'post', 'opportunity', 'session'],
  none: ['session', 'sound', 'post', 'work'],
} as const satisfies Record<string, readonly ActionKey[]>;
export type Start = keyof typeof STARTS;

/** Their first four: the ones for what they do, with any that can't be used yet replaced by the next that can. */
export function defaults(start: Start, f: Facts): ActionKey[] {
  return [...new Set<ActionKey>([...STARTS[start], ...GENERAL])].filter((k) => canStart(k, f)).slice(0, MAX_PINS);
}

/** What was sent as a pinned list, made safe: known actions, once each, at most four. Null = not a list. */
export function cleanPins(v: unknown): ActionKey[] | null {
  return Array.isArray(v) ? [...new Set(v.filter(isAction))].slice(0, MAX_PINS) : null;
}

/** Everything a surface needs, in the member's order. */
export interface QuickState {
  /** Shown on Home and first everywhere else. Empty = the member unpinned them all, and Home shows none. */
  pins: ActionKey[];
  /** The other actions that work for them, in the general order. */
  rest: ActionKey[];
  /** One step away, for Customize. */
  steps: ({ key: ActionKey } & Step)[];
  /** The member chose this order; false = it is where people like them start. */
  own: boolean;
  /** What Restore defaults would give. */
  start: ActionKey[];
  /** Whether a Session can be held over Discord here; if not, Start session opens the in-person form. */
  remote: boolean;
}
/**
 * `saved` is the member's own list, or null when they have never changed it. An action they pinned that has stopped being
 * possible is left out here but kept in what is saved, so it is back in its place when it works again.
 */
export function resolve(saved: ActionKey[] | null, start: Start, f: Facts): QuickState {
  const first = defaults(start, f), pins = saved ? saved.filter((k) => canStart(k, f)) : first;
  const rest = GENERAL.filter((k) => !pins.includes(k) && canStart(k, f));
  const steps = GENERAL.flatMap((key) => { const s = standing(key, f); return typeof s === 'object' ? [{ key, ...s }] : []; });
  return { pins, rest, steps, own: saved !== null, start: first, remote: f.remote };
}

/** The same state after the member changes their pins, worked out on the page so it answers at once. The server's own answer follows. */
export const withPins = <S extends QuickState>(s: S, pins: ActionKey[] | null): S => {
  const can = new Set([...s.pins, ...s.rest]), next = (pins ?? s.start).filter((k) => can.has(k)).slice(0, MAX_PINS);
  return { ...s, pins: next, rest: GENERAL.filter((k) => can.has(k) && !next.includes(k)), own: pins !== null };
};

/** The address of an action for this member. A Session begins invite only, whichever form it opens on. */
export const linkOf = (key: ActionKey, s: Pick<QuickState, 'remote'>) => (key === 'session' && !s.remote ? '/sessions/new?kind=place&private=1' : ACTION[key].link);

/** Actions whose name, line or other words begin with every word typed. Best first: the name, then the rest; pins break ties. */
export function findActions(q: string, s: Pick<QuickState, 'pins' | 'rest'>, limit = 4): ActionKey[] {
  const words = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length || q.trim().length < 2) return [];
  const all = [...s.pins, ...s.rest];
  return all.map((key, i) => {
    const a = ACTION[key], name = a.name.toLowerCase().split(' '), more = a.words.split(' ');
    const at = words.map((w) => (name[0]!.startsWith(w) ? 3 : name.some((n) => n.startsWith(w)) ? 2 : more.some((n) => n.startsWith(w)) ? 1 : 0));
    return { key, score: at.some((x) => !x) ? 0 : at.reduce<number>((a, b) => a + b, 0) / words.length, i };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit).map((x) => x.key);
}

/**
 * The actions the Opus Discord bot may offer, as link buttons into Opus. The bot never does an action itself: it hands
 * over the address, and Opus asks for everything it always asks for. Not wired to the bot yet (docs/quick-actions.md).
 */
export function botActions(s: Pick<QuickState, 'pins' | 'rest' | 'remote'>, site: string, limit = 5): { key: ActionKey; label: string; url: string }[] {
  return [...s.pins, ...s.rest].filter((k) => ACTION[k].bot).slice(0, limit).map((key) => ({ key, label: ACTION[key].name, url: site.replace(/\/$/, '') + linkOf(key, s) }));
}
