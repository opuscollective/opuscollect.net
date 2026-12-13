/**
 * The pure rules behind age and terms confirmation (the server half is src/server/consent.ts).
 * Only the boolean `true` is a yes: "true", 1, "on", {} and a missing value are all a no.
 */
export type ConsentField = 'agree' | 'adult';

/** Which confirmation is missing, terms first; null when both were given. */
export function consentProblem(given: { agree?: unknown; adult?: unknown } | null | undefined): ConsentField | null {
  if (!given || given.agree !== true) return 'agree';
  if (given.adult !== true) return 'adult';
  return null;
}

/**
 * Continue with Discord: the round trip to Discord carries whether the person ticked both confirmations before
 * leaving Opus. A new account is made only when the stored state says so; signing in to an existing account
 * never needs it. The value lives in Opus's own storage, never in the address Discord sends back.
 */
export const discordMayCreate = (held: { ok?: unknown } | null | undefined): boolean => !!held && held.ok === true;

/** What /api/discord/login accepts as "both ticked": exactly `ok=1`. */
export const discordConsentParam = (v: string | null): boolean => v === '1';
