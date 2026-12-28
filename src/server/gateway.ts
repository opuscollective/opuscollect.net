/**
 * The Worker's side of the Discord listener (src/server/gateway-room.ts). Every call is short and may fail quietly:
 * whoever asked then falls back to asking Discord directly, as before the listener existed.
 */
import type { ChannelFact, VoicePerson } from '@/lib/discord-gateway';

/** A look at a live Session keeps the listener awake this much longer (the timer renews it every five minutes). */
export const WANT_MS = 7 * 60_000;
/** `DISCORD_GATEWAY=0` switches the listener off without a deploy of code. */
export const gatewayOn = (env: Env) => !!env.CHAT && !!env.DISCORD_BOT_TOKEN && env.DISCORD_GATEWAY !== '0';
const stub = (env: Env) => env.CHAT.get(env.CHAT.idFromName('discord-gateway'));
const head = { 'x-opus-gateway': '1' };
const wish = (guild: string, ms: number) => 'g=' + encodeURIComponent(guild) + '&want=' + (Date.now() + ms);

/** A Session room is live: have the listener connected for the next few minutes. */
export async function wantGateway(env: Env, guild: string, ms = WANT_MS): Promise<void> {
  if (!gatewayOn(env)) return;
  await stub(env).fetch('https://gw/gw/want?' + wish(guild, ms), { headers: head, signal: AbortSignal.timeout(1500) as never }).catch(() => undefined);
}

/**
 * Who Discord says is in this voice channel, from the listener, and the channel itself: `ch` = its name, size and lock as Discord has them now (null = not known), `gone`
 * = the listener was told it was removed. Null = no picture yet.
 */
export async function gatewayLook(env: Env, guild: string, channel: string): Promise<{ people: VoicePerson[]; ch: ChannelFact | null; gone: boolean } | null> {
  if (!gatewayOn(env)) return null;
  try {
    const r = await stub(env).fetch('https://gw/gw/room?c=' + encodeURIComponent(channel) + '&' + wish(guild, WANT_MS), { headers: head, signal: AbortSignal.timeout(1500) as never });
    const j = (await r.json()) as { ready?: boolean; people?: VoicePerson[]; ch?: ChannelFact | null; gone?: boolean };
    return j.ready && Array.isArray(j.people) ? { people: j.people, ch: j.ch ?? null, gone: j.gone === true } : null;
  } catch { return null; }
}
/** Discord confirmed a change Opus made to a channel: the listener's picture follows at once, before Discord's own event arrives. */
export async function tellGateway(env: Env, guild: string, channel: string, f: Partial<ChannelFact>): Promise<void> {
  if (!gatewayOn(env)) return;
  const q = 'c=' + encodeURIComponent(channel) + (f.name !== undefined ? '&name=' + encodeURIComponent(f.name) : '') + (f.limit !== undefined ? '&limit=' + f.limit : '') + (f.locked !== undefined ? '&locked=' + (f.locked ? 1 : 0) : '');
  await stub(env).fetch('https://gw/gw/channel?' + q, { headers: head, signal: AbortSignal.timeout(1500) as never }).catch(() => undefined);
}
/** Something about this room changed on Opus (someone joined, a new host): its open pages ask again. */
export async function nudgeRoom(env: Env, channel: string): Promise<void> {
  if (!gatewayOn(env)) return;
  await stub(env).fetch('https://gw/gw/nudge?c=' + encodeURIComponent(channel), { headers: head, signal: AbortSignal.timeout(1500) as never }).catch(() => undefined);
}

/** A Session began, ended or changed on Opus: open Sessions pages look again. */
export async function tellHome(env: Env): Promise<void> {
  if (!gatewayOn(env)) return;
  await stub(env).fetch('https://gw/gw/news', { headers: head, signal: AbortSignal.timeout(1500) as never }).catch(() => undefined);
}

export interface GatewayStatus { state: 'connected' | 'connecting' | 'asleep' | 'failed' | 'off'; reason: string; since: number; inVoice: number; /** Automatic status: reading presence now, refused by Discord, or not in use. */ presence?: 'on' | 'refused' | 'idle'; watching?: number }
export async function gatewayStatus(env: Env): Promise<GatewayStatus> {
  const off: GatewayStatus = { state: 'off', reason: '', since: 0, inVoice: 0 };
  if (!gatewayOn(env)) return off;
  try { return (await (await stub(env).fetch('https://gw/gw/status', { headers: head, signal: AbortSignal.timeout(1500) as never })).json()) as GatewayStatus; } catch { return off; }
}

/**
 * Automatic status (src/server/studio.ts): what Discord shows for ONE member, asked by that member's own open page.
 * `wait` = the listener has no answer yet (waking, connecting, asking Discord); `refused` = Discord has not given the
 * bot the Presence intent. The answer is only ever "a music app, by Opus's label, or none" and "at the computer or not".
 */
export type GatewayPresence = { state: 'wait' | 'refused' } | { state: 'known'; app: string | null; live: boolean };
export async function gatewayPresence(env: Env, guild: string, discordId: string): Promise<GatewayPresence> {
  if (!gatewayOn(env)) return { state: 'wait' };
  try {
    const r = await stub(env).fetch('https://gw/gw/presence?u=' + encodeURIComponent(discordId) + '&' + wish(guild, WANT_MS), { headers: head, signal: AbortSignal.timeout(1500) as never });
    const j = (await r.json()) as { refused?: boolean; ready?: boolean; fact?: { app?: unknown; live?: unknown } | null };
    if (j.refused) return { state: 'refused' };
    if (!j.ready || !j.fact) return { state: 'wait' };
    return { state: 'known', app: typeof j.fact.app === 'string' ? j.fact.app : null, live: j.fact.live === true };
  } catch { return { state: 'wait' }; }
}

/** Hand an open Session page's socket to the listener, for one channel. The caller has already checked who is asking. */
export const gatewaySocket = (env: Env, channel: string) =>
  stub(env).fetch('https://gw/gw/socket?c=' + encodeURIComponent(channel), { headers: { ...head, upgrade: 'websocket' } });
