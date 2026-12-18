/**
 * Pure rules for a member's own Discord and the voice channel made for a remote session (Bogo 2026-12-03).
 * No network here, so `node --test` covers it; the calls to Discord live in src/server/discord-link.ts.
 */
/** Where to send someone after connecting: only a path on Opus itself. */
export function safeNext(next: unknown, fallback = '/account/discord'): string {
  const s = typeof next === 'string' ? next : '';
  return /^\/(?![/\\])[\w\-./?=&%]*$/.test(s) && s.length <= 200 ? s : fallback;
}

/** A session's name as a Discord voice channel name: plain, 1 to 90 characters, never empty. */
export function roomName(title: string): string {
  const s = title.normalize('NFKC').replace(/[\u0000-\u001f\u007f@#:`*_~|<>\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90).trim();
  return s || 'Opus session';
}

const HOUR = 3_600_000;
/** When a session's voice channel can be removed: an hour after it ends, or seven hours after it starts when no end was given. */
export const roomUntil = (startAt: number, endAt: number | null) => (endAt && endAt > startAt ? endAt : startAt + 6 * HOUR) + HOUR;

/** Discord's own invite address for a code it gave us. Null for anything that isn't a plain code. */
export const inviteUrl = (code: unknown) => (typeof code === 'string' && /^[A-Za-z0-9-]{2,32}$/.test(code) ? `https://discord.gg/${code}` : null);

/** The email Discord vouches for: only one Discord says is verified, trimmed and lower-cased. '' = none (no account is made from it). */
export function confirmedEmail(who: { email?: unknown; verified?: unknown }): string {
  if (who.verified !== true || typeof who.email !== 'string') return '';
  const e = who.email.trim().toLowerCase();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : '';
}

/**
 * Continue with Discord: who signs in, decided from facts the server looked up (pure, so it is tested).
 * 1. The Opus account this Discord is already connected to (when that account still exists).
 * 2. Else the account with the email Discord confirmed, unless that account is connected to a different Discord;
 *    an account whose email Opus never confirmed is taken over (its password and sessions are dropped).
 * 3. Else a new account, only with a confirmed email and the 18+ / terms yes given on Opus before leaving.
 */
export type LoginPlan =
  | { kind: 'linked' }
  | { kind: 'existing'; takeover: boolean }
  | { kind: 'create' }
  | { kind: 'refuse'; reason: 'no-email' | 'other-discord' | 'consent' };
export function discordLoginPlan(f: { linkedAccount: boolean; email: string; account: { verified: boolean; discordId: string | null } | null; discordId: string; consent: boolean }): LoginPlan {
  if (f.linkedAccount) return { kind: 'linked' };
  if (!f.email) return { kind: 'refuse', reason: 'no-email' };
  if (f.account) {
    if (f.account.discordId && f.account.discordId !== f.discordId) return { kind: 'refuse', reason: 'other-discord' };
    return { kind: 'existing', takeover: !f.account.verified };
  }
  return f.consent ? { kind: 'create' } : { kind: 'refuse', reason: 'consent' };
}

/** Connecting a Discord to the signed-in member: refused only when it belongs to another account that still exists. */
export const linkTaken = (owner: string | null, ownerExists: boolean, userId: string) => !!owner && owner !== userId && ownerExists;

/** The voice sweep's list (`dc:all`, [Opus user, Discord id] pairs) without one member. */
export const withoutMember = (all: [string, string][], userId: string): [string, string][] => all.filter((r) => r[0] !== userId);

/** A Discord bot token starts with its application's id in base64. Null when the token is missing or not shaped like one. */
export function appIdFromToken(token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const head = token.trim().split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
  if (!head || !/^[A-Za-z0-9+/]+=*$/.test(head)) return null;
  try { const id = atob(head + '='.repeat((4 - (head.length % 4)) % 4)); return /^\d{5,25}$/.test(id) ? id : null; } catch { return null; }
}
