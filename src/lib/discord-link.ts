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
