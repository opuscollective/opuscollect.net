/**
 * The Opus motion system: one setting, read everywhere. Members choose it at Settings > Accessibility > Motion, as
 * System default (auto), Full motion (fluid), Reduced motion (reduced) or No motion (off).
 *
 * Preference (saved in this browser, like the theme): 'auto' | 'fluid' | 'reduced' | 'off'.
 * Mode (what the page uses): 'fluid' | 'reduced' | 'off', on <html data-motion>.
 * - auto follows the operating system's prefers-reduced-motion. If, in auto, the device keeps
 *   struggling to draw frames (several seconds in a row, sampled lightly), the session settles on
 *   'reduced'. It never flips back and forth on a short stutter.
 * - An explicit choice always wins, including over the operating system.
 * The inline script in BaseLayout applies the mode before first paint; CSS reads the tokens in tokens.css.
 * New code never asks the device itself (no `prefers-reduced-motion` in a sheet or a script, tests/motion-pref.test.ts):
 * it reads the mode, so a member's own choice reaches everything that is built later as well.
 */
export type MotionPref = 'auto' | 'fluid' | 'reduced' | 'off';
export type MotionMode = 'fluid' | 'reduced' | 'off';

export const MOTION_KEY = 'opus.motion';
export const MOTION_SESSION_KEY = 'opus.motion.auto';

const isMode = (v: unknown): v is MotionMode => v === 'fluid' || v === 'reduced' || v === 'off';

/** The mode in effect on this page right now. Server-side (no document): 'fluid'. */
export function motion(): MotionMode {
  if (typeof document === 'undefined') return 'fluid';
  const m = document.documentElement.dataset.motion;
  return isMode(m) ? m : 'fluid';
}

/** Scale a duration (ms) for the current mode: Reduced is quicker, Off is instant. */
export function dur(ms: number, mode: MotionMode = motion()): number {
  return mode === 'off' ? 0 : mode === 'reduced' ? Math.round(ms * 0.5) : ms;
}

/** Run a callback whenever the mode changes. Returns an unsubscribe function. */
export function onMotion(fn: (m: MotionMode) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<MotionMode>).detail);
  window.addEventListener('opus:motion', h);
  return () => window.removeEventListener('opus:motion', h);
}

/** How a scroll that a script starts should travel: `scrollTo({ behavior: glide() })`. */
export const glide = (): ScrollBehavior => (motion() === 'fluid' ? 'smooth' : 'auto');

/** The four choices, in the order they are offered. */
export const MOTION_CHOICES: { value: MotionPref; label: string; short: string; hint: string }[] = [
  { value: 'auto', label: 'System default', short: 'System', hint: 'Follows this device’s setting.' },
  { value: 'fluid', label: 'Full motion', short: 'Full', hint: 'Everything moves as designed, whatever this device asks for.' },
  { value: 'reduced', label: 'Reduced motion', short: 'Reduced', hint: 'Things fade instead of travelling.' },
  { value: 'off', label: 'No motion', short: 'None', hint: 'Every change happens at once.' },
];

/** Resolve a preference to a mode (pure, for tests). */
export function resolveMotion(pref: MotionPref, osReduce: boolean, sessionAuto?: string | null): MotionMode {
  if (pref !== 'auto') return pref;
  if (osReduce) return 'reduced';
  return sessionAuto === 'reduced' ? 'reduced' : 'fluid';
}
