/**
 * The Discord feed (Bogo 2026-12-01, widened 2026-12-02): events on a Discord server show in World as live sessions
 * with no work from the host, and ANY server owner can connect their server, not only Opus's own.
 * Discord is one source feeding `external_sessions`, not the foundation: when voice lives inside Opus, the same
 * pins open the session on the site.
 *
 * Connecting (no "Log in with Discord"; nothing about the member's Discord account is read or stored):
 *   1. A published member taps Connect on /account/discord. We send them to Discord's own "add this bot to a server"
 *      screen with a one-time `state` tied to their Opus account.
 *   2. Discord only lets someone who manages a server add a bot to it, then sends them back with a code.
 *   3. We exchange the code with Discord, and DISCORD tells us which server the bot was added to. That answer, never
 *      anything in the address bar, is what links the server to the member (`discord_servers`).
 * The bot asks for no permissions; it only needs to be in the server to read its Events.
 *
 * Keeping in step, near free: nothing runs on a timer. When someone looks at World, `/api/live` refreshes the few
 * connected servers that have gone longest without a look (at most once a minute each, SYNC_BATCH per pass).
 * That holds for dozens of servers; with hundreds, add a Cloudflare scheduled trigger that calls `syncDiscord`
 * (free, but it needs a production deploy, so it is Bogo's call).
 * A started Discord Event is "Live now" here; when it ends there it leaves here. A server Discord refuses five
 * looks in a row (the bot was removed) is disconnected.
 *
 * Off until DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET (secret) and DISCORD_BOT_TOKEN (secret) are set and
 * migration 0022 is applied.
 */
import { DISCORD_SERVERS_ENABLED } from '@/lib/features';
import { appIdFromToken } from '@/lib/discord-link';
import { PLACE_BY_ID } from '@/data/places';
import { OPUS_DISCORD_GUILD_ID } from '@/data/site';
import { fromDiscordEvent, voiceRooms, type DiscordEvent, type DiscordWidget } from '@/lib/discord-events';
import { HttpError, audit, now, randomId, str } from './util';
import { limit } from './ratelimit';
import { roomChannels } from './discord-link';
import type { SessionUser } from './session';

const API = 'https://discord.com/api/v10';
const EVERY_MS = 60_000;
const SYNC_BATCH = 5;
const MAX_FAILS = 5;
export const MAX_SERVERS = 3;
const SNOWFLAKE = /^\d{5,25}$/;

let ready: Promise<boolean> | null = null;
/** Migration 0022. */
export function externalReady(db: D1Database): Promise<boolean> {
  ready ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'discord_servers'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}

const ICON = /^(a_)?[a-f0-9]{8,64}$/;
const iconUrl = (guild: string, hash: unknown) => (typeof hash === 'string' && ICON.test(hash) ? `https://cdn.discordapp.com/icons/${guild}/${hash}.png?size=256` : null);
const iconKey = (guild: string) => `discord:icon:${guild}`;
/**
 * A server's own picture, for its sessions and its row on the connect page. Kept in KV for a day ('' = it has none),
 * so no column is needed. Asked from Discord with the bot's token, which only answers for servers the bot is in.
 */
async function serverIcon(env: Env, guild: string): Promise<string | null> {
  const saved = await env.WAITLIST.get(iconKey(guild));
  if (saved !== null) return saved || null;
  let url: string | null = null;
  try {
    const r = env.DISCORD_BOT_TOKEN ? await discordFetch(`${API}/guilds/${guild}`, { headers: { authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, signal: AbortSignal.timeout(4000) }) : null;
    if (r?.ok) url = iconUrl(guild, ((await r.json()) as { icon?: string | null }).icon);
  } catch { /* shown without a picture */ }
  await env.WAITLIST.put(iconKey(guild), url ?? '', { expirationTtl: 86_400 });
  return url;
}

/**
 * Every call Opus makes to Discord goes through here. When Discord does not answer at all (a timeout or a network
 * failure, not an error status), it is skipped for a minute in this Worker, so one unreachable Discord costs a page
 * at most one timeout instead of one per person, room or server (seen locally: ~70s for a session page). Callers
 * already treat a throw as "Discord didn't answer". `always` = a member is waiting on this one call (signing in).
 */
let discordDownUntil = 0;
const DOWN_MS = 60_000;
export function discordDown(t = Date.now()) { return t < discordDownUntil; }
/**
 * Local testing only: with DISCORD_API_MOCK set to an address on this machine (http://127.0.0.1:<port>), every call
 * goes to a stand-in for Discord (scripts/qa-sessions/mock-discord.mjs). Anything but a loopback address is ignored,
 * so a deployed Worker can never be pointed away from Discord.
 */
let mockBase = '';
export function useDiscordMock(env: { DISCORD_API_MOCK?: string }) {
  const v = env.DISCORD_API_MOCK ?? '';
  mockBase = /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(v) ? v : '';
}
export async function discordFetch(url: string, init?: RequestInit, always = false): Promise<Response> {
  if (!always && discordDown()) throw new Error('discord unreachable (skipped)');
  if (mockBase) url = url.replace(/^https:\/\/discord\.com\/api(\/v10)?/, mockBase);
  try { return await fetch(url, init); }
  catch (e) { console.error('discord unreachable', new URL(url).pathname.replace(/\d{5,}/g, 'id'), String(e)); discordDownUntil = Date.now() + DOWN_MS; throw e; }
}

export const discordOn = (env: Env) => !!env.DISCORD_BOT_TOKEN && !!env.DISCORD_CLIENT_SECRET && SNOWFLAKE.test(env.DISCORD_CLIENT_ID ?? '');
const KEYS = ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN'] as const;
/**
 * The three Discord keys as saved in Cloudflare, forgiving what a paste on a phone adds: spaces, a line break or
 * quotes around the value (the id must be digits only, so one stray space switched every Discord button off).
 * Called once per request and per timer run in src/worker.ts.
 */
export function tidyDiscordEnv(env: Env) {
  for (const k of KEYS) {
    const v = env[k];
    if (typeof v !== 'string') continue;
    const t = v.replace(/^[\s"'`]+|[\s"'`]+$/g, '').replace(/^Bot\s+/i, '');
    if (t !== v) { try { (env as unknown as Record<string, string>)[k] = t; } catch { /* a sealed env keeps what was saved */ } }
  }
  // No usable DISCORD_CLIENT_ID (seen on production 2026-12-18: the text variable was gone, the two secrets were there):
  // the application's id is the first part of its own bot token, so it is read from there. It is not a secret.
  if (!SNOWFLAKE.test(env.DISCORD_CLIENT_ID ?? '')) {
    const id = appIdFromToken(env.DISCORD_BOT_TOKEN);
    if (id) { try { (env as unknown as Record<string, string>).DISCORD_CLIENT_ID = id; } catch { /* stays off */ } }
  }
}
/** For admins: which of the Discord keys this Worker does not have (names only, never a value). Empty = all three are here. */
export function discordMissing(env: Env): string[] {
  return KEYS.filter((k) => k === 'DISCORD_CLIENT_ID' ? !SNOWFLAKE.test(env[k] ?? '') : !env[k]);
}
const callback = (origin: string) => `${origin}/api/discord/callback`;

export interface DiscordServer { id: string; name: string; icon: string | null; placeId: string | null; city: string | null; syncedAt: number }
interface ServerRow { guild_id: string; owner_user_id: string; name: string; place_id: string | null; metro_id: string | null; synced_at: number; fails: number }

async function publishedMember(db: D1Database, userId: string) {
  const p = await db.prepare("SELECT place_id FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first<{ place_id: string | null }>();
  if (!p) throw new HttpError(403, 'Publish your profile first, so people can see who is behind the server.');
  return p;
}

export async function myServers(db: D1Database, userId: string): Promise<DiscordServer[]> {
  if (!(await externalReady(db))) return [];
  const { results } = await db.prepare('SELECT * FROM discord_servers WHERE owner_user_id = ? ORDER BY created_at').bind(userId).all<ServerRow>();
  return results.map((r) => ({ id: r.guild_id, name: r.name || 'Discord server', icon: null, placeId: r.place_id, city: r.metro_id ? PLACE_BY_ID.get(r.metro_id)?.name ?? null : null, syncedAt: r.synced_at }));
}

/** The member's servers with their pictures, for the connect page. */
export async function myServersWithIcons(env: Env, userId: string): Promise<DiscordServer[]> {
  const list = await myServers(env.DB, userId);
  return Promise.all(list.map(async (s) => ({ ...s, icon: await serverIcon(env, s.id).catch(() => null) })));
}

/** Step 1: where to send the member. The state is single use, ten minutes, and belongs to this member. */
export async function connectUrl(env: Env, user: SessionUser, origin: string): Promise<string> {
  if (!DISCORD_SERVERS_ENABLED) throw new HttpError(404, 'Not found.');
  if (!discordOn(env) || !(await externalReady(env.DB))) throw new HttpError(503, 'Connecting Discord isn’t available right now.');
  await publishedMember(env.DB, user.id);
  await limit(env.DB, `discord-connect:${user.id}`, 10, 3_600_000);
  if ((await myServers(env.DB, user.id)).length >= MAX_SERVERS) throw new HttpError(400, `Up to ${MAX_SERVERS} servers for now.`);
  const state = randomId(24);
  await env.WAITLIST.put(`discord:state:${state}`, user.id, { expirationTtl: 600 });
  const q = new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID!, scope: 'bot', permissions: '0', response_type: 'code', redirect_uri: callback(origin), state });
  return `https://discord.com/oauth2/authorize?${q}`;
}

/** Step 3: Discord sent the member back. Returns the server's name. Trusts only Discord's own answer about which server. */
export async function completeConnect(env: Env, user: SessionUser, code: string, state: string, origin: string): Promise<string> {
  if (!DISCORD_SERVERS_ENABLED) throw new HttpError(404, 'Not found.');
  if (!discordOn(env) || !(await externalReady(env.DB))) throw new HttpError(503, 'Connecting Discord isn’t available right now.');
  const key = `discord:state:${str(state, 80)}`;
  const owner = state ? await env.WAITLIST.get(key) : null;
  if (!owner || owner !== user.id) throw new HttpError(400, 'That link expired. Tap Connect again.');
  await env.WAITLIST.delete(key);
  const me = await publishedMember(env.DB, user.id);
  const r = await discordFetch(`${API}/oauth2/token`, {
    method: 'POST', signal: AbortSignal.timeout(6000),
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + btoa(`${env.DISCORD_CLIENT_ID}:${env.DISCORD_CLIENT_SECRET}`) },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: str(code, 200), redirect_uri: callback(origin) }),
  }, true);
  const guild = r.ok ? ((await r.json()) as { guild?: { id?: string; name?: string; icon?: string | null } }).guild : null;
  if (!guild || !SNOWFLAKE.test(String(guild.id))) { if (!r.ok) console.error('discord token', r.status); throw new HttpError(400, 'Discord didn’t confirm the server. Tap Connect again.'); }
  const id = String(guild.id), name = String(guild.name ?? '').trim().slice(0, 80);
  const held = await env.DB.prepare('SELECT owner_user_id FROM discord_servers WHERE guild_id = ?').bind(id).first<{ owner_user_id: string }>();
  if (held && held.owner_user_id !== user.id) throw new HttpError(409, 'That server is already connected by another member.');
  if (!held && (await myServers(env.DB, user.id)).length >= MAX_SERVERS) throw new HttpError(400, `Up to ${MAX_SERVERS} servers for now.`);
  // New servers start on the member's own city; they can switch to Worldwide on the page.
  const place = PLACE_BY_ID.get(me.place_id ?? '') ?? null;
  await env.DB.prepare(`INSERT INTO discord_servers (guild_id, owner_user_id, name, place_id, metro_id, synced_at, fails, created_at) VALUES (?, ?, ?, ?, ?, 0, 0, ?)
    ON CONFLICT (guild_id) DO UPDATE SET name = excluded.name, fails = 0`).bind(id, user.id, name, place?.id ?? null, place?.metroId ?? null, now()).run();
  await env.WAITLIST.put(iconKey(id), iconUrl(id, guild.icon) ?? '', { expirationTtl: 86_400 });
  await audit(env.DB, user.id, 'discord.connect', { guild: id });
  await syncServer(env, { guild_id: id, owner_user_id: user.id, name, place_id: place?.id ?? null, metro_id: place?.metroId ?? null, synced_at: 0, fails: 0 }, now());
  return name || 'Your server';
}

/** disconnect | place (with `where`: 'city' = the member's own city, 'global' = worldwide). The owner only. */
export async function actOnServer(env: Env, user: SessionUser, guildId: unknown, action: unknown, where: unknown) {
  const db = env.DB;
  if (!(await externalReady(db))) throw new HttpError(503, 'Connecting Discord isn’t available right now.');
  const id = str(guildId, 30);
  const row = await db.prepare('SELECT * FROM discord_servers WHERE guild_id = ? AND owner_user_id = ?').bind(id, user.id).first<ServerRow>();
  if (!row) throw new HttpError(404, 'That server isn’t connected.');
  const t = now();
  if (action === 'disconnect') {
    await db.batch([
      db.prepare("UPDATE external_sessions SET status = 'ended', updated_at = ? WHERE source = 'discord' AND feed_id = ? AND status IN ('scheduled', 'live')").bind(t, id),
      db.prepare('DELETE FROM discord_servers WHERE guild_id = ?').bind(id),
    ]);
    // The bot leaves the server too, so nothing of Opus stays behind. Best effort.
    if (env.DISCORD_BOT_TOKEN) await discordFetch(`${API}/users/@me/guilds/${id}`, { method: 'DELETE', headers: { authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, signal: AbortSignal.timeout(4000) }).catch(() => undefined);
    await audit(db, user.id, 'discord.disconnect', { guild: id });
    return { ok: true };
  }
  if (action === 'place') {
    const place = where === 'global' ? null : PLACE_BY_ID.get((await publishedMember(db, user.id)).place_id ?? '') ?? null;
    if (where !== 'global' && !place) throw new HttpError(400, 'Add your city to your profile first.');
    await db.batch([
      db.prepare('UPDATE discord_servers SET place_id = ?, metro_id = ? WHERE guild_id = ?').bind(place?.id ?? null, place?.metroId ?? null, id),
      db.prepare("UPDATE external_sessions SET place_id = ?, metro_id = ? WHERE source = 'discord' AND feed_id = ?").bind(place?.id ?? null, place?.metroId ?? null, id),
    ]);
    return { ok: true };
  }
  throw new HttpError(400, 'Unknown action.');
}

/** One server's events, brought up to date. */
async function syncServer(env: Env, s: ServerRow, t: number): Promise<boolean> {
  const db = env.DB;
  try {
    const r = await discordFetch(`${API}/guilds/${s.guild_id}/scheduled-events?with_user_count=true`, { headers: { authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) {
      // 403 / 404: the bot is no longer in that server. After a few in a row, let it go.
      const gone = (r.status === 403 || r.status === 404) && s.fails + 1 >= MAX_FAILS;
      await db.batch([
        gone ? db.prepare('DELETE FROM discord_servers WHERE guild_id = ?').bind(s.guild_id) : db.prepare('UPDATE discord_servers SET synced_at = ?, fails = fails + 1 WHERE guild_id = ?').bind(t, s.guild_id),
        db.prepare("UPDATE external_sessions SET status = 'ended', updated_at = ?1 WHERE source = 'discord' AND feed_id = ?2 AND status IN ('scheduled', 'live') AND ?3 = 1").bind(t, s.guild_id, gone ? 1 : 0),
      ]);
      return false;
    }
    const events = ((await r.json()) as DiscordEvent[]).map((e) => fromDiscordEvent({ ...e, guild_id: s.guild_id })).filter((e) => !!e).slice(0, 50);
    // An event with no cover art of its own shows the server's picture.
    const icon = events.some((e) => !e.imageUrl) ? await serverIcon(env, s.guild_id).catch(() => null) : null;
    const up = db.prepare(`INSERT INTO external_sessions (id, source, source_id, feed_id, title, note, image_url, host_name, join_url, place_id, metro_id, start_at, end_at, status, people, created_at, updated_at)
      VALUES (?1, 'discord', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?15)
      ON CONFLICT (source, source_id) DO UPDATE SET feed_id = excluded.feed_id, title = excluded.title, note = excluded.note, image_url = excluded.image_url, host_name = excluded.host_name, join_url = excluded.join_url,
        place_id = excluded.place_id, metro_id = excluded.metro_id, start_at = excluded.start_at, end_at = excluded.end_at, status = excluded.status, people = excluded.people, updated_at = excluded.updated_at`);
    const stmts = events.map((e) => up.bind(randomId(9), e.sourceId, s.guild_id, e.title, e.note, e.imageUrl ?? icon, s.name || 'Discord', e.joinUrl, s.place_id, s.metro_id, e.startAt, e.endAt, e.status, e.people, t));
    // Discord stops listing an event once it is over: what we still hold as open for this server and didn't just hear about has ended.
    stmts.push(db.prepare("UPDATE external_sessions SET status = 'ended', updated_at = ?1 WHERE source = 'discord' AND feed_id = ?2 AND status IN ('scheduled', 'live') AND updated_at < ?1").bind(t, s.guild_id));
    stmts.push(db.prepare('UPDATE discord_servers SET synced_at = ?, fails = 0 WHERE guild_id = ?').bind(t, s.guild_id));
    await db.batch(stmts);
    return true;
  } catch (e) { console.error('discord sync', s.guild_id, e); return false; }
}

/**
 * Voice channels on the OFFICIAL Opus Discord only (Bogo 2026-12-02: "we integrate discord vcs IN our Opus discord
 * with the site"; other connected servers stay events only, never their voice channels). His MEE6 bot gives each
 * person their own channel when they join; a channel with two or more people in it shows as a live session, and
 * leaves when it empties. Read from the server's public widget, at most once a minute and only while someone is
 * looking at World: no bot, no always-open connection, nothing to pay for. Only how many people, never who.
 * On when `DISCORD_VOICE_GUILD_ID` is set and the server's Widget is switched on. Limits of the widget: it lists
 * only channels everyone can see, and Discord caps the people it lists (about 100 online), so a very busy server
 * can undercount; the fix then is an always-open connection (a cost decision for Bogo).
 * Rows are `external_sessions` with source 'discord-voice', so they are live sessions like any other source.
 */
let lastVoice = 0;
export async function syncVoice(env: Env, t = now()): Promise<'off' | 'fresh' | 'synced' | 'failed'> {
  const guild = (env.DISCORD_VOICE_GUILD_ID ?? '').replace(/[\s"'`]/g, '') || OPUS_DISCORD_GUILD_ID;
  if (!SNOWFLAKE.test(guild) || !(await externalReady(env.DB))) return 'off';
  if (t - lastVoice < EVERY_MS) return 'fresh';
  lastVoice = t;
  try {
    if (await env.WAITLIST.get('live:voice:at')) return 'fresh';
    await env.WAITLIST.put('live:voice:at', String(t), { expirationTtl: 60 });
    const r = await discordFetch(`https://discord.com/api/guilds/${guild}/widget.json`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) { console.error('discord widget', r.status); return 'failed'; }
    const w = (await r.json()) as DiscordWidget;
    // A channel Opus made for one of its own sessions is already listed as that session.
    const mine = await roomChannels(env);
    const rooms = voiceRooms(w, guild).filter((v) => !mine.has(v.channelId));
    const db = env.DB;
    // Where the server's sessions are listed follows its connection, when the server is connected; else worldwide.
    const at = await db.prepare('SELECT place_id, metro_id FROM discord_servers WHERE guild_id = ?').bind(guild).first<{ place_id: string | null; metro_id: string | null }>();
    const host = String(w.name ?? '').trim().slice(0, 80) || 'Discord';
    const icon = rooms.length ? await serverIcon(env, guild).catch(() => null) : null;
    const up = db.prepare(`INSERT INTO external_sessions (id, source, source_id, feed_id, title, host_name, join_url, place_id, metro_id, start_at, status, people, created_at, updated_at, image_url)
      VALUES (?1, 'discord-voice', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'live', ?10, ?9, ?9, ?11)
      ON CONFLICT (source, source_id) DO UPDATE SET image_url = excluded.image_url, title = excluded.title, host_name = excluded.host_name, join_url = excluded.join_url, place_id = excluded.place_id, metro_id = excluded.metro_id,
        people = excluded.people, updated_at = excluded.updated_at, start_at = CASE WHEN external_sessions.status = 'live' THEN external_sessions.start_at ELSE excluded.start_at END, status = 'live'`);
    const stmts = rooms.map((v) => up.bind(randomId(9), v.channelId, guild, v.title, host, v.joinUrl, at?.place_id ?? null, at?.metro_id ?? null, t, v.people, icon));
    stmts.push(db.prepare("UPDATE external_sessions SET status = 'ended', updated_at = ?1 WHERE source = 'discord-voice' AND status = 'live' AND updated_at < ?1").bind(t));
    await db.batch(stmts);
    return 'synced';
  } catch (e) { console.error('discord voice', e); return 'failed'; }
}

let last = 0;
/** Refreshes the connected servers that have waited longest (over a minute), a few per pass. Never throws. */
export async function syncDiscord(env: Env, t = now()): Promise<'off' | 'fresh' | 'synced'> {
  if (!DISCORD_SERVERS_ENABLED || !env.DISCORD_BOT_TOKEN || !(await externalReady(env.DB))) return 'off';
  if (t - last < 10_000) return 'fresh';
  last = t;
  try {
    const { results } = await env.DB.prepare('SELECT * FROM discord_servers WHERE synced_at < ? ORDER BY synced_at LIMIT ?').bind(t - EVERY_MS, SYNC_BATCH).all<ServerRow>();
    if (!results.length) return 'fresh';
    // Claim them first, so two visitors at once don't ask Discord twice.
    await env.DB.batch(results.map((s) => env.DB.prepare('UPDATE discord_servers SET synced_at = ? WHERE guild_id = ?').bind(t, s.guild_id)));
    await Promise.all(results.map((s) => syncServer(env, s, t)));
    return 'synced';
  } catch (e) { console.error('discord sync', e); return 'fresh'; }
}
