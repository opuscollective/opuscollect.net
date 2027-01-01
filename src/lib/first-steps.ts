/**
 * First steps (Bogo 2026-12-25, the goal-gradient principle in docs/interaction-standards.md): what a new member has
 * really done on Opus, and what is left. Four things, each of them a real action that already has its own page.
 *  - A step is done only when the thing itself exists. Nothing is counted for looking, and nothing is pre-filled:
 *    the published page counts because the member published it.
 *  - Progress is said as a count ("2 of 4"), never a percentage. No dates, no streaks, no reminders.
 *  - Every step is optional and the list can be put away for good. It is not drawn once everything is done.
 */
export interface FirstFacts {
  /** The page is published and the email confirmed. Before that, setup itself is the only next step (next-steps.ts). */
  live: boolean;
  /** Makes music (isMusicSpecialty): their work is releases and sounds. Anyone else's is their portfolio. */
  music: boolean;
  /** Their releases can be brought in from Spotify on this build. */
  releases?: boolean;
  /** Sounds are available on this build. */
  sounds: boolean;
  city: string;
  works: number; soundCount: number; photos: number; accepted: number; asked: number; sessions: number;
}
export type FirstKey = 'page' | 'work' | 'sound' | 'portfolio' | 'people' | 'session';
export interface FirstStep { key: FirstKey; title: string; href: string; done: boolean; /** A true word about a step that is under way. */ note?: string }

/** The id this list is put away under, in the member's guidance record (/api/guide). */
export const FIRST_STEPS_ID = 'first-steps';

const LEADS: Record<string, FirstKey[]> = { create: ['people', 'session'], finish: ['sound', 'people'], showcase: ['work', 'portfolio'], studio: ['people'], list: [], explore: ['people'] };

/** The list in the order it helps this member, done things first. Empty while setup is unfinished. */
export function firstSteps(f: FirstFacts, intent = ''): FirstStep[] {
  if (!f.live) return [];
  const make: FirstStep[] = f.music
    ? [f.releases ? { key: 'work', title: 'Bring in your releases', href: '/works/spotify', done: f.works > 0 } : { key: 'work', title: 'Add a work you’re on', href: '/works/add', done: f.works > 0 },
      ...(f.sounds ? [{ key: 'sound' as const, title: 'Upload a sound', href: '/sounds/new', done: f.soundCount > 0 }] : [])]
    : [{ key: 'portfolio', title: 'Add to your portfolio', href: '/account/photos', done: f.photos > 0 || f.works > 0 }];
  const open: FirstStep[] = [
    ...make,
    { key: 'people', title: f.city ? 'Connect with someone in ' + f.city : 'Connect with someone', href: '/world', done: f.accepted > 0, ...(!f.accepted && f.asked ? { note: 'Request sent' } : {}) },
    { key: 'session', title: 'Create in a Session', href: '/world?show=sessions', done: f.sessions > 0 },
  ];
  const lead = LEADS[intent] ?? [];
  const rank = (s: FirstStep) => (s.done ? -1 : lead.includes(s.key) ? lead.indexOf(s.key) : 10);
  const rest = open.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map((x) => x.s);
  return [{ key: 'page', title: 'Publish your page', href: '/me', done: true }, ...rest];
}

/** What the list says about itself, or null when there is nothing left to say. */
export function firstProgress(steps: FirstStep[]): { done: number; of: number } | null {
  const done = steps.filter((s) => s.done).length;
  return !steps.length || done === steps.length ? null : { done, of: steps.length };
}
