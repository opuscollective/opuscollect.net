/**
 * Feature guidance (Bogo 2026-12-12): the list of things Opus may point out, and the rules for when.
 *
 * Three shapes (styles in system.css, behaviour in src/scripts/guide.ts):
 *   hint      anchored to the control it describes (a popover with an arrow)
 *   announce  a dismissible line at the top of a page (drawn into the page's `[data-guide-slot]`, else the top of `.pg` / `.app__wrap`)
 *   intro     a first-use introduction: a centred sheet on desktop, a bottom sheet on phones
 *
 * Rules, enforced in one place (`pick`): only members; one piece of guidance at a time; at most `PER_DAY` a day and
 * never two within `GAP_MS`; nothing while music plays, a call is open, an upload runs, a dialog is open or someone
 * is typing; a dismissal is remembered per member (KV `guide:<userId>`, mirrored in the browser) by id AND version,
 * so raising an item's version shows it once more to people who saw the old one. Guidance never repeats what the
 * screen already says: if a screen needs explaining, fix the screen.
 *
 * To add one: add an entry here. Nothing else is needed for a hint or an announcement.
 */
export type GuideKind = 'hint' | 'announce' | 'intro';

export interface GuideItem {
  /** Stable id, kebab-case. */
  id: string;
  /** Raise to show a changed feature again to members who dismissed the earlier wording. */
  version: number;
  kind: GuideKind;
  title: string;
  body: string;
  /** hint: CSS selector(s) of the control, first visible match wins. announce: optional selector of the slot. */
  anchor?: string;
  /** Path prefixes where it may show (default: anywhere). An exact path ends with `$`. */
  on?: string[];
  /** Path prefixes where it must not show (for example the place it points to). */
  notOn?: string[];
  /** One optional action. Following it counts as seen. */
  go?: { label: string; href: string };
  /** Lower shows first when several are eligible. */
  order?: number;
  /** Show only from this many days after the member's first visit on this device (progressive guidance). */
  afterDays?: number;
  /** Only at this width class. */
  only?: 'phone' | 'desktop';
  /** Mark the anchor with a quiet dot instead of opening by itself; the hint opens when the anchor is hovered or focused. */
  quiet?: boolean;
  /** Part of the welcome tour (see below): paced by `TOUR_GAP_MS` alone, and "Skip tips" puts the whole tour away. */
  tour?: boolean;
}

export const PER_DAY = 2;
export const GAP_MS = 90_000;
/** Wait this long after the page settles, so guidance never races the page's own arrival. */
export const SETTLE_MS = 2200;
import { PROFILE_LINK_PUBLIC } from './link-copy.ts';


/**
 * The welcome tour (Bogo 2026-12-24: "for new accounts, we need to show them around... like sounds is for this...
 * it should teach them how to use Opus to the best of their abilities"). One cue per place, anchored to the one
 * control that place is for, said once and put away with Got it, by using the control, or all at once with
 * "Skip tips". A cue says what a newcomer could not know from the screen, never what is not live.
 * Tour cues are not held to the two-a-day cap (someone looking around on their first day meets each place's cue
 * as they arrive), only to `TOUR_GAP_MS`, one at a time, and never while the member is busy.
 */
export const TOUR_GAP_MS = 20_000;

export const GUIDES: GuideItem[] = [
  {
    id: 'tour-home', version: 1, kind: 'hint', tour: true, order: 1,
    anchor: '.fd-new:not(.fd-new--link), .fd-fab',
    on: ['/account/world$'],
    title: 'Post what you’re making',
    body: 'Words, pictures or a sound. Home is where creatives on Opus see each other’s work, so this is how people find yours.',
  },
  {
    id: 'tour-world', version: 1, kind: 'hint', tour: true, order: 2,
    anchor: '.world:not([data-sessions]) [data-search]',
    on: ['/world'],
    title: 'Everyone on Opus, by city',
    body: 'Search any city to see who creates there. Open a person to hear their work and connect.',
  },
  {
    id: 'tour-sounds', version: 1, kind: 'hint', tour: true, order: 3,
    anchor: '.pg-acts a[href="/sounds/new"]',
    on: ['/sounds$'],
    title: 'Sounds is for unfinished music',
    body: 'Upload a demo, a beat, a loop or an open verse. Keep it to yourself, share it with your connections, or make it public to find collaborators.',
  },
  {
    id: 'tour-sessions', version: 1, kind: 'hint', tour: true, order: 4,
    anchor: '.world[data-sessions] [data-sessions-panel] a[href="/sessions/new"]',
    on: ['/world'],
    title: 'Create together, live',
    body: 'A Session is a live voice room in the Opus Collective Discord. Start one now, or ask to join one that’s live.',
  },
  {
    id: 'tour-connections', version: 1, kind: 'hint', tour: true, order: 5,
    anchor: '.pg-acts a[href="/musicians"], nav.tabs[data-tabs]',
    on: ['/network$'],
    title: 'Connections are your people',
    body: 'Connecting is mutual. You see when each other is online, and you can share sounds with your connections alone.',
  },
  {
    id: 'tour-profile', version: 1, kind: 'hint', tour: true, order: 6,
    anchor: '.btn-app[href$="?edit=1"]',
    title: 'This page is your portfolio',
    body: 'Add your releases, credits and photos, and choose what leads. It’s what people see before they connect.',
  },
  // 'demos-private' (a hint about Demos on Home and Discover) was removed in the 2026-12-14 mobile pass: Discover's
  // "Upload demo" action says what Demos is, and who can hear a Demo is decided (and explained) on the upload page.
  {
    id: 'world-map', version: 1, kind: 'hint', order: 20, only: 'phone',
    anchor: ".world[data-view='list'] .world__mode",
    on: ['/world'],
    title: 'The map is one tap away',
    body: 'World opens on people and places. Open the map to travel the globe and see who is live.',
  },
  {
    id: 'profile-share', version: 1, kind: 'hint', order: 30, afterDays: 1,
    anchor: '[data-guide="share-own"]',
    title: 'Your page has its own address',
    body: PROFILE_LINK_PUBLIC ? 'Share it anywhere. People can see your work without an account.' : 'Share it anywhere. Members can see it now, and it opens to everyone at launch.',
  },
];

export type Seen = Record<string, number>;

export interface GuideContext {
  path: string;
  phone: boolean;
  /** Days since the first visit on this device. */
  days: number;
  seen: Seen;
  /** Timestamps (ms) of guidance shown, newest last. */
  shown: number[];
  now: number;
  /** True when the member is busy: playback, a call, an upload, typing, an open dialog. */
  busy: boolean;
  /** Whether an item's anchor is on screen (hints only). */
  has: (item: GuideItem) => boolean;
}

const at = (path: string, rule: string) => (rule.endsWith('$') ? path === rule.slice(0, -1) : path === rule || path.startsWith(rule.endsWith('/') ? rule : rule + '/') || path === rule.replace(/\/$/, ''));

export function seen(s: Seen, item: Pick<GuideItem, 'id' | 'version'>): boolean {
  return (s[item.id] ?? 0) >= item.version;
}

export function eligible(item: GuideItem, c: GuideContext): boolean {
  if (seen(c.seen, item)) return false;
  if (item.only === 'phone' && !c.phone) return false;
  if (item.only === 'desktop' && c.phone) return false;
  if (item.on && !item.on.some((r) => at(c.path, r))) return false;
  if (item.notOn && item.notOn.some((r) => at(c.path, r))) return false;
  if ((item.afterDays ?? 0) > c.days) return false;
  if (item.kind === 'hint' && !c.has(item)) return false;
  return true;
}

/** Whether anything may be shown right now (the pacing rules), whatever the item. */
export function mayShow(c: Pick<GuideContext, 'busy' | 'shown' | 'now'>, tour = false): boolean {
  if (c.busy) return false;
  const day = c.shown.filter((t) => c.now - t < 86_400_000);
  if (!tour && day.length >= PER_DAY) return false;
  const last = day[day.length - 1];
  return !(last && c.now - last < (tour ? TOUR_GAP_MS : GAP_MS));
}

/** The one item to show now, or null. */
export function pick(items: GuideItem[], c: GuideContext): GuideItem | null {
  const ok = items.filter((i) => !i.quiet && eligible(i, c)).sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  return ok.find((i) => mayShow(c, i.tour)) ?? null;
}

/** Keep only well-formed entries of a stored map (the server and the browser both read untrusted JSON). */
export function cleanSeen(v: unknown): Seen {
  const out: Seen = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (/^[a-z0-9][a-z0-9-]{1,48}$/.test(k) && typeof n === 'number' && Number.isInteger(n) && n > 0 && n < 1000) out[k] = n;
    if (Object.keys(out).length >= 200) break;
  }
  return out;
}

export function mergeSeen(a: Seen, b: Seen): Seen {
  const out: Seen = { ...a };
  for (const [k, n] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, n);
  return out;
}
