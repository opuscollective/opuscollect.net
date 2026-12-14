/**
 * Discord scheduled events, read into Opus's shape. Pure (no network, no database) so it can be tested.
 * Discord's fields: https://discord.com/developers/docs/resources/guild-scheduled-event
 * status: 1 scheduled, 2 active (live), 3 completed, 4 canceled. entity_type: 1 stage, 2 voice, 3 external.
 */
export interface DiscordEvent {
  id: string; guild_id: string; name: string; description?: string | null; image?: string | null;
  scheduled_start_time: string; scheduled_end_time?: string | null; status: number; entity_type?: number; user_count?: number;
}
export interface ExternalSessionInput {
  sourceId: string; title: string; note: string; imageUrl: string | null; joinUrl: string;
  startAt: number; endAt: number | null; status: 'scheduled' | 'live' | 'ended' | 'canceled'; people: number;
}

const STATUS = { 1: 'scheduled', 2: 'live', 3: 'ended', 4: 'canceled' } as const;
const SNOWFLAKE = /^\d{5,25}$/;

/** One Discord event as an Opus session, or null when it can't be trusted (bad ids, no name, no start). */
export function fromDiscordEvent(e: DiscordEvent): ExternalSessionInput | null {
  if (!e || !SNOWFLAKE.test(String(e.id)) || !SNOWFLAKE.test(String(e.guild_id))) return null;
  const status = STATUS[e.status as keyof typeof STATUS];
  const startAt = Date.parse(e.scheduled_start_time);
  const title = String(e.name ?? '').trim().slice(0, 80);
  if (!status || !Number.isFinite(startAt) || !title) return null;
  const end = e.scheduled_end_time ? Date.parse(e.scheduled_end_time) : NaN;
  const image = e.image && /^[a-z0-9_]+$/i.test(e.image) ? `https://cdn.discordapp.com/guild-events/${e.id}/${e.image}.png?size=1024` : null;
  return {
    sourceId: String(e.id), title, note: String(e.description ?? '').trim().slice(0, 600), imageUrl: image,
    // Built from the ids, never taken from the event's text, so it can only ever lead to Discord.
    joinUrl: `https://discord.com/events/${e.guild_id}/${e.id}`,
    startAt, endAt: Number.isFinite(end) && end > startAt ? end : null, status, people: Math.max(0, Math.round(Number(e.user_count) || 0)),
  };
}

/**
 * Voice channels with people in them, read from a server's public widget (Server Settings, Widget, on):
 * https://discord.com/api/guilds/<id>/widget.json. No bot, no login. Only channels everyone can see are listed.
 * A channel counts as a live session with `min` or more people in it; AFK rooms never count.
 * Names of the people are never kept, only how many.
 */
export interface DiscordWidget { id?: string; name?: string; instant_invite?: string | null; channels?: { id: string; name: string }[]; members?: { channel_id?: string | null }[] }
export interface VoiceRoom { channelId: string; title: string; people: number; joinUrl: string }
export function voiceRooms(w: DiscordWidget, guildId: string, min = 2): VoiceRoom[] {
  if (!w || !SNOWFLAKE.test(guildId) || !Array.isArray(w.channels) || !Array.isArray(w.members)) return [];
  const count = new Map<string, number>();
  for (const m of w.members) if (m && typeof m.channel_id === 'string') count.set(m.channel_id, (count.get(m.channel_id) ?? 0) + 1);
  // The server's own invite when it set one for the widget (it lets a newcomer in); else straight to the channel.
  const invite = typeof w.instant_invite === 'string' && /^https:\/\/(discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]{2,40}$/.test(w.instant_invite) ? w.instant_invite : null;
  return w.channels
    .filter((c) => c && SNOWFLAKE.test(String(c.id)) && (count.get(c.id) ?? 0) >= min && !/\bafk\b/i.test(String(c.name)))
    .map((c) => ({ channelId: String(c.id), title: String(c.name ?? '').trim().slice(0, 80) || 'Voice channel', people: count.get(c.id)!, joinUrl: invite ?? `https://discord.com/channels/${guildId}/${c.id}` }))
    .sort((a, b) => b.people - a.people).slice(0, 50);
}

/** A count for a pin: exact while small, rounded once large ("1.2K", "100K"). */
export function liveCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10_000) return (Math.floor(n / 100) / 10).toString().replace(/\.0$/, '') + 'K';
  if (n < 1_000_000) return Math.floor(n / 1000) + 'K';
  return (Math.floor(n / 100_000) / 10).toString().replace(/\.0$/, '') + 'M';
}
