/**
 * Discord Gateway, the pure part (Bogo 2026-12-15: "On demand, free"). The listener itself is
 * src/server/gateway-room.ts; this file holds what can be tested without a socket: which events change who is in
 * which voice channel, how long to wait before trying again, and which refusals must not be retried.
 */
import { voiceFlags } from './session-room.ts';

/** GUILDS (the opening snapshot of each server) and GUILD_VOICE_STATES (joins, leaves, moves, mute). Neither is a privileged intent. */
export const INTENTS = (1 << 0) | (1 << 7);
/**
 * With `presence`, the privileged Presence intent is added (src/lib/studio.ts): only while a member who switched
 * "Automatic status" on has Opus open, and only when the bot has been given that intent in Discord's developer portal.
 */
export const intentsFor = (presence: boolean): number => INTENTS | (presence ? 1 << 8 : 0);
/** Discord's close code for "you asked for an intent you have not been given". */
export const INTENT_REFUSED = 4014;
export const GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';
/** Close codes Discord sends for something a retry cannot fix (bad token, intents not allowed, ...). */
export const FATAL_CLOSE: Record<number, string> = {
  4004: 'Discord refused the bot token.', 4010: 'Discord refused the connection (shard).', 4011: 'Discord asks for sharding.',
  4012: 'Discord refused the API version.', 4013: 'Discord refused the intents.', 4014: 'An intent is not allowed for this bot.',
};

export interface VoicePerson { id: string; channel: string; muted: boolean; deaf: boolean; name: string; /** Their Discord picture's hash. */ avatar?: string | null; /** When they came into this channel, by the listener's clock; 0 = already there when it connected. */ at?: number }
export type VoiceMap = Map<string, VoicePerson>;

interface RawUser { id?: string; username?: string; global_name?: string | null; bot?: boolean; avatar?: string | null }
interface RawMember { nick?: string | null; user?: RawUser }
export interface RawVoice { user_id?: string; channel_id?: string | null; guild_id?: string; mute?: boolean; self_mute?: boolean; deaf?: boolean; self_deaf?: boolean; suppress?: boolean; member?: RawMember }

const clean = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40);
export const nameOf = (m?: RawMember | null) => clean(m?.nick) || clean(m?.user?.global_name) || clean(m?.user?.username);
const ID = /^\d{5,25}$/;
const HASH = /^(a_)?[0-9a-f]{32}$/;
const faceOf = (m?: RawMember | null) => (HASH.test(m?.user?.avatar ?? '') ? m!.user!.avatar! : null);
/** A Discord person's picture, from Discord's own image host. */
export const discordFace = (id: string, avatar?: string | null, size = 128) => (ID.test(id) && avatar && HASH.test(avatar) ? `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=${size}` : null);

/** The server's opening snapshot: everyone in a voice channel right now. Bots are left out. */
export function snapshot(d: { voice_states?: RawVoice[]; members?: RawMember[] }): VoiceMap {
  const who = new Map<string, RawMember>();
  for (const m of d.members ?? []) if (m?.user?.id) who.set(String(m.user.id), m);
  const out: VoiceMap = new Map();
  for (const v of d.voice_states ?? []) {
    const id = String(v?.user_id ?? ''), ch = String(v?.channel_id ?? '');
    if (!ID.test(id) || !ID.test(ch) || who.get(id)?.user?.bot) continue;
    out.set(id, { id, channel: ch, ...voiceFlags(v), name: nameOf(who.get(id)), avatar: faceOf(who.get(id)), at: 0 });
  }
  return out;
}

/** One voice event. Returns the channels whose list changed (the one left and the one joined), nothing when it changed nothing we show. */
export function applyVoice(map: VoiceMap, v: RawVoice, t = Date.now()): string[] {
  const id = String(v?.user_id ?? '');
  if (!ID.test(id)) return [];
  const was = map.get(id), ch = String(v.channel_id ?? '');
  if (!ID.test(ch) || v.member?.user?.bot) { if (!was) return []; map.delete(id); return [was.channel]; }
  const next: VoicePerson = { id, channel: ch, ...voiceFlags(v), name: nameOf(v.member) || was?.name || '', avatar: v.member?.user ? faceOf(v.member) : was?.avatar ?? null, at: was && was.channel === ch ? was.at ?? 0 : t };
  // Moving puts them last in line in the new channel; staying keeps their place.
  if (was && was.channel !== ch) map.delete(id);
  map.set(id, next);
  if (was && was.channel === ch && was.muted === next.muted && was.deaf === next.deaf && was.name === next.name && was.avatar === next.avatar) return [];
  return was && was.channel !== ch ? [was.channel, ch] : [ch];
}

/** What Opus follows about a voice channel itself: its name, its size (0 = no limit) and whether everyone is kept out. */
export interface ChannelFact { name: string; limit: number; locked: boolean; /** The category it stands in. */ parent?: string; /** Everyone is kept from even seeing it. */ hidden?: boolean; /** People given the running of it (Discord ids): how a community bot marks whose room it is. */ owners?: string[] }
export interface RawChannel { id?: string; type?: number; name?: string; user_limit?: number; parent_id?: string | null; permission_overwrites?: { id?: string; type?: number; allow?: string; deny?: string }[] }
const CONNECT = 1n << 20n, VIEW = 1n << 10n, RUNS = (1n << 4n) | (1n << 24n);
const bits = (v: unknown) => { try { return BigInt(String(v ?? '0')); } catch { return 0n; } };
/** One voice channel as Discord sends it. Null = not a voice channel. `guild` is the server's id, which is also the id of "everyone". */
export function channelFact(c: RawChannel, guild: string): ChannelFact | null {
  if (Number(c?.type) !== 2 || !ID.test(String(c.id ?? ''))) return null;
  const ows = c.permission_overwrites ?? [], deny = bits(ows.find((o) => String(o?.id) === guild)?.deny);
  const owners = ows.filter((o) => Number(o?.type) === 1 && (bits(o.allow) & RUNS) !== 0n && ID.test(String(o.id))).map((o) => String(o.id)).slice(0, 10);
  return { name: String(c.name ?? '').slice(0, 100), limit: Math.max(0, Math.round(Number(c.user_limit) || 0)), locked: (deny & CONNECT) !== 0n, parent: ID.test(String(c.parent_id ?? '')) ? String(c.parent_id) : '', hidden: (deny & VIEW) !== 0n, owners };
}
export const sameFact = (a?: ChannelFact | null, b?: ChannelFact | null) => !!a && !!b && a.name === b.name && a.limit === b.limit && a.locked === b.locked && a.parent === b.parent && a.hidden === b.hidden && String(a.owners ?? '') === String(b.owners ?? '');

/** Everything the listener knows of the server's voice channels at one moment: what the Sessions here are kept in step with (session-sync.ts). */
export interface Picture { guild: string; at: number; afk: string; chans: Map<string, ChannelFact>; people: VoicePerson[] }

export const inChannel = (map: VoiceMap, channel: string): VoicePerson[] => [...map.values()].filter((p) => p.channel === channel);

/** Wait before reconnecting: 2 s, 4 s, 8 s ... capped at five minutes (Discord allows 1,000 identifies a day). */
export const backoff = (fails: number) => Math.min(300_000, 2_000 * 2 ** Math.max(0, Math.min(fails, 10) - 1));

/** Tests run against a stand-in on this machine (DISCORD_API_MOCK, loopback only); anything else is Discord. */
export function gatewayUrl(mock?: string): string {
  const m = /^http:\/\/((?:127\.0\.0\.1|localhost):\d{2,5})$/.exec(mock ?? '');
  return m ? 'ws://' + m[1] + '/gateway' : GATEWAY_URL;
}
