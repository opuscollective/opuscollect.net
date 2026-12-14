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
}

export const PER_DAY = 2;
export const GAP_MS = 90_000;
/** Wait this long after the page settles, so guidance never races the page's own arrival. */
export const SETTLE_MS = 2200;
import { PROFILE_LINK_PUBLIC } from './link-copy.ts';


export const GUIDES: GuideItem[] = [
  {
    id: 'demos-private', version: 1, kind: 'hint', order: 10,
    anchor: '.rail__i[href="/demos"]',
    // Only on the two calm landing pages: anchored to the rail, the popover lies over the page's left edge, so it must never land on a list or a form (QA-11).
    on: ['/account/world$', '/discover$'],
    title: 'A place for unfinished music',
    body: 'Keep a beat, a verse or a voice memo in Demos. It stays private until you choose who hears it.',
    go: { label: 'Open Demos', href: '/demos' },
  },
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
export function mayShow(c: Pick<GuideContext, 'busy' | 'shown' | 'now'>): boolean {
  if (c.busy) return false;
  const day = c.shown.filter((t) => c.now - t < 86_400_000);
  if (day.length >= PER_DAY) return false;
  const last = day[day.length - 1];
  return !(last && c.now - last < GAP_MS);
}

/** The one item to show now, or null. */
export function pick(items: GuideItem[], c: GuideContext): GuideItem | null {
  if (!mayShow(c)) return null;
  const ok = items.filter((i) => !i.quiet && eligible(i, c)).sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  return ok[0] ?? null;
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
