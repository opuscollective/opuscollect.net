/**
 * Age and terms (Bogo 2026-12-13: 18+ enforced on the server for every way an account is made, Discord included).
 * Opus has no way to check a birth date and does not collect one, so this is the member's own confirmation:
 * the server refuses to create an account without it, by any route, and keeps a record of it (who, when, which
 * terms, by which route). Two separate yeses: the terms, and "I'm 18 or older". Only the literal `true` counts.
 */
import { LEGAL } from '@/data/site';
import { consentProblem } from '@/lib/consent';
import { hasTable } from './schema';
import { HttpError, audit, now } from './util';

export type ConsentVia = 'email' | 'discord' | 'spotify';
export const MIN_AGE = LEGAL.minAge;
export const AGE_MESSAGE = `Opus is for people ${LEGAL.minAge} and older. Confirm you’re ${LEGAL.minAge} or older to continue.`;
export const DISCORD_CONSENT_MESSAGE = `To join with Discord, first confirm you’re ${LEGAL.minAge} or older and accept the terms, then continue with Discord.`;
export const TERMS_MESSAGE = 'Please accept the terms and privacy policy to continue.';

/** Throws unless both were given as the boolean true. Strings, numbers and missing values are refused. */
export function requireConsent(given: { agree?: unknown; adult?: unknown }): void {
  const missing = consentProblem(given);
  if (missing) throw new HttpError(400, missing === 'agree' ? TERMS_MESSAGE : AGE_MESSAGE, missing);
}

/** The record, written in the same step as the account. Safe before migration 0030 (the audit line is always kept). */
export async function recordConsent(env: Env, userId: string, via: ConsentVia): Promise<void> {
  const db = env.DB, t = now();
  await audit(db, userId, 'account.consent', { via, adult: true, minAge: LEGAL.minAge, terms: LEGAL.updated });
  if (!(await hasTable(db, 'account_consents'))) return;
  await db.prepare('INSERT OR REPLACE INTO account_consents (user_id, adult, min_age, terms_version, via, at) VALUES (?, 1, ?, ?, ?, ?)')
    .bind(userId, LEGAL.minAge, String(LEGAL.updated), via, t).run();
}
