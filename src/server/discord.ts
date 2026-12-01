/**
 * The Discord feed (Bogo 2026-12-01): events on the Opus Discord server show in World as live sessions with no work
 * from the host. A Discord Event that is started there is "Live now" here within a minute; when it ends there it
 * leaves here. Discord is one source feeding `external_sessions`, not the foundation: when voice lives inside Opus,
 * the same pins open the session on the site.
 *
 * How it stays near free: nothing runs on a timer. When someone looks at World, `/api/live` asks Discord for the
 * server's events at most once a minute (one small request with the bot's token), and stores what it hears.
 * Off until both `DISCORD_BOT_TOKEN` (secret) and `DISCORD_GUILD_ID` are set, and migration 0022 is applied.
 * `DISCORD_PLACE_ID` (optional, a metro id from src/data/places.ts) pins the server's sessions on one city;
 * without it they are worldwide ("Global").
 */
import { PLACE_BY_ID } from '@/data/places';
import { fromDiscordEvent, type DiscordEvent } from '@/lib/discord-events';
import { now, randomId } from './util';

const API = 'https://discord.com/api/v10';
const EVERY_MS = 60_000;
const KEY = 'live:discord:at';

let ready: Promise<boolean> | null = null;
/** Migration 0022. */
export function externalReady(db: D1Database): Promise<boolean> {
  ready ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'external_sessions'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}

export const discordOn = (env: Env) => !!env.DISCORD_BOT_TOKEN && /^\d{5,25}$/.test(env.DISCORD_GUILD_ID ?? '');

let last = 0;
/** Brings the server's events up to date when the last look is over a minute old. Never throws; a failed look changes nothing. */
export async function syncDiscord(env: Env, t = now()): Promise<'off' | 'fresh' | 'synced' | 'failed'> {
  if (!discordOn(env) || !(await externalReady(env.DB))) return 'off';
  if (t - last < EVERY_MS) return 'fresh';
  try {
    if (await env.WAITLIST.get(KEY)) { last = t; return 'fresh'; }
    last = t;
    await env.WAITLIST.put(KEY, String(t), { expirationTtl: 60 });
    const headers = { authorization: `Bot ${env.DISCORD_BOT_TOKEN}` };
    const guild = env.DISCORD_GUILD_ID!;
    const r = await fetch(`${API}/guilds/${guild}/scheduled-events?with_user_count=true`, { headers, signal: AbortSignal.timeout(4000) });
    if (!r.ok) { console.error('discord events', r.status); return 'failed'; }
    const events = ((await r.json()) as DiscordEvent[]).map((e) => fromDiscordEvent({ ...e, guild_id: guild })).filter((e) => !!e);
    const host = await serverName(env, guild, headers);
    const place = PLACE_BY_ID.get(env.DISCORD_PLACE_ID ?? '') ?? null;
    const db = env.DB;
    const up = db.prepare(`INSERT INTO external_sessions (id, source, source_id, title, note, image_url, host_name, join_url, place_id, metro_id, start_at, end_at, status, people, created_at, updated_at)
      VALUES (?1, 'discord', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14)
      ON CONFLICT (source, source_id) DO UPDATE SET title = excluded.title, note = excluded.note, image_url = excluded.image_url, host_name = excluded.host_name, join_url = excluded.join_url,
        place_id = excluded.place_id, metro_id = excluded.metro_id, start_at = excluded.start_at, end_at = excluded.end_at, status = excluded.status, people = excluded.people, updated_at = excluded.updated_at`);
    const stmts = events.map((e) => up.bind(randomId(9), e.sourceId, e.title, e.note, e.imageUrl, host, e.joinUrl, place?.id ?? null, place?.metroId ?? null, e.startAt, e.endAt, e.status, e.people, t));
    // Discord stops listing an event once it is over: whatever we still hold as open and didn't just hear about has ended.
    stmts.push(db.prepare("UPDATE external_sessions SET status = 'ended', updated_at = ?1 WHERE source = 'discord' AND status IN ('scheduled', 'live') AND updated_at < ?1").bind(t));
    await db.batch(stmts);
    return 'synced';
  } catch (e) { console.error('discord sync', e); return 'failed'; }
}

async function serverName(env: Env, guild: string, headers: Record<string, string>): Promise<string> {
  const key = `live:discord:name:${guild}`;
  const saved = await env.WAITLIST.get(key);
  if (saved) return saved;
  try {
    const r = await fetch(`${API}/guilds/${guild}`, { headers, signal: AbortSignal.timeout(4000) });
    const name = r.ok ? String(((await r.json()) as { name?: string }).name ?? '').trim().slice(0, 80) : '';
    if (name) await env.WAITLIST.put(key, name, { expirationTtl: 86_400 });
    return name || 'Discord';
  } catch { return 'Discord'; }
}
