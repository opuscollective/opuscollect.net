/**
 * Pure rules for a Session as a room (Bogo 2026-12-15): what the Opus bot must be allowed to do in the Opus Discord,
 * what a refusal from Discord means in plain words, who may see that a member is in a Session, and the words for it.
 * No network and no database here, so `node --test` covers it (tests/session-room.test.ts).
 */

/** Discord permission bits the Opus bot uses, and what stops working without each. */
export const BOT_NEEDS = [
  { bit: 1n << 10n, name: 'View Channels', why: 'see the session rooms' },
  { bit: 1n << 20n, name: 'Connect', why: 'manage a voice room (Discord hides a voice channel from a bot that can’t connect to it)' },
  { bit: 1n << 4n, name: 'Manage Channels', why: 'make and remove session rooms' },
  { bit: 1n << 0n, name: 'Create Invite', why: 'make the link into a room' },
  { bit: 1n << 28n, name: 'Manage Roles', why: 'lock and unlock a room (Discord’s name for changing who can connect)' },
  { bit: 1n << 24n, name: 'Move Members', why: 'move people from the Lobby into a room and remove someone from a call' },
] as const;
const ADMIN = 1n << 3n;

/** The bot's server-wide permissions: everyone's role plus each of its own roles. Administrator means all of them. */
export function botPermissions(roles: { id: string; permissions: string }[], memberRoles: string[], guildId: string): bigint {
  let p = 0n;
  for (const r of roles) if (r.id === guildId || memberRoles.includes(r.id)) { try { p |= BigInt(r.permissions); } catch { /* not a number: ignored */ } }
  return p & ADMIN ? ~0n : p;
}
/** The names of what the bot still lacks, in the order above. */
export const botMissing = (perms: bigint): string[] => BOT_NEEDS.filter((n) => (perms & n.bit) === 0n).map((n) => n.name);

/** "Manage Roles", "Manage Roles and Move Members", "A, B and C". */
export const andList = (a: string[]) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

/**
 * What a refusal from Discord means, for the member who pressed the button. `status` 0 = no answer at all.
 * `code` is Discord's own error code when the body had one.
 */
export function discordProblem(status: number, code?: number): string {
  if (!status) return 'Discord didn’t answer. Try again in a moment.';
  if (status === 429) return 'Discord is busy. Try again in a few seconds.';
  if (code === 10003 || status === 404) return 'This room is no longer in Discord.';
  if (code === 60003) return 'The Opus Discord requires two-step sign-in for this. The server’s owner needs to turn it on for the bot’s account.';
  if (code === 50013 || code === 50001 || status === 403) return 'The Opus bot isn’t allowed to do that in Discord yet.';
  if (status === 401) return 'The Opus bot’s key was refused by Discord.';
  if (status >= 500) return 'Discord is having trouble. Try again in a moment.';
  return 'Discord refused that. Try again.';
}

/** Who may see that a member is in a Session (Settings, "Show when I’m in a Session"). */
export type Audience = 'all' | 'connections' | 'none';
export const AUDIENCES: { key: Audience; label: string }[] = [
  { key: 'all', label: 'Everyone on Opus' },
  { key: 'connections', label: 'Connections only' },
  { key: 'none', label: 'Nobody' },
];
export const isAudience = (v: unknown): v is Audience => v === 'all' || v === 'connections' || v === 'none';
/** The member always sees their own; "Nobody" hides it from everyone else; "Connections only" needs an accepted connection. */
export const maySeeActivity = (aud: Audience, self: boolean, connected: boolean) => self || aud === 'all' || (aud === 'connections' && connected);

/**
 * A member's Session, as cards carry it (GET /api/status). s = session id and t = title, both empty for a private
 * Session the viewer isn't part of; n = people in it (0 when private); r = remote; h = they host it; k = the room is
 * locked; p = private (invite only).
 */
export interface SessionMark { s: string; t: string; n: number; r: 0 | 1; h: 0 | 1; k: 0 | 1; p: 0 | 1 }
/** A private Session, for someone outside it: that it is happening, and nothing else. */
export const maskMark = (m: SessionMark): SessionMark => ({ s: '', t: '', n: 0, r: m.r, h: 0, k: 0, p: 1 });

/** "In Session · Late Night Recording", "Hosting · Late Night Recording", "In a private Session". */
export function presenceLabel(m: Pick<SessionMark, 't' | 'h' | 'p'>): string {
  if (m.p && !m.t) return 'In a private Session';
  return (m.h ? 'Hosting' : 'In Session') + (m.t ? ' · ' + m.t : '');
}
/** The short state of a room for a card: "Private", "Locked", or "Open". */
export const roomState = (m: Pick<SessionMark, 'k' | 'p'>): 'Private' | 'Locked' | 'Open' => (m.p ? 'Private' : m.k ? 'Locked' : 'Open');

/** "12m", "1h 05m": how long a Session has been running. */
export function liveFor(startedAt: number, now: number): string {
  const m = Math.max(0, Math.floor((now - startedAt) / 60_000));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** One person's voice state from Discord, reduced to what Opus shows. Server mute or deafen counts the same as their own. */
export function voiceFlags(v: { mute?: boolean; self_mute?: boolean; deaf?: boolean; self_deaf?: boolean; suppress?: boolean }): { muted: boolean; deaf: boolean } {
  const deaf = !!(v.deaf || v.self_deaf);
  return { muted: deaf || !!(v.mute || v.self_mute || v.suppress), deaf };
}
