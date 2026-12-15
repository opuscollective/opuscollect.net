/**
 * The Opus motion language: the rules, with no browser in them (tests/motion-language.test.ts). The Motion setting itself is src/lib/motion.ts.
 * Drawing lives in src/scripts/motion/, the tokens in src/styles/motion.css.
 *
 * Three levels of feedback, and one rule above them all: an action gets ONE confirmation, never two.
 *   micro      routine actions. In place, under 250 ms, no overlay, no haptic.
 *   completion significant actions. The thing itself animates (artwork lands, the waveform opens), or the centred
 *              confirmation when the action has no picture of its own. About a second, never blocks.
 *   milestone  the first time only. The completion, held a little longer with the Line's light. Remembered per
 *              member and device, so a refresh or a second time is an ordinary completion.
 */
export type Level = 'micro' | 'completion' | 'milestone';

/** Every action that answers with motion. `first` names the milestone it becomes the first time, if it has one. */
export const MOMENTS = {
  'changes-saved': { level: 'micro', say: 'Changes saved' },
  'credit-added': { level: 'micro', say: 'Credit added' },
  'request-sent': { level: 'micro', say: 'Requested' },
  'profile-updated': { level: 'completion', say: 'Profile updated' },
  'release-added': { level: 'completion', say: 'Release added', first: 'first-release' },
  'catalogue-imported': { level: 'completion', say: 'Catalogue imported', first: 'first-import' },
  'connection-established': { level: 'completion', say: 'Connected', first: 'first-connection' },
  'demo-published': { level: 'completion', say: 'Demo published', first: 'first-demo' },
  'credit-confirmed': { level: 'completion', say: 'Credit confirmed' },
  'session-started': { level: 'completion', say: 'Session started', first: 'first-session' },
  'session-completed': { level: 'completion', say: 'Session complete' },
  'session-scheduled': { level: 'completion', say: 'Session scheduled' },
  'group-joined': { level: 'completion', say: 'Joined' },
  'group-created': { level: 'completion', say: 'Group created', first: 'first-group' },
  'account-connected': { level: 'completion', say: 'Connected' },
  'booking-completed': { level: 'completion', say: 'Booking confirmed' },
  'profile-completed': { level: 'milestone', say: 'Your profile is complete', first: 'profile-completed' },
  'joined-opus': { level: 'milestone', say: 'Welcome to Opus', first: 'joined-opus' },
} as const satisfies Record<string, { level: Level; say: string; first?: string }>;
export type Moment = keyof typeof MOMENTS;

/**
 * The level to play. A milestone plays once: `seen` holds the milestone ids this member has already had on this device.
 * A moment that is only ever a milestone (profile completed, joined) falls back to a completion when seen again.
 */
export function levelFor(moment: Moment, seen: ReadonlySet<string>): Level {
  const m = MOMENTS[moment] as { level: Level; first?: string };
  if (m.first && !seen.has(m.first)) return 'milestone';
  return m.level === 'milestone' ? 'completion' : m.level;
}

/** How loud the motion may be: the member's Motion setting (src/lib/motion.ts), with Opus's 'fluid' called 'full' here. */
export type Mode = 'full' | 'reduced' | 'off';

/** What a catalogue import really did. Nothing is rounded up: a partial import never reads as complete. */
export interface ImportResult { found: number; added: number; already?: number; failed?: number }
export interface ImportSummary { tone: 'done' | 'partial' | 'none'; text: string; detail: string; progress: number; celebrate: boolean }
const n = (count: number, one: string, many = one + 's') => count + ' ' + (count === 1 ? one : many);
export function importSummary(r: ImportResult): ImportSummary {
  const found = Math.max(0, Math.floor(r.found)), added = Math.max(0, Math.min(found, Math.floor(r.added)));
  const already = Math.max(0, Math.min(found - added, Math.floor(r.already ?? 0)));
  const left = found - added - already;
  const progress = found ? (added + already) / found : 0;
  if (!found) return { tone: 'none', text: 'No releases found', detail: '', progress: 0, celebrate: false };
  if (!added && !left) return { tone: 'none', text: 'Already in your discography', detail: n(already, 'release') + ' checked', progress: 1, celebrate: false };
  if (!added) return { tone: 'none', text: 'Nothing was added', detail: n(left, 'release') + ' could not be added', progress, celebrate: false };
  if (left) return { tone: 'partial', text: added + ' of ' + found + ' added', detail: left === 1 ? '1 needs a look' : left + ' need a look', progress, celebrate: false };
  return { tone: 'done', text: n(added, 'release') + ' added', detail: already ? already + ' already there' : '', progress: 1, celebrate: true };
}

/** A request is not a connection. Only an accepted one is celebrated, and only the first time it is seen. */
export type ConnectionStatus = 'none' | 'requested' | 'incoming' | 'connected';
export function connectionMotion(status: ConnectionStatus): { moment: Moment | null; line: 'none' | 'open' | 'joined' } {
  if (status === 'connected') return { moment: 'connection-established', line: 'joined' };
  if (status === 'requested') return { moment: 'request-sent', line: 'open' };
  return { moment: null, line: status === 'incoming' ? 'open' : 'none' };
}

/**
 * Play once. A completion is keyed by the thing it happened to ("demo-published:<id>"), so coming back to the page,
 * a refresh or a second tab never plays it again. Keeps the newest `cap` keys.
 */
export function remember(played: readonly string[], key: string, cap = 200): { fresh: boolean; played: string[] } {
  if (played.includes(key)) return { fresh: false, played: [...played] };
  const next = [...played, key];
  return { fresh: true, played: next.length > cap ? next.slice(next.length - cap) : next };
}

/** A damped spring, 0 to 1 over t = 0..1. `bounce` 0 is critically smooth; 0.3 overshoots about 5%. Keep it subtle. */
export function springAt(t: number, bounce = 0.3): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const zeta = Math.min(0.999, Math.max(0.2, 1 - bounce)), zw = 6.9, w = zw / zeta, wd = w * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zw * t) * (Math.cos(wd * t) + (zw / wd) * Math.sin(wd * t));
}
/** The same spring as a CSS `linear()` easing, for transitions and the Web Animations API. */
export function springEase(bounce = 0.3, steps = 28): string {
  const out: string[] = [];
  for (let i = 0; i <= steps; i++) out.push(String(Math.round(springAt(i / steps, bounce) * 1000) / 1000));
  return 'linear(' + out.join(', ') + ')';
}
