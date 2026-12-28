/**
 * The selected surface, stretching (docs/opus-motion-system.md, "Selection"). Its leading edge sets off first and the
 * other edge follows, so for a moment it spans both places and the eye is carried from one to the next. Two durations,
 * nothing else: the edges are ordinary CSS transitions, so a second choice turns it round from wherever it is.
 */
export interface Pull { lead: number; pull: number }
/** `lead` = how long the first edge takes; `pull` = how much later the second arrives, at most. */
export const STRETCH: Pull = { lead: 170, pull: 90 };
/** Beyond this many pixels the pull is eased, so crossing a long row never draws a bar across it. */
const SOFT = 160;

/** Durations (ms) for the two edges, for a move of `by` pixels: positive goes right, or down. */
export function edges(by: number, { lead, pull }: Pull = STRETCH): { start: number; end: number } {
  const d = Math.abs(by);
  if (d < 1) return { start: lead, end: lead };
  const late = Math.round(lead + pull * Math.min(1, SOFT / d));
  return by > 0 ? { start: late, end: lead } : { start: lead, end: late };
}
