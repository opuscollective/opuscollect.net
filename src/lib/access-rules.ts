/**
 * How Opus grows while it is open by invitation, set by admins on /account/access/manage (Bogo 2027-01-01: "administrative
 * control over member invitation allowances, total capacity and the ability to pause invitation-based growth"). Pure, so
 * every rule can be tested (tests/access-rules.test.ts); src/server/access.ts keeps the document and asks here.
 * Nothing here ends an account or an invitation: a pause or a full house only waits, and the link works again afterwards.
 */
export const DEFAULT_ALLOWANCE = 3, MAX_ALLOWANCE = 50, MAX_CAPACITY = 1_000_000;

export interface AccessRules {
  /** Invitations each member may make. */ allowance: number;
  /** One member's own number, by user id, in place of the above. */ per: Record<string, number>;
  /** The most accounts there may be; null = no limit. Team addresses are never turned away. */ capacity: number | null;
  /** Members can't invite, and the links they already sent wait. Admin links go on working. */ membersPaused: boolean;
  /** Nobody new can join, whoever invited them. */ joiningPaused: boolean;
}
const whole = (v: unknown, max: number): number | null => {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 0 && n <= max ? n : null;
};
/** Whatever was stored, as rules that can be relied on. Anything unreadable is the ordinary rule, never "no limit by accident". */
export function readRules(v: unknown): AccessRules {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, per: Record<string, number> = {};
  for (const [id, n] of Object.entries((o.per && typeof o.per === 'object' ? o.per : {}) as Record<string, unknown>)) { const k = whole(n, MAX_ALLOWANCE); if (k !== null && /^[\w-]{6,64}$/.test(id)) per[id] = k; }
  return { allowance: whole(o.allowance, MAX_ALLOWANCE) ?? DEFAULT_ALLOWANCE, per, capacity: whole(o.capacity, MAX_CAPACITY), membersPaused: o.membersPaused === true, joiningPaused: o.joiningPaused === true };
}
/** What an admin typed. An error names the field; nothing is saved half. */
export function planRules(now: AccessRules, b: Record<string, unknown>): AccessRules | { error: string; field: string } {
  const allowance = whole(b.allowance, MAX_ALLOWANCE), blank = b.capacity === '' || b.capacity === null || b.capacity === undefined, capacity = blank ? null : whole(b.capacity, MAX_CAPACITY);
  if (allowance === null) return { error: `Choose a number from 0 to ${MAX_ALLOWANCE}.`, field: 'allowance' };
  if (!blank && !capacity) return { error: 'Type a whole number, or leave it empty for no limit.', field: 'capacity' };
  return { ...now, allowance, capacity, membersPaused: b.membersPaused === true, joiningPaused: b.joiningPaused === true };
}
export const allowanceOf = (r: AccessRules, userId: string): number => r.per[userId] ?? r.allowance;

export type Held = 'paused' | 'full' | 'members';
/** Why nobody can join with this invitation right now; null = they can. `byMember` = a member made it, not the team. */
export function held(r: AccessRules, accounts: number, byMember: boolean): Held | null {
  if (r.joiningPaused) return 'paused';
  if (r.capacity !== null && accounts >= r.capacity) return 'full';
  return byMember && r.membersPaused ? 'members' : null;
}
/** What the person holding the link is told. Their invitation is never spent by this. */
export const HELD_SAYS: Record<Held, string> = {
  paused: 'Opus isn’t taking new members right now. Your invitation hasn’t been used. Try it again soon.',
  full: 'Opus is full for now. Your invitation hasn’t been used. Try it again when there is more room.',
  members: 'Invitations from members are paused right now. Yours hasn’t been used. Try it again soon.',
};
