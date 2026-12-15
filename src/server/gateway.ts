/**
 * The Worker's side of the Discord listener (src/server/gateway-room.ts). Every call is short and may fail quietly:
 * whoever asked then falls back to asking Discord directly, as before the listener existed.
 */
import type { VoicePerson } from '@/lib/discord-gateway';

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

/** Who Discord says is in this voice channel, from the listener. Null = it has no picture yet (asleep, connecting, refused). */
export async function gatewayRoom(env: Env, guild: string, channel: string): Promise<VoicePerson[] | null> {
  if (!gatewayOn(env)) return null;
  try {
    const r = await stub(env).fetch('https://gw/gw/room?c=' + encodeURIComponent(channel) + '&' + wish(guild, WANT_MS), { headers: head, signal: AbortSignal.timeout(1500) as never });
    const j = (await r.json()) as { ready?: boolean; people?: VoicePerson[] };
    return j.ready && Array.isArray(j.people) ? j.people : null;
  } catch { return null; }
}

export interface GatewayStatus { state: 'connected' | 'connecting' | 'asleep' | 'failed' | 'off'; reason: string; since: number; inVoice: number }
export async function gatewayStatus(env: Env): Promise<GatewayStatus> {
  const off: GatewayStatus = { state: 'off', reason: '', since: 0, inVoice: 0 };
  if (!gatewayOn(env)) return off;
  try { return (await (await stub(env).fetch('https://gw/gw/status', { headers: head, signal: AbortSignal.timeout(1500) as never })).json()) as GatewayStatus; } catch { return off; }
}

/** Hand an open Session page's socket to the listener, for one channel. The caller has already checked who is asking. */
export const gatewaySocket = (env: Env, channel: string) =>
  stub(env).fetch('https://gw/gw/socket?c=' + encodeURIComponent(channel), { headers: { ...head, upgrade: 'websocket' } });
