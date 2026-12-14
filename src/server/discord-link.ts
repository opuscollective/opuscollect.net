/**
 * A member's own Discord, and a voice channel per remote session (Bogo 2026-12-03).
 *
 * His flow: remote sessions happen in voice channels on the official Opus Discord. To open or join one, a member
 * connects their Discord once, asked at their first remote session (his choice, not during sign-up). Connecting
 * also adds them to the Opus server, so there is no second "join the server" step. When a remote session is opened,
 * the Opus bot makes a voice channel named after it and an invite to that channel; Discord drops anyone who follows
 * a voice channel's invite straight into the call. The channel is removed after the session.
 *
 * What is kept: the member's Discord id and name, in KV (`dc:u:<user>` and `dc:d:<discord id>`, one Discord per
 * Opus account and the other way round). Their Discord access token is used once, to add them to the server, and
 * never stored. No table, so no migration. A session's channel is `dc:room:<session>` with its removal time.
 *
 * Nothing runs on a timer: channels past their time are removed when someone next looks at Sessions
 * (`sweepRooms`, at most every five minutes).
 *
 * Needs, all in the Worker's settings: DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_BOT_TOKEN, and
 * DISCORD_VOICE_GUILD_ID = the Opus server. The bot must be in that server with Manage Channels and Create Invite,
 * and `<site>/api/discord/linked` must be listed under the Discord app's OAuth2 redirects. Optional:
 * DISCORD_SESSIONS_CATEGORY_ID = the category the channels go under. Until then everything here is off and a
 * remote session keeps the plain invite link.
 */
import { discordMayCreate } from '@/lib/consent';
import { DISCORD_CONSENT_MESSAGE, recordConsent } from './consent';
import type { AstroCookies } from 'astro';
import { claim, gate, promoteIfAdmin, spend } from './access';
import { track } from './track';
import { confirmedEmail, discordLoginPlan, inviteUrl, linkTaken, roomName, roomUntil, safeNext, withoutMember } from '@/lib/discord-link';
import { discordFetch, discordOn } from './discord';
import { DISCORD_INVITE, OPUS_DISCORD_GUILD_ID } from '@/data/site';
import { HttpError, audit, isEmail, now, randomId, str } from './util';
import { hashPassword } from './password';
import { mediaUrl } from './profiles';
import { limit } from './ratelimit';
import type { SessionUser } from './session';

const API = 'https://discord.com/api/v10';
const SNOWFLAKE = /^\d{5,25}$/;
const VOICE = 2;

/** The Opus server's id as saved on the Worker, forgiving a stray space, line break or quotes around it. */
export const guildId = (env: Env) => (env.DISCORD_VOICE_GUILD_ID ?? '').replace(/[\s"'`]/g, '') || OPUS_DISCORD_GUILD_ID;
export const linkOn = (env: Env) => discordOn(env) && SNOWFLAKE.test(guildId(env));
/**
 * Whether Discord is configured here, for the layout: every Discord entry point (the rail, the drawer, Settings, the
 * Sessions panel) is drawn only when this is true, so no button leads to "Opens here soon". False on a prerendered
 * page, where there is no Worker environment to ask.
 */
export const discordShown = (locals: { runtime?: { env?: Env } }): boolean => { try { const env = locals.runtime?.env; return !!env && linkOn(env); } catch { return false; } };
const callback = (origin: string) => `${origin}/api/discord/linked`;
const bot = (env: Env) => ({ authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'content-type': 'application/json' });

export interface MyDiscord { id: string; name: string; at: number; /** false = joining a voice channel in the server does not open a session here. */ auto?: boolean; /** Their Discord picture's hash; null = none, missing = not looked up yet. */ avatar?: string | null }
const AVATAR = /^(a_)?[0-9a-f]{32}$/;
/** The member's Discord picture, from Discord's own image host. Links made before the picture was kept are filled in once with the bot. */
export async function myDiscordFace(env: Env, userId: string, mine?: MyDiscord | null): Promise<string | null> {
  const m = mine ?? await myDiscord(env, userId);
  if (!m) return null;
  let av = m.avatar;
  if (av === undefined && env.DISCORD_BOT_TOKEN) {
    try {
      const r = await discordFetch(`${API}/users/${m.id}`, { headers: bot(env), signal: AbortSignal.timeout(4000) });
      if (r.ok) { av = ((await r.json()) as { avatar?: string | null }).avatar ?? null; await env.WAITLIST.put(`dc:u:${userId}`, JSON.stringify({ ...m, avatar: av } satisfies MyDiscord)); }
    } catch { /* shown without the picture */ }
  }
  return av && AVATAR.test(av) ? `https://cdn.discordapp.com/avatars/${m.id}/${av}.png?size=64` : null;
}
export async function myDiscord(env: Env, userId: string): Promise<MyDiscord | null> {
  return (await env.WAITLIST.get<MyDiscord>(`dc:u:${userId}`, 'json').catch(() => null)) ?? null;
}

/** Step 1: Discord's own consent screen. Asks for their name and to add them to the Opus server, nothing else. */
export async function linkUrl(env: Env, user: SessionUser, origin: string, next: unknown): Promise<string> {
  if (!linkOn(env)) throw new HttpError(503, 'Connecting Discord opens here soon.');
  // A Discord connected to an account whose email was never confirmed would still sign in to it after the address's
  // real owner took the account back with Forgot password: so connecting waits for a confirmed email.
  if (!user.emailConfirmed) throw new HttpError(403, 'Confirm your email first, then connect Discord.');
  await limit(env.DB, `discord-link:${user.id}`, 10, 3_600_000);
  const state = randomId(24);
  await env.WAITLIST.put(`discord:lstate:${state}`, JSON.stringify({ u: user.id, next: safeNext(next) }), { expirationTtl: 600 });
  const q = new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID!, scope: 'identify guilds.join', response_type: 'code', redirect_uri: callback(origin), state, prompt: 'consent' });
  return `https://discord.com/oauth2/authorize?${q}`;
}

interface Who { id?: string; username?: string; global_name?: string | null; avatar?: string | null; email?: string | null; verified?: boolean }
/** Trade Discord's code for who they are. Who they are comes only from Discord's own answer. */
async function exchange(env: Env, code: string, origin: string): Promise<{ token: string; who: Who }> {
  const tr = await discordFetch(`${API}/oauth2/token`, {
    method: 'POST', signal: AbortSignal.timeout(6000),
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + btoa(`${env.DISCORD_CLIENT_ID}:${env.DISCORD_CLIENT_SECRET}`) },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: str(code, 200), redirect_uri: callback(origin) }),
  }, true);
  const token = tr.ok ? ((await tr.json()) as { access_token?: string }).access_token : null;
  if (!token) { console.error('discord link token', tr.status); throw new HttpError(400, 'Discord didn’t confirm. Try again.'); }
  const ur = await discordFetch(`${API}/users/@me`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) }, true);
  const who = ur.ok ? ((await ur.json()) as Who) : null;
  if (!who || !SNOWFLAKE.test(String(who.id))) throw new HttpError(400, 'Discord didn’t confirm. Try again.');
  return { token, who };
}
/** Into the Opus server. 201 = added, 204 = already there. Anything else: they are connected, and the invite still lets them in. */
async function addToServer(env: Env, id: string, token: string) {
  const jr = await discordFetch(`${API}/guilds/${guildId(env)}/members/${id}`, { method: 'PUT', headers: bot(env), body: JSON.stringify({ access_token: token }), signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!jr || (jr.status !== 201 && jr.status !== 204)) console.error('discord add member', jr?.status);
}
/** One Discord per Opus account and the other way round, plus the list the voice check walks (`dc:all`). */
async function saveLink(env: Env, userId: string, who: Who) {
  const id = String(who.id), name = String(who.global_name || who.username || 'Discord').slice(0, 60);
  const before = await myDiscord(env, userId);
  if (before && before.id !== id) await env.WAITLIST.delete(`dc:d:${before.id}`);
  await env.WAITLIST.put(`dc:u:${userId}`, JSON.stringify({ id, name, at: now(), avatar: who.avatar ?? null, ...(before?.auto === false ? { auto: false } : {}) } satisfies MyDiscord));
  await env.WAITLIST.put(`dc:d:${id}`, userId);
  const all = withoutMember(await linked(env), userId);
  all.push([userId, id]);
  await env.WAITLIST.put(ALL_KEY, JSON.stringify(all));
}
const ALL_KEY = 'dc:all';
/** Every linked member as [Opus user, Discord id]. Built once from the existing links, then kept by saveLink and unlink. */
async function linked(env: Env): Promise<[string, string][]> {
  const saved = await env.WAITLIST.get<[string, string][]>(ALL_KEY, 'json').catch(() => null);
  if (Array.isArray(saved)) return saved;
  const out: [string, string][] = [];
  const { keys } = await env.WAITLIST.list({ prefix: 'dc:d:', limit: 1000 }).catch(() => ({ keys: [] as { name: string }[] }));
  for (const k of keys.slice(0, 200)) { const u = await env.WAITLIST.get(k.name); if (u) out.push([u, k.name.slice(5)]); }
  await env.WAITLIST.put(ALL_KEY, JSON.stringify(out));
  return out;
}

/** Step 2: Discord sent them back. Who they are comes only from Discord's answer. Returns where to go next. */
export async function completeLink(env: Env, user: SessionUser, code: string, state: string, origin: string): Promise<string> {
  if (!linkOn(env)) throw new HttpError(503, 'Connecting Discord opens here soon.');
  const key = `discord:lstate:${str(state, 80)}`;
  const held = state ? await env.WAITLIST.get<{ u?: string; next: string }>(key, 'json') : null;
  if (!held || held.u !== user.id) throw new HttpError(400, 'That link expired. Tap Connect again.');
  await env.WAITLIST.delete(key);
  if (!user.emailConfirmed) throw new HttpError(403, 'Confirm your email first, then connect Discord.');
  const { token, who } = await exchange(env, code, origin);
  const id = String(who.id);
  const owner = await env.WAITLIST.get(`dc:d:${id}`);
  // A link left behind by a deleted account does not hold the Discord hostage.
  const ownerExists = !!owner && owner !== user.id && !!(await env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(owner).first());
  if (linkTaken(owner, ownerExists, user.id)) throw new HttpError(409, 'That Discord account is already connected to another Opus member.');
  await addToServer(env, id, token);
  await saveLink(env, user.id, who);
  await audit(env.DB, user.id, 'discord.link');
  return held.next;
}

/** The member's switch: open a session here when they join a voice channel in the server (on unless they turn it off). */
export async function setAuto(env: Env, user: SessionUser, on: boolean) {
  const mine = await myDiscord(env, user.id);
  if (!mine) throw new HttpError(400, 'Connect your Discord first.');
  await env.WAITLIST.put(`dc:u:${user.id}`, JSON.stringify({ ...mine, auto: on } satisfies MyDiscord));
  return { ok: true as const, auto: on };
}

/**
 * Continue with Discord (Bogo 2026-12-04: "create an Opus account through Discord", every entry point as easy as
 * possible). The same consent screen and the same return address as connecting, plus the member's email.
 * `browser` is a random value also kept in a cookie, so the answer only counts in the browser that asked.
 */
export async function loginUrl(env: Env, origin: string, next: unknown, browser: string, ip: string, consent = false): Promise<string> {
  if (!linkOn(env)) throw new HttpError(503, 'Discord sign-in opens here soon.');
  await limit(env.DB, `discord-login:ip:${ip}`, 20, 3_600_000);
  const state = randomId(24);
  await env.WAITLIST.put(`discord:lstate:${state}`, JSON.stringify({ login: browser, next: safeNext(next, ''), ...(consent ? { ok: true } : {}) }), { expirationTtl: 600 });
  const q = new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID!, scope: 'identify email guilds.join', response_type: 'code', redirect_uri: callback(origin), state });
  return `https://discord.com/oauth2/authorize?${q}`;
}
/** Is this return from Discord a sign-in (not a connect by someone already signed in)? */
export async function isLoginState(env: Env, state: string): Promise<boolean> {
  const held = state ? await env.WAITLIST.get<{ login?: string }>(`discord:lstate:${str(state, 80)}`, 'json').catch(() => null) : null;
  return !!held?.login;
}
/**
 * Who is signing in, in this order: the Opus account this Discord is already connected to; else the account with
 * the email Discord has CONFIRMED (and that Discord gets connected to it); else a new account with that email,
 * already confirmed, so there is no code to type. A Discord with no confirmed email creates nothing (Opus's rule:
 * nobody is public or counted without a confirmed email, one account per email).
 * Taking over an account whose email was never confirmed on Opus drops its password and sessions: whoever typed
 * that email first never proved it was theirs.
 */
export async function completeLogin(env: Env, code: string, state: string, origin: string, browser: string, cookies?: AstroCookies): Promise<{ userId: string; next: string; created: boolean }> {
  if (!linkOn(env)) throw new HttpError(503, 'Discord sign-in opens here soon.');
  const key = `discord:lstate:${str(state, 80)}`;
  const held = state ? await env.WAITLIST.get<{ login?: string; next: string; ok?: boolean }>(key, 'json') : null;
  if (!held?.login || !browser || held.login !== browser) throw new HttpError(400, 'That link expired. Try again.');
  await env.WAITLIST.delete(key);
  const { token, who } = await exchange(env, code, origin);
  const id = String(who.id), db = env.DB, t = now();
  let userId = await env.WAITLIST.get(`dc:d:${id}`), created = false;
  if (userId && !(await db.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first())) userId = null;
  if (!userId) {
    const email = confirmedEmail(who);
    const row = email && isEmail(email) ? await db.prepare('SELECT id, email_verified_at FROM users WHERE email = ?').bind(email).first<{ id: string; email_verified_at: number | null }>() : null;
    const other = row ? await myDiscord(env, row.id) : null;
    // 18 and older, and the terms: a new account is never made without both, by Discord either (src/server/consent.ts).
    // Discord does not tell Opus anyone's age, so the yes is the one given on Opus before leaving for Discord.
    const plan = discordLoginPlan({ linkedAccount: false, email: email && isEmail(email) ? email : '', account: row ? { verified: !!row.email_verified_at, discordId: other?.id ?? null } : null, discordId: id, consent: discordMayCreate(held) });
    if (plan.kind === 'refuse') {
      if (plan.reason === 'no-email') throw new HttpError(403, 'Your Discord has no confirmed email. Join with your email, then connect Discord.');
      if (plan.reason === 'other-discord') throw new HttpError(409, 'That email’s Opus account is connected to a different Discord. Sign in with your email.');
      throw new HttpError(403, DISCORD_CONSENT_MESSAGE, 'consent');
    }
    if (plan.kind === 'existing') {
      userId = row!.id;
      if (plan.takeover) {
        await db.prepare('UPDATE users SET email_verified_at = ?1, password_hash = ?2, updated_at = ?1 WHERE id = ?3').bind(t, await hashPassword(randomId(32)), userId).run();
        await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
        await audit(db, userId, 'account.email_verified', { via: 'discord' });
      }
    } else {
      // Early access: a new account needs an invitation, by Discord too (the invitation is remembered in a cookie).
      const invite = cookies ? await gate(env, cookies, email) : null;
      await claim(env, invite);
      userId = randomId(); created = true;
      // No password: they come back with Discord, an emailed code, or set one with "Forgot password".
      await db.prepare('INSERT INTO users (id, email, password_hash, email_verified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(userId, email, await hashPassword(randomId(32)), t, t, t).run();
      await recordConsent(env, userId, 'discord');
      await audit(db, userId, 'account.created', { via: 'discord' });
      if (cookies) await spend(env, cookies, userId, invite);
      await track(env, userId, 'account_created');
      await track(env, userId, 'email_confirmed');
    }
    await saveLink(env, userId, who);
  }
  await addToServer(env, id, token);
  await promoteIfAdmin(env, userId);
  await audit(db, userId, 'account.signed_in', { via: 'discord' });
  return { userId, next: held.next, created };
}

/** An account is being deleted: take them out of the list the voice sweep walks (their other Discord keys are removed by the caller). */
export async function forgetMember(env: Env, userId: string) {
  const all = await linked(env);
  const rest = withoutMember(all, userId);
  if (rest.length !== all.length) await env.WAITLIST.put(ALL_KEY, JSON.stringify(rest));
}

/** Forget the member's Discord here. They stay in the server; leaving it is theirs to do in Discord. */
export async function unlink(env: Env, user: SessionUser) {
  const mine = await myDiscord(env, user.id);
  if (mine) {
    await env.WAITLIST.delete(`dc:d:${mine.id}`); await env.WAITLIST.delete(`dc:u:${user.id}`);
    await env.WAITLIST.put(ALL_KEY, JSON.stringify(withoutMember(await linked(env), user.id)));
    await audit(env.DB, user.id, 'discord.unlink');
  }
  return { ok: true as const };
}

const CAT_KEY = 'dc:cat', CATEGORY = 4, CAT_NAME = 'Sessions';
/**
 * The category session channels go under: the one named in DISCORD_SESSIONS_CATEGORY_ID, else a category called
 * "Sessions" in the Opus server, found by name or made once and remembered. Null (channel made loose) if Discord refuses.
 */
async function sessionsCategory(env: Env): Promise<string | null> {
  if (SNOWFLAKE.test(env.DISCORD_SESSIONS_CATEGORY_ID ?? '')) return env.DISCORD_SESSIONS_CATEGORY_ID!;
  try {
    const saved = await env.WAITLIST.get(CAT_KEY);
    if (saved && SNOWFLAKE.test(saved)) return saved;
    const lr = await discordFetch(`${API}/guilds/${guildId(env)}/channels`, { headers: bot(env), signal: AbortSignal.timeout(6000) });
    const all = lr.ok ? ((await lr.json()) as { id?: string; type?: number; name?: string }[]) : [];
    let id = String(all.find((c) => c.type === CATEGORY && (c.name ?? '').trim().toLowerCase() === CAT_NAME.toLowerCase())?.id ?? '');
    if (!SNOWFLAKE.test(id)) {
      const cr = await discordFetch(`${API}/guilds/${guildId(env)}/channels`, { method: 'POST', headers: { ...bot(env), 'x-audit-log-reason': 'Opus sessions' }, signal: AbortSignal.timeout(6000), body: JSON.stringify({ name: CAT_NAME, type: CATEGORY }) });
      id = cr.ok ? String(((await cr.json()) as { id?: string }).id ?? '') : '';
    }
    if (!SNOWFLAKE.test(id)) return null;
    await env.WAITLIST.put(CAT_KEY, id);
    return id;
  } catch (e) { console.error('discord category', e); return null; }
}

interface Room { channel: string; until: number; /** Last time someone from the session was seen in the channel (or when it was made). */ seen?: number; /** Someone from the session has been in the call. */ joined?: boolean; /** The host locked the call: only people in the session can connect. */ locked?: boolean; /** Discord ids let into a locked call. */ let?: string[]; /** false = a channel the member was already in (not made by Opus): never removed. */ own?: boolean }
/**
 * A voice channel for one session, and the invite into it. Null when Discord refuses (the caller falls back to the
 * server's ordinary invite), so opening a session never fails because of Discord.
 */
export async function openRoom(env: Env, s: { id: string; title: string; startAt: number; endAt: number | null; spots: number }): Promise<string | null> {
  if (!linkOn(env)) return null;
  try {
    // Session channels sit together under one "Sessions" category (Bogo 2026-12-03: not loose at the top of the server),
    // capped at the session's size plus the host.
    const make = (parent: string | null) => discordFetch(`${API}/guilds/${guildId(env)}/channels`, {
      method: 'POST', headers: { ...bot(env), 'x-audit-log-reason': 'Opus session' }, signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ name: roomName(s.title), type: VOICE, user_limit: Math.min(99, Math.max(2, s.spots + 1)), ...(parent ? { parent_id: parent } : {}) }),
    });
    let cr = await make(await sessionsCategory(env));
    // The remembered category was deleted in Discord: find or make it again, once.
    if (cr.status === 400 && !SNOWFLAKE.test(env.DISCORD_SESSIONS_CATEGORY_ID ?? '')) { await env.WAITLIST.delete(CAT_KEY); cr = await make(await sessionsCategory(env)); }
    const channel = cr.ok ? String(((await cr.json()) as { id?: string }).id ?? '') : '';
    if (!SNOWFLAKE.test(channel)) { console.error('discord room', cr.status); return null; }
    const until = roomUntil(s.startAt, s.endAt);
    await env.WAITLIST.put(`dc:room:${s.id}`, JSON.stringify({ channel, until, seen: Math.max(now(), s.startAt) } satisfies Room), { metadata: { channel, until } });
    const ir = await discordFetch(`${API}/channels/${channel}/invites`, { method: 'POST', headers: bot(env), body: JSON.stringify({ max_age: 0, max_uses: 0, unique: true }), signal: AbortSignal.timeout(6000) });
    const url = ir.ok ? inviteUrl(((await ir.json()) as { code?: string }).code) : null;
    if (!url) { console.error('discord invite', ir.status); await closeRoom(env, s.id); return null; }
    return url;
  } catch (e) { console.error('discord room', e); return null; }
}

/** The Discord app's own address for a session's voice channel (opens the app on that channel, no browser invite page). Null when it has none. */
export async function roomAppLink(env: Env, sessionId: string): Promise<string | null> {
  const room = await env.WAITLIST.get<Room>(`dc:room:${sessionId}`, 'json').catch(() => null);
  return room && SNOWFLAKE.test(room.channel) ? `discord://-/channels/${guildId(env)}/${room.channel}` : null;
}

/** Remove a session's voice channel now (the session was canceled) or when its time is up. */
export async function closeRoom(env: Env, sessionId: string) {
  const key = `dc:room:${sessionId}`;
  const room = await env.WAITLIST.get<Room>(key, 'json').catch(() => null);
  if (!room) return;
  // A channel Opus did not make stays in the server; only Opus's note of it goes.
  if (room.own === false) { await env.WAITLIST.delete(key); return; }
  const r = await discordFetch(`${API}/channels/${room.channel}`, { method: 'DELETE', headers: bot(env), signal: AbortSignal.timeout(6000) }).catch(() => null);
  // Gone already (404) counts as done; anything else is tried again on the next sweep.
  if (r && (r.ok || r.status === 404)) await env.WAITLIST.delete(key);
}

/** An empty room goes after this long with nobody from the session in it (Bogo 2026-12-03: empty rooms should go away). */
const EMPTY_MS = 15 * 60_000;
/**
 * Is anyone from the session in its voice channel? Asked per person with the bot (the host and the people accepted,
 * those who connected Discord), so it needs no always-open connection. 'unknown' whenever Discord's answer isn't a
 * clear yes or a clear "not in voice": a room is only ever removed on a clear empty.
 */
async function roomState(env: Env, sessionId: string, channel: string): Promise<'busy' | 'empty' | 'unknown' | 'waiting'> {
  const ses = await env.DB.prepare("SELECT host_user_id, start_at, status FROM open_sessions WHERE id = ?").bind(sessionId).first<{ host_user_id: string; start_at: number; status: string }>();
  if (!ses || ses.status !== 'open') return 'empty';
  if (ses.start_at > now()) return 'waiting';
  const { results } = await env.DB.prepare("SELECT user_id FROM open_session_joins WHERE session_id = ? AND status = 'accepted' LIMIT 12").bind(sessionId).all<{ user_id: string }>();
  for (const uid of [ses.host_user_id, ...results.map((r) => r.user_id)]) {
    const d = await myDiscord(env, uid);
    if (!d) continue;
    const r = await discordFetch(`${API}/guilds/${guildId(env)}/voice-states/${d.id}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (!r) return 'unknown';
    if (r.ok) { if (String(((await r.json()) as { channel_id?: string | null }).channel_id ?? '') === channel) return 'busy'; continue; }
    // Only Discord's own "this person is not in voice" (code 10065) counts as absent; any other refusal is not an answer.
    if (r.status !== 404 || ((await r.json().catch(() => ({}))) as { code?: number }).code !== 10065) return 'unknown';
  }
  return 'empty';
}

/**
 * Channels whose sessions are over, and channels left empty, removed while someone looks at Sessions. At most every
 * five minutes, ten a pass. A room empty for EMPTY_MS after the session started also ends the session on Opus.
 */
export async function sweepRooms(env: Env, t = now(), timer = false) {
  if (!linkOn(env) || (!timer && (await env.WAITLIST.get('dc:sweep')))) return;
  await env.WAITLIST.put('dc:sweep', '1', { expirationTtl: 120 });
  const { keys } = await env.WAITLIST.list<{ channel?: string; until?: number }>({ prefix: 'dc:room:', limit: 200 });
  let n = 0;
  for (const k of keys) {
    if (n >= 10) break;
    const id = k.name.slice('dc:room:'.length);
    if ((k.metadata?.until ?? 0) < t) { n++; await closeRoom(env, id); continue; }
    const room = await env.WAITLIST.get<Room>(k.name, 'json').catch(() => null);
    if (!room) continue;
    n++;
    const state = await roomState(env, id, room.channel).catch(() => 'unknown' as const);
    if (state === 'busy') { if (!room.joined || t - (room.seen ?? 0) > 600_000) await env.WAITLIST.put(k.name, JSON.stringify({ ...room, seen: t, joined: true } satisfies Room), { metadata: { channel: room.channel, until: room.until } }); }
    // Once people have been in the call and it empties, the session is over at this check (Bogo 2026-12-03); a room
    // nobody has joined yet keeps the EMPTY_MS grace.
    else if (state === 'empty' && (room.joined || t - (room.seen ?? 0) > EMPTY_MS)) {
      await env.DB.prepare("UPDATE open_sessions SET end_at = ?1, updated_at = ?1 WHERE id = ?2 AND status = 'open' AND start_at <= ?1").bind(t, id).run().catch(() => undefined);
      await closeRoom(env, id);
    }
  }
  await adoptVoice(env, t, keys.map((k) => k.metadata?.channel ?? '')).catch((e) => console.error('discord adopt', e));
}

/** Members asked about per pass. Each is one request to Discord, so the pass stays inside a Worker's request budget. */
const ADOPT_BATCH = 25;
/**
 * Start in the server, show on Opus (Bogo 2026-12-04): a member whose Discord is connected joins a voice channel in
 * the Opus server, and a remote session opens here under their name, in that channel. It ends when they leave
 * (the usual empty-room check). No always-open connection: each pass asks Discord about up to ADOPT_BATCH connected
 * members, taking turns, so with more members than that a new call can take a few passes to show.
 * Never: the AFK channel, a channel that already is a session's room, a member with a session already running,
 * a member without a published profile, or one who switched this off.
 */
async function adoptVoice(env: Env, t: number, taken: string[]) {
  const all = await linked(env);
  if (!all.length) return;
  const at = Number(await env.WAITLIST.get('dc:cur')) || 0, start = at % all.length;
  const batch = all.length <= ADOPT_BATCH ? all : Array.from({ length: ADOPT_BATCH }, (_, i) => all[(start + i) % all.length]!);
  if (all.length > ADOPT_BATCH) await env.WAITLIST.put('dc:cur', String((start + ADOPT_BATCH) % all.length));
  const rooms = new Set(taken.filter(Boolean));
  let afk: string | null | undefined;
  const lobby = await lobbyChannel(env);
  for (const [userId, discordId] of batch) {
    const r = await discordFetch(`${API}/guilds/${guildId(env)}/voice-states/${discordId}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (!r) return;               // Discord is not answering: try again next pass
    if (r.status === 429) return; // asked too fast: stop for this pass
    if (!r.ok) continue;          // not in voice
    const channel = String(((await r.json()) as { channel_id?: string | null }).channel_id ?? '');
    if (!SNOWFLAKE.test(channel) || rooms.has(channel)) continue;
    if (afk === undefined) {
      const gr = await discordFetch(`${API}/guilds/${guildId(env)}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
      afk = gr?.ok ? ((await gr.json()) as { afk_channel_id?: string | null }).afk_channel_id ?? null : null;
    }
    if (channel === afk) continue;
    const mine = await myDiscord(env, userId);
    if (!mine || mine.id !== discordId || mine.auto === false) continue;
    const p = await env.DB.prepare("SELECT display_name FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first<{ display_name: string }>();
    if (!p) continue;
    const busy = await env.DB.prepare("SELECT 1 FROM open_sessions WHERE host_user_id = ?1 AND status = 'open' AND start_at <= ?2 AND (end_at IS NULL OR end_at > ?2) LIMIT 1").bind(userId, t).first();
    if (busy) continue;
    const { createSession } = await import('./open-sessions');
    // In the Lobby: they get a channel of their own and are moved into it. Anywhere else: that channel becomes the session's.
    const inLobby = channel === lobby;
    const made = await createSession(env, { id: userId } as SessionUser, { title: `${p.display_name}’s Session`.slice(0, 80), where: 'remote', now: true, spots: 8, address: DISCORD_INVITE, visibility: 'public' }, inLobby ? {} : { channel }).catch((e) => { console.error('discord adopt session', e); return null; });
    if (made) rooms.add(channel);
  }
}

/** An existing voice channel becomes a session's room: an invite into it, and a note that Opus did not make it. */
export async function adoptRoom(env: Env, s: { id: string; startAt: number; endAt: number | null }, channel: string): Promise<string | null> {
  if (!linkOn(env) || !SNOWFLAKE.test(channel)) return null;
  try {
    const until = roomUntil(s.startAt, s.endAt);
    await env.WAITLIST.put(`dc:room:${s.id}`, JSON.stringify({ channel, until, seen: now(), joined: true, own: false } satisfies Room), { metadata: { channel, until } });
    roomsMemo = null;
    const ir = await discordFetch(`${API}/channels/${channel}/invites`, { method: 'POST', headers: bot(env), body: JSON.stringify({ max_age: 0, max_uses: 0, unique: true }), signal: AbortSignal.timeout(6000) });
    return ir.ok ? inviteUrl(((await ir.json()) as { code?: string }).code) : null;
  } catch (e) { console.error('discord adopt room', e); return null; }
}

/** The voice channels Opus made for its own sessions, so the same room is never listed twice as a live session. */
let roomsMemo: { at: number; set: Set<string> } | null = null;
export async function roomChannels(env: Env): Promise<Set<string>> {
  if (roomsMemo && now() - roomsMemo.at < 120_000) return roomsMemo.set;
  const { keys } = await env.WAITLIST.list<{ channel?: string }>({ prefix: 'dc:room:', limit: 200 }).catch(() => ({ keys: [] as { metadata?: { channel?: string } }[] }));
  const lobby = await lobbyChannel(env).catch(() => null);
  roomsMemo = { at: now(), set: new Set([...keys.map((k) => k.metadata?.channel ?? ''), lobby ?? ''].filter(Boolean)) };
  return roomsMemo.set;
}

/**
 * The host locks or unlocks the call from Opus (Bogo 2026-12-04: "control the call from the Opus app"). One bot can't
 * run another bot's commands, so the Opus bot changes the voice channel itself: locked = everyone is denied Connect,
 * and the host and the people accepted (those with Discord connected) are each allowed. People already in the call
 * stay. The channel's other permissions are kept as they were. Needs the bot's Manage Roles in the server (Discord's
 * name for changing a channel's permissions) and a role above the people it lets in is not required.
 */
const CONNECT = 1n << 20n;
const putRoom = (env: Env, sessionId: string, room: Room) => env.WAITLIST.put(`dc:room:${sessionId}`, JSON.stringify(room), { metadata: { channel: room.channel, until: room.until } });
const allowIn = (env: Env, channel: string, discordId: string) => discordFetch(`${API}/channels/${channel}/permissions/${discordId}`, {
  method: 'PUT', headers: { ...bot(env), 'x-audit-log-reason': 'Opus session' }, signal: AbortSignal.timeout(5000), body: JSON.stringify({ type: 1, allow: String(CONNECT), deny: '0' }),
}).then((r) => r.ok || r.status === 204).catch(() => false);

/** Does this session have a call the host can lock, and is it locked? Null when there is no room. */
export async function roomLock(env: Env, sessionId: string): Promise<{ locked: boolean } | null> {
  if (!linkOn(env)) return null;
  const room = await env.WAITLIST.get<Room>(`dc:room:${sessionId}`, 'json').catch(() => null);
  return room ? { locked: !!room.locked } : null;
}

export async function setRoomLock(env: Env, user: SessionUser, sessionId: string, on: boolean) {
  if (!linkOn(env)) throw new HttpError(503, 'Discord isn’t set up here yet.');
  const ses = await env.DB.prepare('SELECT host_user_id, status FROM open_sessions WHERE id = ?').bind(str(sessionId, 40)).first<{ host_user_id: string; status: string }>();
  if (!ses || ses.host_user_id !== user.id) throw new HttpError(403, 'Only the host can do that.');
  const room = await env.WAITLIST.get<Room>(`dc:room:${sessionId}`, 'json').catch(() => null);
  if (!room || ses.status !== 'open') throw new HttpError(400, 'This session has no call to lock.');
  await limit(env.DB, `discord-lock:${user.id}`, 30, 3_600_000);
  const guild = guildId(env);
  // Keep whatever the channel already allows or denies everyone; only the Connect bit changes.
  const cr = await discordFetch(`${API}/channels/${room.channel}`, { headers: bot(env), signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!cr?.ok) throw new HttpError(502, 'Discord didn’t answer. Try again.');
  const ows = ((await cr.json()) as { permission_overwrites?: { id: string; type: number; allow: string; deny: string }[] }).permission_overwrites ?? [];
  const every = ows.find((o) => o.id === guild);
  let allow = BigInt(every?.allow ?? '0'), deny = BigInt(every?.deny ?? '0');
  const let_: string[] = [];
  if (on) {
    // The people in the session first, so nobody who belongs is shut out for a moment.
    const { results } = await env.DB.prepare("SELECT user_id FROM open_session_joins WHERE session_id = ? AND status = 'accepted' LIMIT 25").bind(sessionId).all<{ user_id: string }>();
    for (const uid of [ses.host_user_id, ...results.map((r) => r.user_id)]) {
      const d = await myDiscord(env, uid);
      if (d && (await allowIn(env, room.channel, d.id))) let_.push(d.id);
    }
    // The bot keeps Connect for itself: Discord only lets a bot change a permission it holds, so without this it could not unlock.
    if (SNOWFLAKE.test(env.DISCORD_CLIENT_ID ?? '')) await allowIn(env, room.channel, env.DISCORD_CLIENT_ID!);
    allow &= ~CONNECT; deny |= CONNECT;
  } else deny &= ~CONNECT;
  const pr = await discordFetch(`${API}/channels/${room.channel}/permissions/${guild}`, {
    method: 'PUT', headers: { ...bot(env), 'x-audit-log-reason': on ? 'Opus session locked' : 'Opus session unlocked' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({ type: 0, allow: String(allow), deny: String(deny) }),
  }).catch(() => null);
  if (!pr || !(pr.ok || pr.status === 204)) {
    console.error('discord lock', pr?.status);
    throw new HttpError(502, pr?.status === 403 ? 'The Opus bot isn’t allowed to change this channel in Discord.' : 'Discord didn’t answer. Try again.');
  }
  await putRoom(env, sessionId, { ...room, locked: on, let: on ? let_ : [] });
  await audit(env.DB, user.id, on ? 'open_session.lock' : 'open_session.unlock', { id: sessionId });
  return { ok: true as const, locked: on };
}

/** Someone accepted after the call was locked is let in the first time they open the session's page. */
export async function admitToRoom(env: Env, sessionId: string, userId: string) {
  const room = await env.WAITLIST.get<Room>(`dc:room:${sessionId}`, 'json').catch(() => null);
  if (!room?.locked) return;
  const d = await myDiscord(env, userId);
  if (!d || room.let?.includes(d.id)) return;
  if (await allowIn(env, room.channel, d.id)) await putRoom(env, sessionId, { ...room, let: [...(room.let ?? []), d.id].slice(-60) });
}

/**
 * Who is in a session's call, for its page (Bogo 2026-12-04: "show the members in the discord call on Opus site too,
 * and then actions you can do with them"). Two honest sources, no always-open connection:
 *  - members: the host and accepted people who connected Discord, asked about one by one with the bot (certain, and
 *    they are Opus profiles, so the page can link them and the host can act on them);
 *  - others: anyone else in that channel, by the name Discord's public widget shows (needs the server's Widget on;
 *    no id comes with it, so nothing can be done to them from Opus).
 * Remembered 15 seconds per session so a page that asks again every few seconds stays cheap.
 */
export interface CallPeople { members: { userId: string; handle: string; name: string; photo: string | null; host: boolean }[]; others: string[] }
const callMemo = new Map<string, { at: number; v: CallPeople }>();
export async function callPeople(env: Env, sessionId: string): Promise<CallPeople | null> {
  if (!linkOn(env)) return null;
  const hit = callMemo.get(sessionId);
  if (hit && now() - hit.at < 15_000) return hit.v;
  const room = await env.WAITLIST.get<Room>(`dc:room:${sessionId}`, 'json').catch(() => null);
  if (!room) return null;
  const ses = await env.DB.prepare("SELECT host_user_id, start_at, status FROM open_sessions WHERE id = ?").bind(sessionId).first<{ host_user_id: string; start_at: number; status: string }>();
  if (!ses || ses.status !== 'open' || ses.start_at > now()) return null;
  const { results } = await env.DB.prepare("SELECT user_id FROM open_session_joins WHERE session_id = ? AND status = 'accepted' LIMIT 12").bind(sessionId).all<{ user_id: string }>();
  const inCall: string[] = [], names = new Set<string>();
  // Asked together, not one after another: a slow Discord costs one timeout, not one per person.
  await Promise.all([ses.host_user_id, ...results.map((r) => r.user_id)].map(async (uid) => {
    const d = await myDiscord(env, uid);
    if (!d) return;
    const r = await discordFetch(`${API}/guilds/${guildId(env)}/voice-states/${d.id}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
    const at = r?.ok ? String(((await r.json().catch(() => ({}))) as { channel_id?: string | null }).channel_id ?? '') : '';
    if (at === room.channel) { inCall.push(uid); names.add(d.name.trim().toLowerCase()); }
  }));
  inCall.sort((a, b) => Number(b === ses.host_user_id) - Number(a === ses.host_user_id));
  const members: CallPeople['members'] = [];
  for (const uid of inCall) {
    const p = await env.DB.prepare("SELECT handle, display_name, photo_key FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(uid).first<{ handle: string; display_name: string; photo_key: string | null }>();
    if (p) members.push({ userId: uid, handle: p.handle, name: p.display_name, photo: mediaUrl(p.photo_key), host: uid === ses.host_user_id });
  }
  let others: string[] = [];
  try {
    const wr = await discordFetch(`https://discord.com/api/guilds/${guildId(env)}/widget.json`, { signal: AbortSignal.timeout(4000) });
    const w = wr.ok ? ((await wr.json()) as { members?: { username?: string; channel_id?: string | null }[] }) : null;
    const seen = (w?.members ?? []).filter((m) => m && m.channel_id === room.channel).map((m) => String(m.username ?? '').trim().slice(0, 40)).filter(Boolean);
    // The widget also lists the members found above; one of each is left out by name, as far as the names match.
    const left = new Set(names);
    others = seen.filter((n) => !left.delete(n.toLowerCase())).slice(0, 30);
    if (others.length > Math.max(0, seen.length - members.length)) others = others.slice(0, Math.max(0, seen.length - members.length));
  } catch { /* the certain list still shows */ }
  const v = { members, others };
  callMemo.set(sessionId, { at: now(), v });
  if (callMemo.size > 200) callMemo.clear();
  return v;
}

/** The host takes someone out of the call (they can come back unless the call is locked and they aren't in the session). Needs the bot's Move Members. */
export async function removeFromCall(env: Env, user: SessionUser, sessionId: string, targetUserId: unknown) {
  if (!linkOn(env)) throw new HttpError(503, 'Discord isn’t set up here yet.');
  const ses = await env.DB.prepare('SELECT host_user_id FROM open_sessions WHERE id = ?').bind(str(sessionId, 40)).first<{ host_user_id: string }>();
  if (!ses || ses.host_user_id !== user.id) throw new HttpError(403, 'Only the host can do that.');
  const target = str(targetUserId, 60);
  if (!target || target === user.id) throw new HttpError(400, 'Choose someone else in the call.');
  const room = await env.WAITLIST.get<Room>(`dc:room:${sessionId}`, 'json').catch(() => null);
  const d = await myDiscord(env, target);
  if (!room || !d) throw new HttpError(400, 'They aren’t in this call.');
  await limit(env.DB, `discord-kick:${user.id}`, 30, 3_600_000);
  // Only out of THIS session's channel: never someone sitting in another call.
  const vr = await discordFetch(`${API}/guilds/${guildId(env)}/voice-states/${d.id}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
  if (!vr?.ok || String(((await vr.json()) as { channel_id?: string | null }).channel_id ?? '') !== room.channel) throw new HttpError(400, 'They aren’t in this call.');
  const r = await discordFetch(`${API}/guilds/${guildId(env)}/members/${d.id}`, { method: 'PATCH', headers: { ...bot(env), 'x-audit-log-reason': 'Opus session host' }, signal: AbortSignal.timeout(5000), body: JSON.stringify({ channel_id: null }) }).catch(() => null);
  if (!r?.ok) { console.error('discord remove', r?.status); throw new HttpError(502, r?.status === 403 ? 'The Opus bot isn’t allowed to move people in Discord.' : 'Discord didn’t answer. Try again.'); }
  callMemo.delete(sessionId);
  await audit(env.DB, user.id, 'open_session.remove_from_call', { id: sessionId });
  return { ok: true as const };
}

/**
 * The Lobby (Bogo 2026-12-06: "a lobby ... the bot drags you out of that into your new VC with your new session").
 * One voice channel called "Lobby" in the Opus Discord, under the Sessions category. Discord only lets a bot MOVE
 * someone who is already connected to voice, so the Lobby is where people wait:
 *  - someone sitting in it who starts a session on Opus is moved into their new channel, no tap in Discord;
 *  - someone sitting in it who taps Join on a session's page is moved into that session's call;
 *  - a connected member who joins it straight from Discord gets a session made and is moved into it at the next
 *    check (the five-minute sweep until the always-open connection exists).
 * Needs the bot's Move Members. DISCORD_LOBBY_CHANNEL_ID names the channel; else one called "Lobby" is found, or
 * made once when a session is started (`make`), and remembered in KV `dc:lobby`.
 */
const LOBBY_KEY = 'dc:lobby', LOBBY_NAME = 'Lobby';
export async function lobbyChannel(env: Env, make = false): Promise<string | null> {
  if (!linkOn(env)) return null;
  if (SNOWFLAKE.test(env.DISCORD_LOBBY_CHANNEL_ID ?? '')) return env.DISCORD_LOBBY_CHANNEL_ID!;
  try {
    const saved = await env.WAITLIST.get(LOBBY_KEY);
    if (saved && SNOWFLAKE.test(saved)) return saved;
    if (!make) return null;
    const lr = await discordFetch(`${API}/guilds/${guildId(env)}/channels`, { headers: bot(env), signal: AbortSignal.timeout(6000) });
    if (!lr.ok) return null;
    const all = (await lr.json()) as { id?: string; type?: number; name?: string }[];
    let id = String(all.find((c) => c.type === VOICE && (c.name ?? '').trim().toLowerCase() === LOBBY_NAME.toLowerCase())?.id ?? '');
    if (!SNOWFLAKE.test(id)) {
      const parent = await sessionsCategory(env);
      const cr = await discordFetch(`${API}/guilds/${guildId(env)}/channels`, { method: 'POST', headers: { ...bot(env), 'x-audit-log-reason': 'Opus sessions lobby' }, signal: AbortSignal.timeout(6000), body: JSON.stringify({ name: LOBBY_NAME, type: VOICE, position: 0, ...(parent ? { parent_id: parent } : {}) }) });
      id = cr.ok ? String(((await cr.json()) as { id?: string }).id ?? '') : '';
    }
    if (!SNOWFLAKE.test(id)) return null;
    await env.WAITLIST.put(LOBBY_KEY, id);
    return id;
  } catch (e) { console.error('discord lobby', e); return null; }
}

/** The voice channel a Discord member is in right now, or null. */
async function voiceOf(env: Env, discordId: string): Promise<string | null> {
  const r = await discordFetch(`${API}/guilds/${guildId(env)}/voice-states/${discordId}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
  const c = r?.ok ? String(((await r.json()) as { channel_id?: string | null }).channel_id ?? '') : '';
  return SNOWFLAKE.test(c) ? c : null;
}

/**
 * Move a member from where they are waiting into a session's call. 'in' = already there, 'moved' = the bot moved
 * them, 'no' = they aren't in voice (or not in the Lobby when `lobbyOnly`), so nothing was done. Never pulls anyone
 * out of another call unless they just started this session themselves.
 */
export async function pullIntoRoom(env: Env, sessionId: string, userId: string, lobbyOnly = true): Promise<'in' | 'moved' | 'no'> {
  if (!linkOn(env)) return 'no';
  const room = await env.WAITLIST.get<Room>(`dc:room:${sessionId}`, 'json').catch(() => null);
  const d = room ? await myDiscord(env, userId) : null;
  if (!room || !d) return 'no';
  const at = await voiceOf(env, d.id);
  if (!at) return 'no';
  if (at === room.channel) return 'in';
  if (lobbyOnly && at !== (await lobbyChannel(env))) return 'no';
  if (room.locked && !room.let?.includes(d.id)) await allowIn(env, room.channel, d.id);
  const r = await discordFetch(`${API}/guilds/${guildId(env)}/members/${d.id}`, { method: 'PATCH', headers: { ...bot(env), 'x-audit-log-reason': 'Opus session' }, signal: AbortSignal.timeout(5000), body: JSON.stringify({ channel_id: room.channel }) }).catch(() => null);
  if (!r?.ok) { console.error('discord move', r?.status); return 'no'; }
  callMemo.delete(sessionId);
  return 'moved';
}

/** A session's host or an accepted member asks to be brought in from the Lobby (the session page asks after Join). */
export async function pullMe(env: Env, user: SessionUser, sessionId: string) {
  const id = str(sessionId, 40);
  const row = await env.DB.prepare("SELECT s.host_user_id, s.status, s.start_at, (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?2 AND j.status = 'accepted') AS inside FROM open_sessions s WHERE s.id = ?1")
    .bind(id, user.id).first<{ host_user_id: string; status: string; start_at: number; inside: number | null }>();
  if (!row || row.status !== 'open' || row.start_at > now() || (row.host_user_id !== user.id && !row.inside)) return { state: 'no' as const };
  return { state: await pullIntoRoom(env, id, user.id) };
}
