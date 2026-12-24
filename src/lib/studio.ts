/**
 * Automatic status (Bogo 2026-12-24: "it automatically updates. Because I'm not even gonna automatically update what
 * I'm doing"; "they just should have Opus open whenever they're making music"). Pure rules, tested in
 * tests/studio.test.ts. The server side is src/server/studio.ts, the listener src/server/gateway-room.ts.
 *
 * Two automatic sources, and only two:
 * - **A Session** on Opus ("Hosting" / "In Session"): a fact Opus already has (src/server/presence.ts). Nothing new.
 * - **A music app, as Discord reports it** for a member who linked Discord AND switched this on: shown as
 *   "In the studio". Only the fact that one of the apps below is running is ever kept; the app's name is shown only
 *   when the member chose that too. What they are working on (Discord's details, state, project names), any other app
 *   or game, and anything about members who did not opt in is never read into Opus at all.
 *
 * It is true only while the member has Opus open: the check is made by their own open page (the shell's beat), never
 * by a timer on the server. Opus closed = no check = nothing shown, and what was shown ends by itself within minutes.
 */

/** off = never asked of Discord; on = "In the studio"; app = "In the studio" with the app's name. */
export type StudioShare = 'off' | 'on' | 'app';
export const isStudioShare = (v: unknown): v is StudioShare => v === 'off' || v === 'on' || v === 'app';

/**
 * The apps that mean "making music". Matched against the start of the name Discord shows ("FL Studio 21",
 * "Ableton Live 12 Suite"); the label is Opus's own spelling, so no text from Discord is ever shown.
 * Add an app here only; keep the patterns anchored so a game that merely contains a word never matches.
 */
export const STUDIO_APPS: { label: string; match: RegExp }[] = [
  { label: 'Ableton Live', match: /^ableton( live)?\b/ },
  { label: 'FL Studio', match: /^fl studio\b/ },
  { label: 'Logic Pro', match: /^logic pro\b/ },
  { label: 'Pro Tools', match: /^pro tools\b/ },
  { label: 'Studio One', match: /^(presonus )?studio one\b/ },
  { label: 'Cubase', match: /^cubase\b/ },
  { label: 'Nuendo', match: /^nuendo\b/ },
  { label: 'REAPER', match: /^reaper\b/ },
  { label: 'Bitwig Studio', match: /^bitwig\b/ },
  { label: 'Reason', match: /^reason( \d+)?( studios?)?$/ },
  { label: 'GarageBand', match: /^garageband\b/ },
  { label: 'LUNA', match: /^luna$/ },
  { label: 'Maschine', match: /^maschine\b/ },
  { label: 'MPC', match: /^(akai )?mpc( beats| software| \d+)?$/ },
  { label: 'Serato Studio', match: /^serato studio\b/ },
  { label: 'Cakewalk', match: /^cakewalk\b/ },
  { label: 'Digital Performer', match: /^digital performer\b/ },
  { label: 'Adobe Audition', match: /^(adobe )?audition\b/ },
  { label: 'Audacity', match: /^audacity\b/ },
  { label: 'Renoise', match: /^renoise\b/ },
  { label: 'LMMS', match: /^lmms\b/ },
  { label: 'Waveform', match: /^(tracktion )?waveform\b/ },
  { label: 'Mixbus', match: /^(harrison )?mixbus\b/ },
  { label: 'Ardour', match: /^ardour\b/ },
  { label: 'Samplitude', match: /^samplitude\b/ },
  { label: 'BandLab', match: /^bandlab\b/ },
];
const LABELS = new Set(STUDIO_APPS.map((a) => a.label));
/** A label Opus itself wrote (what may be stored and shown), else nothing. */
export const studioLabel = (v: unknown): string => (typeof v === 'string' && LABELS.has(v) ? v : '');

/**
 * The music app among someone's Discord activities, by Opus's label, or null. Only "Playing" activities (type 0: an
 * app Discord detected running) and only their `name`; nothing else on the activity is looked at.
 */
export function studioApp(activities: unknown): string | null {
  if (!Array.isArray(activities)) return null;
  for (const a of activities.slice(0, 20)) {
    if (!a || typeof a !== 'object' || (a as { type?: unknown }).type !== 0) continue;
    const raw = (a as { name?: unknown }).name;
    if (typeof raw !== 'string') continue;
    const name = raw.slice(0, 80).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const hit = STUDIO_APPS.find((x) => x.match.test(name));
    if (hit) return hit.label;
  }
  return null;
}

/** All Opus keeps of one Discord presence: whose it is, the music app (by label) and whether they are at the computer. */
export interface StudioFact { id: string; app: string | null; live: boolean }
const ID = /^\d{5,25}$/;
/**
 * Cut one presence from Discord (an update, or an entry of a snapshot) down to a StudioFact. "Idle" is Discord saying
 * nobody has touched the computer for a while: an app left open is not someone in the studio, so it does not count.
 */
export function studioFact(p: unknown): StudioFact | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as { user?: { id?: unknown }; status?: unknown; activities?: unknown };
  const id = String(o.user?.id ?? '');
  if (!ID.test(id)) return null;
  const live = o.status === 'online' || o.status === 'dnd';
  return { id, app: live ? studioApp(o.activities) : null, live };
}

/** Discord's privileged "Presence" intent, asked for only while a member who opted in has Opus open. */
export const PRESENCE_INTENT = 1 << 8;
/** An application's public flags say whether the Presence intent is switched on for it (approved, or enabled in the portal). */
export const hasPresenceIntent = (flags: unknown): boolean => typeof flags === 'number' && (flags & ((1 << 12) | (1 << 13))) !== 0;

/** An automatic status is written this far ahead and renewed by every check, so it ends by itself soon after Opus closes. */
export const STUDIO_TTL_MS = 6 * 60_000;
/** A page left open and untouched this long stops asking, unless the last answer was "in the studio". */
export const STUDIO_IDLE_MS = 4 * 60 * 60_000;
/** How long a "yes" keeps a page asking (a little more than two checks). */
export const STUDIO_HIT_MS = 5 * 60_000;
/**
 * Should a page that is NOT otherwise beating (hidden behind the music app, or untouched) still ask about the studio?
 * Only for a member who switched it on, and only while it can be true: they touched Opus in the last four hours, or
 * the last check found them in the studio.
 */
export const shouldAskStudio = (s: { on: boolean; idleFor: number; lastHit: number }, now: number): boolean =>
  s.on && (s.idleFor < STUDIO_IDLE_MS || (s.lastHit > 0 && now - s.lastHit < STUDIO_HIT_MS));

/** What a check answers, in the `x-studio` header: off (not switched on), wait (Discord not read yet), yes, no. */
export type StudioAnswer = 'off' | 'wait' | 'yes' | 'no';
