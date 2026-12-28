/**
 * Which of the server's voice channels are Sessions, and whose they are: the pure half of the sync
 * (src/server/session-sync.ts), so it can be tested without Discord.
 */
import type { ChannelFact, VoicePerson } from './discord-gateway.ts';

export interface Scope { categories: string[]; skip: string[] }
export const NO_SCOPE: Scope = { categories: [], skip: [] };
const ID = /^\d{5,25}$/;
export const idList = (v: unknown, max = 50): string[] => (Array.isArray(v) ? [...new Set(v.map(String))].filter((x) => ID.test(x)).slice(0, max) : []);

/**
 * May a call in this channel become a Session on Opus? Only inside a category an admin chose, and never one hidden
 * from the server, the AFK channel, the Lobby, or a channel put on the skip list. A closed channel that belongs to
 * nobody in particular (a staff room, say) is not a Session either: a member's own room names its owner.
 */
export function eligible(id: string, ch: ChannelFact, s: Scope, never: (string | null | undefined)[] = []): boolean {
  return !!ch.parent && s.categories.includes(ch.parent) && !s.skip.includes(id) && !never.includes(id) && !ch.hidden && (!ch.locked || !!ch.owners?.length);
}

/** Someone has to have been there this long: the "join to create a room" channel is only ever passed through. */
export const SETTLE_MS = 6_000;
export const settled = (people: VoicePerson[], t: number) => people.some((p) => t - (p.at ?? 0) >= SETTLE_MS);

/** Everyone in the call, the likeliest host first: whoever the room was given to, then whoever was there first. */
export function hostOrder(people: VoicePerson[], ch: Pick<ChannelFact, 'owners'>, since: (id: string) => number | undefined = () => undefined): VoicePerson[] {
  const own = ch.owners ?? [], when = (p: VoicePerson) => since(p.id) ?? p.at ?? 0;
  return people.map((p, i) => ({ p, i })).sort((a, b) => Number(own.includes(b.p.id)) - Number(own.includes(a.p.id)) || when(a.p) - when(b.p) || a.i - b.i).map((x) => x.p);
}

/** How long a room may stand empty before its Session is over: long enough for a dropped connection to come back. */
export const emptyFor = (own: boolean) => (own ? 120_000 : 30_000);
/** A host who has been out of the call this long gives the room up to someone in it. */
export const HOST_AWAY_MS = 120_000;
/** Someone who has been out of the call this long no longer holds a place in it. */
export const AWAY_MS = 90_000;

/** The room's Discord name as a Session's name: at least three letters, never empty. */
export function titleOf(channel: string, host: string): string {
  const n = channel.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return n.length >= 3 ? n : `${host.trim() || 'Discord'}’s Session`.slice(0, 80);
}

/**
 * Who may come into a Session. One fact, kept where Discord keeps it: a room that stands open lets anyone on Opus or in
 * the server walk in (open), a closed one waits for the host (ask), a hidden one is for the invited alone (private).
 */
export type Access = 'open' | 'ask' | 'private';
export const ACCESS: Record<Access, { name: string; line: string }> = {
  open: { name: 'Open', line: 'Anyone can walk in.' },
  ask: { name: 'Ask to join', line: 'You let people in.' },
  private: { name: 'Private', line: 'Only people you invite.' },
};
export const isAccess = (v: unknown): v is Access => v === 'open' || v === 'ask' || v === 'private';
