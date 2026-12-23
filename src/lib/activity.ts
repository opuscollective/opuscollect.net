/**
 * What a post can carry and what a post can BE (Bogo 2026-12-22: the feed is "the central activity layer of the entire
 * Opus creative ecosystem"; "Prepare the feed to eventually support native activity from Releases, Library, Works,
 * Sessions, collaborations and professional opportunities without requiring a fundamental rewrite... Do not build all
 * of these integrations immediately. Establish an extensible foundation.").
 *
 * Two small lists, and the feed is written against them, never against a named kind:
 *
 *  - REF_KINDS: the things a post can point at (`posts.ref_kind`, `posts.ref_id`). The post stores only the pointer.
 *    What is drawn is read again on every request through that kind's own public rule (src/server/feed-refs.ts), so a
 *    thing that stops being public disappears from every post that carried it.
 *  - ACTIVITIES: things that happen elsewhere on Opus and arrive in the feed as a post made by the product on the
 *    member's behalf (`posts.activity`). NULL means a member wrote the post themselves.
 *
 * Adding one later is: a line here with `live: true`, a source in feed-refs.ts, and one call to `postActivity` from the
 * feature. No migration, no change to the feed's queries, ranking, markup or pages.
 * `live: false` entries are reserved names only: nothing reads, writes or shows them.
 */

export interface RefKind {
  /** The word shown where a kind needs naming ("Sound", "Release"). */
  label: string;
  /** Whether a member can attach one of their own from the composer. */
  attach: boolean;
  live: boolean;
}

export const REF_KINDS = {
  sound: { label: 'Sound', attach: true, live: true },
  release: { label: 'Release', attach: true, live: true },
  // Reserved. Each needs its source (the public rule and the card) before it is switched on.
  work: { label: 'Credit', attach: false, live: false },
  session: { label: 'Session', attach: false, live: false },
  opportunity: { label: 'Opportunity', attach: false, live: false },
  service: { label: 'Service', attach: false, live: false },
  event: { label: 'Event', attach: false, live: false },
} as const satisfies Record<string, RefKind>;
export type RefKindKey = keyof typeof REF_KINDS;

export const isRefKind = (v: unknown): v is RefKindKey => typeof v === 'string' && Object.hasOwn(REF_KINDS, v);
export const isLiveRefKind = (v: unknown): v is RefKindKey => isRefKind(v) && REF_KINDS[v].live;

export interface Activity {
  /** The kind of thing it points at. */
  ref: RefKindKey;
  /** The quiet line over the post, after the member's name is already in the header: "New release". */
  line: string;
  live: boolean;
}

export const ACTIVITIES = {
  release_published: { ref: 'release', line: 'New release', live: false },
  sound_published: { ref: 'sound', line: 'New in their Library', live: false },
  credit_confirmed: { ref: 'work', line: 'New credit', live: false },
  session_opened: { ref: 'session', line: 'Opened a Session', live: false },
  collab_open: { ref: 'sound', line: 'Open to collaborate', live: false },
  opportunity_posted: { ref: 'opportunity', line: 'New opportunity', live: false },
} as const satisfies Record<string, Activity>;
export type ActivityKey = keyof typeof ACTIVITIES;

export const isActivity = (v: unknown): v is ActivityKey => typeof v === 'string' && Object.hasOwn(ACTIVITIES, v);
/** An activity the feed may write and show today: it is switched on and so is the kind it points at. */
export const isLiveActivity = (v: unknown): v is ActivityKey => isActivity(v) && ACTIVITIES[v].live && REF_KINDS[ACTIVITIES[v].ref].live;
/** The line over an activity post; nothing for a member's own post or a name this build does not know. */
export const activityLine = (v: unknown): string => (isLiveActivity(v) ? ACTIVITIES[v].line : '');
