/**
 * The three refinements of Option D being compared (Bogo 2026-12-28): the words that differ between them. Everything else
 * is styles/lab/auth-directions.css and SCENES in auth-earth.ts. Worn only where the lab pages open (previews and local
 * builds), chosen with ?d=1|2|3 and kept for the visit in a cookie that says nothing else. Production always gets D2's.
 */
import type { Direction } from './auth-earth.ts';

export interface AuthWords { title: string;
  /** The one line said with the email; on the password it says so instead. D1 says nothing: the field already does. */ lead: string }
export const AUTH_WORDS: Record<Direction, AuthWords> = {
  d1: { title: 'Sign in', lead: '' },
  d2: { title: 'Welcome to Opus', lead: 'Sign in with your email.' },
  d3: { title: 'Enter Opus', lead: 'Continue with your email.' },
};
export const DIR_COOKIE = 'opus_auth_d';

export function directionFor(o: { open: boolean; asked?: string | null; kept?: string }): Direction {
  if (!o.open) return 'd2';
  for (const v of [o.asked, o.kept]) { const m = /^d?([123])$/.exec(v ?? ''); if (m) return `d${m[1]}` as Direction; }
  return 'd2';
}
