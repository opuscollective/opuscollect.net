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
 * never stored. `discord_links` (migration 0056) is the rule that one Discord has one Opus account. A session's channel
 * is a row in `session_rooms` (rooms.ts), with its removal time.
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
import { BOT_NEEDS, andList, botExtrasMissing, botMissing, botPermissions, discordProblem, voiceFlags } from '@/lib/session-room';
import type { SessionUser } from './session';
import { gatewayLook, gatewayOn, tellGateway, wantGateway } from './gateway';
import type { ChannelFact } from '@/lib/discord-gateway';
import { addRoom, changeRoom, dropRoom, openRooms, readRoom, sharedReady } from './rooms';

const API = 'https://discord.com/api/v10';
const SNOWFLAKE = /^\d{5,25}$/;
const VOICE = 2;

/** The Opus server's id as saved on the Worker, forgiving a stray space, line break or quotes around it. */
export const guildId = (env: Env) => (env.DISCORD_VOICE_GUILD_ID ?? '').replace(/[\s"'`]/g, '') || OPUS_DISCORD_GUILD_ID;
export const linkOn = (env: Env) => discordOn(env) && SNOWFLAKE.test(guildId(env));
/**
 * Whether Discord is configured here, for the layout: every Discord entry point (the rail, the drawer, Settings, the
 * Sessions panel) is drawn only when this is true, so no button leads to a dead end. False on a prerendered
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
  if (!linkOn(env)) throw new HttpError(503, 'Connecting Discord isn’t available right now.');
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
/**
 * The Opus account that holds this Discord account, if any. `discord_links` alone decides once migration 0056 is there;
 * before it, KV does, where one left behind by a deleted account holds nothing.
 */
export async function holderOf(env: Env, discordId: string): Promise<string | null> {
  if (await sharedReady(env.DB)) {
    await import('./session-sync').then((m) => m.fillLinks(env));
    return (await env.DB.prepare('SELECT user_id FROM discord_links WHERE discord_id = ?').bind(discordId).first<{ user_id: string }>())?.user_id ?? null;
  }
  const kv = await env.WAITLIST.get(`dc:d:${discordId}`);
  return kv && (await env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(kv).first()) ? kv : null;
}
/**
 * Take this Discord account for this Opus account, or refuse. The database allows one row per Discord and one per
 * account, so two people claiming the same Discord at the same moment cannot both get it.
 */
async function claimDiscord(env: Env, userId: string, id: string) {
  const taken = () => new HttpError(409, 'That Discord account is already connected to another Opus member.');
  const holder = await holderOf(env, id);
  if (holder && holder !== userId) throw taken();
  if (!(await sharedReady(env.DB))) return;
  const t = now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM discord_links WHERE user_id = ?1 AND discord_id != ?2 AND NOT EXISTS (SELECT 1 FROM discord_links WHERE discord_id = ?2 AND user_id != ?1)').bind(userId, id),
    env.DB.prepare('INSERT INTO discord_links (discord_id, user_id, linked_at) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING').bind(id, userId, t),
  ]);
  if ((await env.DB.prepare('SELECT user_id FROM discord_links WHERE discord_id = ?').bind(id).first<{ user_id: string }>())?.user_id !== userId) throw taken();
}
/** One Discord per Opus account and the other way round, plus the list the voice check walks (`dc:all`). */
async function saveLink(env: Env, userId: string, who: Who) {
  const id = String(who.id), name = String(who.global_name || who.username || 'Discord').slice(0, 60);
  await claimDiscord(env, userId, id);
  const before = await myDiscord(env, userId);
  if (before && before.id !== id) { await import('./discord-ecosystem').then((m) => m.rememberDiscord(env, before.id, userId)); await env.WAITLIST.delete(`dc:d:${before.id}`); await env.WAITLIST.delete('dc:card:' + userId); await roles((m) => m.clearMember(env, before.id)); }
  // A different Discord starts with automatic status off. The same one (every Continue with Discord comes through here) keeps the choice.
  if (before && before.id !== id) await import('./studio.ts').then((m) => m.forgetStudio(env, userId)).catch(() => undefined);
  await env.WAITLIST.put(`dc:u:${userId}`, JSON.stringify({ id, name, at: now(), avatar: who.avatar ?? null, ...(before?.auto === false ? { auto: false } : {}) } satisfies MyDiscord));
  await env.WAITLIST.put(`dc:d:${id}`, userId);
  await import('./discord-ecosystem').then((m) => m.endDoorInvites(env, userId, id)).catch((e) => console.error('door invites', e));
  const all = withoutMember(await linked(env), userId);
  all.push([userId, id]);
  await env.WAITLIST.put(ALL_KEY, JSON.stringify(all));
  // Sessions this Discord account was in before it had an Opus account become part of their own, private history.
  await import('./session-sync').then((m) => m.claimHistory(env, userId, id)).catch((e) => console.error('session history', e));
}
/** Roles in the server follow the link (src/server/discord-ecosystem.ts; does nothing while role sync is off). Never stops what called it, and never holds it up for more than a second and a half: the timer finishes what is left. */
export const roles = (f: (m: typeof import('./discord-ecosystem')) => Promise<unknown>): Promise<unknown> => Promise.race([import('./discord-ecosystem').then(f).catch((e) => console.error('discord roles', e)), new Promise((r) => setTimeout(r, 1500))]);
export const linkedMembers = (env: Env) => linked(env);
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
  if (!linkOn(env)) throw new HttpError(503, 'Connecting Discord isn’t available right now.');
  const key = `discord:lstate:${str(state, 80)}`;
  const held = state ? await env.WAITLIST.get<{ u?: string; next: string }>(key, 'json') : null;
  if (!held || held.u !== user.id) throw new HttpError(400, 'That link expired. Tap Connect again.');
  await env.WAITLIST.delete(key);
  if (!user.emailConfirmed) throw new HttpError(403, 'Confirm your email first, then connect Discord.');
  const { token, who } = await exchange(env, code, origin);
  const id = String(who.id);
  const owner = await holderOf(env, id);
  if (linkTaken(owner, true, user.id)) throw new HttpError(409, 'That Discord account is already connected to another Opus member.');
  await addToServer(env, id, token);
  await saveLink(env, user.id, who);
  await roles((m) => m.syncMember(env, user.id));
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
/** The member's switch: the Opus bot may show their profile, Verified and a role for what they do in the server. Off by default. */
export async function setCard(env: Env, user: SessionUser, on: boolean) {
  const mine = await myDiscord(env, user.id);
  if (!mine) throw new HttpError(400, 'Connect your Discord first.');
  if (on) await env.WAITLIST.put('dc:card:' + user.id, '1'); else await env.WAITLIST.delete('dc:card:' + user.id);
  await roles((m) => m.syncMember(env, user.id, on));
  return { ok: true as const, card: on };
}

/**
 * Continue with Discord (Bogo 2026-12-04: "create an Opus account through Discord", every entry point as easy as
 * possible). The same consent screen and the same return address as connecting, plus the member's email.
 * `browser` is a random value also kept in a cookie, so the answer only counts in the browser that asked.
 */
export async function loginUrl(env: Env, origin: string, next: unknown, browser: string, ip: string, consent = false): Promise<string> {
  if (!linkOn(env)) throw new HttpError(503, 'Discord sign-in isn’t available right now.');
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
  if (!linkOn(env)) throw new HttpError(503, 'Discord sign-in isn’t available right now.');
  const key = `discord:lstate:${str(state, 80)}`;
  const held = state ? await env.WAITLIST.get<{ login?: string; next: string; ok?: boolean }>(key, 'json') : null;
  if (!held?.login || !browser || held.login !== browser) throw new HttpError(400, 'That link expired. Try again.');
  await env.WAITLIST.delete(key);
  const { token, who } = await exchange(env, code, origin);
  const id = String(who.id), db = env.DB, t = now();
  let userId = await holderOf(env, id), created = false;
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
  await roles((m) => m.syncMember(env, userId!));
  await promoteIfAdmin(env, userId);
  await audit(db, userId, 'account.signed_in', { via: 'discord' });
  return { userId, next: held.next, created };
}

const dropLink = async (env: Env, userId: string) => { if (await sharedReady(env.DB)) await env.DB.prepare('DELETE FROM discord_links WHERE user_id = ?').bind(userId).run(); };
/** An account is being deleted: take them out of the list the voice sweep walks (their other Discord keys are removed by the caller). */
export async function forgetMember(env: Env, userId: string) {
  const all = await linked(env);
  const rest = withoutMember(all, userId);
  if (rest.length !== all.length) await env.WAITLIST.put(ALL_KEY, JSON.stringify(rest));
  await import('./session-sync').then((m) => m.forgetPeople(env, userId)).catch((e) => console.error('forget sessions', e));
  await dropLink(env, userId);
  const mine = await myDiscord(env, userId);
  if (mine) await roles((m) => m.clearMember(env, mine.id));
  await import('./discord-ecosystem').then((m) => m.forgetDiscords(env, userId)).catch((e) => console.error('forget discords', e));
}

export const cardOn = async (env: Env, userId: string) => (await env.WAITLIST.get('dc:card:' + userId)) !== null;

/** Forget the member's Discord here. They stay in the server; leaving it is theirs to do in Discord. */
export async function unlink(env: Env, user: SessionUser) {
  const mine = await myDiscord(env, user.id);
  if (mine) {
    await import('./discord-ecosystem').then((m) => m.rememberDiscord(env, mine.id, user.id)); 
    await dropLink(env, user.id);
    await env.WAITLIST.delete(`dc:d:${mine.id}`); await env.WAITLIST.delete(`dc:u:${user.id}`); await env.WAITLIST.delete('dc:card:' + user.id);
    await env.WAITLIST.put(ALL_KEY, JSON.stringify(withoutMember(await linked(env), user.id)));
    await import('./studio.ts').then((m) => m.forgetStudio(env, user.id)).catch(() => undefined);
    await roles((m) => m.clearMember(env, mine.id));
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

export interface Room { channel: string; until: number; /** Last time someone from the session was seen in the channel (or when it was made). */ seen?: number; /** Someone from the session has been in the call. */ joined?: boolean; /** The host locked the call: only people in the session can connect. */ locked?: boolean; /** Discord ids let into a locked call. */ let?: string[]; /** false = a channel the member was already in (not made by Opus): never removed. */ own?: boolean; /** When the session starts: the listener is not kept awake for a room that is still days away. */ from?: number; /** Invite only: the channel is hidden from the rest of the server, always. */ priv?: boolean; /** The channel could not be hidden, so it carries a plain name instead of the session's. */ plain?: boolean; /** Discord ids the host removed: they can't come back in unless let in again. */ out?: string[]; /** Discord ids the host muted. */ mute?: string[]; /** When Opus last locked or unlocked it: a look at Discord from before then says nothing about the lock. */ setAt?: number; /** Made in Discord inside a category that holds Sessions: its host runs it from Opus like any other, and Opus never deletes it. */ run?: boolean; /** The lock on it was set in Discord, not from Opus. */ hand?: boolean; /** Someone hid it from the server in Discord: until it is shown again it is invite only here. */ hid?: boolean; /** Since when nobody has been in it (none while someone is). */ empty?: number; /** A channel Opus did not make: its permissions as they were before Opus touched them, put back when the Session is over. */ prior?: Overwrite[] }
export interface Overwrite { id: string; type: number; allow: string; deny: string }
/** Work that may finish after the answer is sent (the Worker's waitUntil). Without one it is simply not awaited. */
export type Later = (p: Promise<unknown>) => void;
export const noLater: Later = (p) => { void p.catch(() => undefined); };
export const getRoom = (env: Env, sessionId: string) => readRoom(env, sessionId).catch((e) => { console.error('room', e); return null; });
/** Whether the host runs this room from Opus: one Opus made, or one started in Discord inside the categories that hold Sessions. */
export const runs = (r: Room | null | undefined) => !!r && (r.own !== false || !!r.run);
/** The address of a channel for someone already in the server: works before an invite exists, in the app and in a browser. */
export const channelUrl = (env: Env, channel: string) => `https://discord.com/channels/${guildId(env)}/${channel}`;
/**
 * A voice channel for one session. Null when Discord refuses (the caller falls back to the server's ordinary
 * invite), so opening a session never fails because of Discord.
 *
 * One request is waited for: making the channel, with its size and (for an invite-only session) its access already in
 * it, so a private room is never visible to the rest of the server, not even for a moment. The invite link is made
 * afterwards (`later`) and handed to `onInvite`; until then the channel's own address does the same job for anyone
 * in the Opus server, which everyone joining has to be.
 */
export async function openRoom(env: Env, s: { id: string; title: string; startAt: number; endAt: number | null; spots: number; priv?: boolean; /** Everyone sees it, and the host decides who comes in. */ ask?: boolean; hostId?: string }, later: Later = noLater, onInvite?: (url: string) => Promise<unknown>): Promise<string | null> {
  if (!linkOn(env)) return null;
  try {
    const reason = { 'x-audit-log-reason': 'Opus session' };
    const [parent0, me, host] = await Promise.all([sessionsCategory(env), s.priv || s.ask ? botUserId(env) : null, (s.priv || s.ask) && s.hostId ? myDiscord(env, s.hostId) : null]);
    const both = String(CONNECT | VIEW);
    let access = (s.priv || s.ask) && me ? [{ id: guildId(env), type: 0, allow: '0', deny: s.priv ? both : String(CONNECT) }, { id: me, type: 1, allow: both, deny: '0' }, ...(host ? [{ id: host.id, type: 1, allow: both, deny: '0' }] : [])] : null;
    let plain = !!s.priv && !access;
    // Session channels sit together under one "Sessions" category (Bogo 2026-12-03: not loose at the top of the server),
    // sized for the host plus the session's spots.
    const make = (parent: string | null) => discordFetch(`${API}/guilds/${guildId(env)}/channels`, {
      method: 'POST', headers: { ...bot(env), ...reason }, signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ name: plain ? 'Private Session' : roomName(s.title), type: VOICE, user_limit: Math.min(99, Math.max(2, s.spots + 1)), ...(parent ? { parent_id: parent } : {}), ...(access ? { permission_overwrites: access } : {}) }),
    });
    let cr = await make(parent0);
    // The bot may not set access (no Manage Roles): the room is still made, under a name that says nothing.
    if (cr.status === 403 && access) { access = null; plain = !!s.priv; cr = await make(parent0); }
    // The remembered category was deleted in Discord: find or make it again, once.
    if (cr.status === 400 && !SNOWFLAKE.test(env.DISCORD_SESSIONS_CATEGORY_ID ?? '')) { await env.WAITLIST.delete(CAT_KEY); cr = await make(await sessionsCategory(env)); }
    const channel = cr.ok ? String(((await cr.json()) as { id?: string }).id ?? '') : '';
    if (!SNOWFLAKE.test(channel)) { console.error('discord room', cr.status); return null; }
    const note: Room = { channel, until: roomUntil(s.startAt, s.endAt), seen: Math.max(now(), s.startAt), from: s.startAt, ...(access ? { ...(s.priv ? { priv: true } : { locked: true, setAt: now() }), let: host ? [host.id] : [] } : {}), ...(plain ? { plain: true } : {}) };
    // A channel nothing remembers would stay in the server for good.
    try { await putRoom(env, s.id, note); } catch (e) { later(askDiscord(env, 'DELETE', `/channels/${channel}`)); throw e; }
    if (s.startAt <= now() + 300_000) later(wantGateway(env, guildId(env)));
    later((async () => {
      const ir = await discordFetch(`${API}/channels/${channel}/invites`, { method: 'POST', headers: bot(env), body: JSON.stringify({ max_age: 0, max_uses: 0, unique: true }), signal: AbortSignal.timeout(6000) }).catch(() => null);
      const url = ir?.ok ? inviteUrl(((await ir.json()) as { code?: string }).code) : null;
      if (url) await onInvite?.(url); else console.error('discord invite', ir?.status ?? 0);
    })());
    return channelUrl(env, channel);
  } catch (e) { console.error('discord room', e); return null; }
}

/** The Discord app's own address for a session's voice channel (opens the app on that channel, no browser invite page). Null when it has none. */
export async function roomAppLink(env: Env, sessionId: string): Promise<string | null> {
  const room = await getRoom(env, sessionId);
  return room && SNOWFLAKE.test(room.channel) ? `discord://-/channels/${guildId(env)}/${room.channel}` : null;
}

/**
 * The Session is over: its voice channel goes (or, for a channel Opus did not make, everything Opus changed on it is
 * put back). False = Discord did not confirm it; the note stays and the sweep tries again.
 */
export async function closeRoom(env: Env, sessionId: string, /** The host ended it: a room Opus did not make is emptied, and the bot that made it takes it away as it always does. */ kick = false): Promise<boolean> {
  const room = await getRoom(env, sessionId);
  if (!room) return true;
  // A mute given from Opus is lifted before the room goes: Discord's mute follows a person into every other call.
  // Someone who isn't in voice at this moment can't be unmuted, so theirs is written down and lifted when they are.
  if (room.mute?.length) {
    const left = (await Promise.all(room.mute.map(async (d) => ((await liftMute(env, d)) ? null : d)))).filter((d): d is string => !!d);
    if (left.length) await oweMutes(env, left);
  }
  if (kick && room.run) {
    const look = await gatewayLook(env, guildId(env), room.channel).catch(() => null);
    await Promise.all((look?.people ?? []).map((p) => disconnect(env, p.id, 'Opus session over')));
  }
  const done = room.own === false ? await putBack(env, room)
    : await askDiscord(env, 'DELETE', `/channels/${room.channel}`).then((r) => !!r && (r.ok || r.status === 404));
  if (done) { await dropRoom(env, sessionId); callMemo.delete(sessionId); lockedMemo = null; }
  else if (room.mute?.length) await patchRoom(env, sessionId, () => ({ mute: [] }));
  return done;
}
/** Before Opus changes who may enter a channel it did not make, what stood there is remembered. */
async function rememberPrior(env: Env, sessionId: string, room: Room, ows?: Overwrite[]): Promise<boolean> {
  if (room.own !== false || room.prior) return true;
  if (!ows) {
    const r = await askDiscord(env, 'GET', `/channels/${room.channel}`);
    if (!r?.ok) return false;
    ows = ((await r.json()) as { permission_overwrites?: Overwrite[] }).permission_overwrites ?? [];
  }
  const prior = ows.map((o) => ({ id: String(o.id), type: Number(o.type), allow: String(o.allow), deny: String(o.deny) }));
  return !!(await patchRoom(env, sessionId, () => ({ prior })));
}
async function putBack(env: Env, room: Room): Promise<boolean> {
  if (!room.prior) return true;
  const r = await askDiscord(env, 'GET', `/channels/${room.channel}`);
  if (r?.status === 404) return true;
  if (!r?.ok) return false;
  const is = ((await r.json()) as { permission_overwrites?: Overwrite[] }).permission_overwrites ?? [];
  // Only what Opus touched goes back: everyone, the bot, and the people let in or kept out. Anything else a moderator set meanwhile stays.
  // Everyone's own rule goes back only while it still stands as Opus left it.
  const every = is.find((o) => o.id === guildId(env)), asLeft = !room.hand && !!(BigInt(every?.deny ?? '0') & CONNECT) === !!room.locked;
  const ours = new Set([...(asLeft ? [guildId(env)] : []), (await botUserId(env)) ?? '', ...(room.let ?? []), ...(room.out ?? [])]);
  const permission_overwrites = [...is.filter((o) => !ours.has(o.id)), ...room.prior.filter((o) => ours.has(o.id))];
  const w = await askDiscord(env, 'PATCH', `/channels/${room.channel}`, { permission_overwrites }, 'Opus session over');
  return !!w && (w.ok || w.status === 404);
}

/** An empty room goes after this long with nobody from the session in it (Bogo 2026-12-03: empty rooms should go away). */
const EMPTY_MS = 15 * 60_000;
const HOUR_MS = 3_600_000, LONGEST_MS = 12 * HOUR_MS;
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
  const open = await openRooms(env), shared = await sharedReady(env.DB);
  // A room is live: the listener stays connected until the next pass (it sleeps by itself when none is).
  if (open.some((k) => k.until >= t && (k.from ?? 0) <= t + 300_000)) await wantGateway(env, guildId(env));
  let n = 0;
  for (const { id, until, channel } of open) {
    if (n >= 10) break;
    const seenThere = shared ? await gatewayLook(env, guildId(env), channel).catch(() => null) : null;
    if (until < t && !seenThere?.people.length) { n++; if (shared) await import('./session-sync').then((m) => m.endShared(env, id, t)); else await closeRoom(env, id); continue; }
    const room = await getRoom(env, id);
    if (!room) continue;
    // Started in Discord by someone without an Opus account: the listener's picture keeps it (session-sync.ts), and its time runs out when nothing does.
    if (shared && (await env.DB.prepare('SELECT 1 FROM discord_sessions WHERE id = ? AND ended_at IS NULL').bind(id).first())) continue;
    n++;
    const ses = await env.DB.prepare('SELECT status, start_at, end_at FROM open_sessions WHERE id = ?').bind(id).first<{ status: string; start_at: number; end_at: number | null }>().catch(() => undefined);
    if (ses === undefined) continue;
    // Ended or canceled on Opus, but Discord didn't confirm the room's end at the time: now.
    if (!ses || ses.status !== 'open' || (ses.end_at != null && ses.end_at <= t)) {
      // Twelve hours is the longest a Session runs, people in it or not (LONGEST_MS).
      // Its time ran out while Discord wasn't giving a clear answer: people seen there lately may still be talking.
      const talking = ses?.status === 'open' && ses.end_at! > t - HOUR_MS && t - (room.seen ?? 0) < HOUR_MS;
      if (talking && (await roomState(env, id, room.channel).catch(() => 'unknown' as const)) === 'unknown') continue;
      await closeRoom(env, id); continue;
    }
    // Renamed, resized, locked or removed in Discord itself while nobody was looking at it on Opus.
    const at = now(), look = await gatewayLook(env, guildId(env), room.channel).catch(() => null);
    if (look && (await import('./session-control').then((m) => m.reconcile(env, id, { ...look, at })).catch(() => false)) && look.gone) continue;
    // The listener knows everyone in the call. Without it only the Session's own people can be asked about, so someone from
    // Discord who was last seen there keeps the room standing.
    const state = look?.ch ? (look.people.length ? 'busy' as const : 'empty' as const)
      : await roomState(env, id, room.channel).then(async (x) => (x === 'empty' && shared && (await env.DB.prepare('SELECT 1 FROM session_people WHERE session_id = ?1 AND left_at IS NULL LIMIT 1').bind(id).first()) ? 'unknown' as const : x)).catch(() => 'unknown' as const);
    if (state === 'busy') {
      // A Session lasts as long as people are in its call (at most LONGEST): otherwise it would read as over, and its
      // host would lose every control, while the call goes on.
      const over = ses.end_at ?? ses.start_at + 4 * HOUR_MS;
      if (over > t && over - t < 15 * 60_000 && t - ses.start_at < LONGEST_MS) {
        const end = t + 30 * 60_000;
        await env.DB.prepare("UPDATE open_sessions SET end_at = ?1, updated_at = ?2 WHERE id = ?3 AND status = 'open' AND COALESCE(end_at, start_at + 14400000) > ?2").bind(end, t, id).run().catch(() => undefined);
        await patchRoom(env, id, (r) => ({ until: Math.max(r.until, roomUntil(ses.start_at, end)), seen: t, joined: true }));
      } else if (!room.joined || t - (room.seen ?? 0) > 600_000) await patchRoom(env, id, () => ({ seen: t, joined: true }));
      // Someone muted here has walked into another call: the mute doesn't go with them.
      for (const d of room.mute ?? []) { const at = await voiceOf(env, d); if (at && at !== room.channel && (await liftMute(env, d))) await patchRoom(env, id, (r) => ({ mute: (r.mute ?? []).filter((x) => x !== d) })); }
    }
    // Once people have been in the call and it empties, the session is over at this check (Bogo 2026-12-03); a room
    // nobody has joined yet keeps the EMPTY_MS grace.
    else if (state === 'empty' && ses.start_at <= t && ((room.joined && !(shared && look?.ch)) || t - (room.seen ?? 0) > EMPTY_MS)) {
      await env.DB.prepare("UPDATE open_sessions SET end_at = ?1, updated_at = ?1 WHERE id = ?2 AND status = 'open' AND start_at <= ?1").bind(t, id).run().catch(() => undefined);
      await closeRoom(env, id);
    }
  }
  await releaseOwedMutes(env).catch((e) => console.error('discord mutes', e));
}

/** An existing voice channel becomes a session's room: an invite into it, and a note that Opus did not make it. */
export async function adoptRoom(env: Env, s: { id: string; startAt: number; endAt: number | null }, channel: string, extra: Partial<Room> = {}): Promise<string | null> {
  if (!linkOn(env) || !SNOWFLAKE.test(channel)) return null;
  try {
    const until = roomUntil(s.startAt, s.endAt);
    if (!(await addRoom(env, guildId(env), s.id, { channel, until, seen: now(), joined: true, own: false, ...extra }))) return null;
    roomsMemo = null;
    const ir = await discordFetch(`${API}/channels/${channel}/invites`, { method: 'POST', headers: bot(env), body: JSON.stringify({ max_age: 0, max_uses: 0, unique: true }), signal: AbortSignal.timeout(6000) });
    return ir.ok ? inviteUrl(((await ir.json()) as { code?: string }).code) : null;
  } catch (e) { console.error('discord adopt room', e); return null; }
}

/** The voice channels Opus made for its own sessions, so the same room is never listed twice as a live session. */
let roomsMemo: { at: number; set: Set<string> } | null = null;
export async function roomChannels(env: Env): Promise<Set<string>> {
  if (roomsMemo && now() - roomsMemo.at < 120_000) return roomsMemo.set;
  const open = await openRooms(env).catch(() => []);
  const lobby = await lobbyChannel(env).catch(() => null);
  roomsMemo = { at: now(), set: new Set([...open.map((k) => k.channel), lobby ?? ''].filter(Boolean)) };
  return roomsMemo.set;
}

/**
 * The host locks or unlocks the call from Opus (Bogo 2026-12-04: "control the call from the Opus app"). One bot can't
 * run another bot's commands, so the Opus bot changes the voice channel itself: locked = everyone is denied Connect,
 * and the host and the people accepted (those with Discord connected) are each allowed. People already in the call
 * stay. The channel's other permissions are kept as they were. Needs the bot's Manage Roles in the server (Discord's
 * name for changing a channel's permissions) and a role above the people it lets in is not required.
 */
const CONNECT = 1n << 20n, VIEW = 1n << 10n;
const putRoom = async (env: Env, sessionId: string, room: Room) => { if (!(await addRoom(env, guildId(env), sessionId, room))) throw new Error('room taken'); };
/** Change a room's note from its newest copy, so two changes close together don't undo each other. Nothing happens to a room that is gone. */
export async function patchRoom(env: Env, sessionId: string, change: (r: Room) => Partial<Room>): Promise<Room | null> {
  const next = await changeRoom(env, guildId(env), sessionId, change);
  if (!next) return null;
  callMemo.delete(sessionId); lockedMemo = null;
  return next;
}
const overwrite = (env: Env, channel: string, id: string, body: { type: 0 | 1; allow: string; deny: string }, reason: string) => discordFetch(`${API}/channels/${channel}/permissions/${id}`, {
  method: 'PUT', headers: { ...bot(env), 'x-audit-log-reason': reason }, signal: AbortSignal.timeout(5000), body: JSON.stringify(body),
}).catch(() => null);
const allowIn = (env: Env, channel: string, discordId: string) => overwrite(env, channel, discordId, { type: 1, allow: String(CONNECT | VIEW), deny: '0' }, 'Opus session').then((r) => !!r && (r.ok || r.status === 204));
/** One request to Discord as the Opus bot. Null = no answer. For the host's controls (session-control.ts). */
export const askDiscord = (env: Env, method: string, path: string, body?: unknown, reason?: string) => discordFetch(`${API}${path}`, {
  method, headers: { ...bot(env), ...(reason ? { 'x-audit-log-reason': reason } : {}) }, signal: AbortSignal.timeout(6000), ...(body === undefined ? {} : { body: JSON.stringify(body) }),
}).catch(() => null);
export const errCode = async (r: Response | null) => (r ? ((await r.clone().json().catch(() => ({}))) as { code?: number }).code : undefined);

/** The bot's own Discord user id. Usually the application's id, but not for older apps, so Discord is asked once and it is remembered. */
export async function botUserId(env: Env): Promise<string | null> {
  const saved = await env.WAITLIST.get('dc:bot').catch(() => null);
  if (saved && SNOWFLAKE.test(saved)) return saved;
  const r = await discordFetch(`${API}/users/@me`, { headers: bot(env), signal: AbortSignal.timeout(5000) }).catch(() => null);
  const id = r?.ok ? String(((await r.json().catch(() => ({}))) as { id?: string }).id ?? '') : '';
  if (SNOWFLAKE.test(id)) { await env.WAITLIST.put('dc:bot', id, { expirationTtl: 30 * 86_400 }); return id; }
  return SNOWFLAKE.test(env.DISCORD_CLIENT_ID ?? '') ? env.DISCORD_CLIENT_ID! : null;
}

/**
 * What the Opus bot may do in the Opus Discord, asked from Discord itself (its roles in the server): the list an
 * admin sees on /account/discord, and the reason a refused lock gives. `missing` names the permissions it lacks;
 * null = Discord could not be asked. Remembered for five minutes; `fresh` asks again.
 */
export interface BotCheck { ok: boolean; inServer: boolean; missing: { name: string; why: string }[]; /** Useful permissions it lacks (`BOT_EXTRAS`): only the control named by each stops working. */ extras?: string[] }
let botMemo: { at: number; v: BotCheck } | null = null;
export async function botCheck(env: Env, fresh = false): Promise<BotCheck | null> {
  if (!linkOn(env)) return null;
  if (!fresh && botMemo && now() - botMemo.at < 300_000) return botMemo.v;
  try {
    const id = await botUserId(env), guild = guildId(env);
    if (!id) return null;
    const [mr, rr] = await Promise.all([
      discordFetch(`${API}/guilds/${guild}/members/${id}`, { headers: bot(env), signal: AbortSignal.timeout(5000) }),
      discordFetch(`${API}/guilds/${guild}/roles`, { headers: bot(env), signal: AbortSignal.timeout(5000) }),
    ]);
    let v: BotCheck;
    if (mr.status === 404 || mr.status === 403) v = { ok: false, inServer: false, missing: BOT_NEEDS.map((n) => ({ name: n.name, why: n.why })) };
    else if (!mr.ok || !rr.ok) return null;
    else {
      const perms = botPermissions((await rr.json()) as { id: string; permissions: string }[], ((await mr.json()) as { roles?: string[] }).roles ?? [], guild), lacks = botMissing(perms);
      v = { ok: !lacks.length, inServer: true, missing: BOT_NEEDS.filter((n) => lacks.includes(n.name)).map((n) => ({ name: n.name, why: n.why })), extras: botExtrasMissing(perms) };
    }
    botMemo = { at: now(), v };
    return v;
  } catch { return null; }
}

/** Does this session have a call the host can lock, and is it locked? Null when there is no room. */
export async function roomLock(env: Env, sessionId: string): Promise<{ locked: boolean } | null> {
  if (!linkOn(env)) return null;
  const room = await getRoom(env, sessionId);
  return room ? { locked: !!(room.locked || room.priv) } : null;
}
/** Which sessions' rooms are locked right now, from one listing (for cards and presence). */
let lockedMemo: { at: number; v: Set<string> } | null = null;
export async function lockedRooms(env: Env): Promise<Set<string>> {
  if (!linkOn(env)) return new Set();
  // A KV list is slow and counted: asked at most every 30 seconds per isolate; a lock change here clears it.
  if (lockedMemo && now() - lockedMemo.at < 30_000) return lockedMemo.v;
  const v = await listLocked(env);
  lockedMemo = { at: now(), v };
  return v;
}
async function listLocked(env: Env): Promise<Set<string>> {
  return new Set((await openRooms(env).catch(() => [])).filter((r) => r.locked).map((r) => r.id));
}

/**
 * Lock or unlock. What went wrong before (2026-12-15 audit): a refusal from Discord was reported as "Discord didn't
 * answer" or a bare "not allowed", with nothing to act on; the bot's own id was assumed to be the application's; and
 * the bot's own way back in was not checked before everyone was shut out (a bot locked out of a voice channel can
 * no longer unlock or remove it). Now: the bot secures its own access first and stops if it can't, every refusal is
 * read (Discord's code), a 403 says which server permission the bot lacks, and a room that is gone from Discord is
 * forgotten here instead of failing forever.
 */
export async function setRoomLock(env: Env, user: SessionUser, sessionId: string, on: boolean) {
  if (!linkOn(env)) throw new HttpError(503, 'Discord isn’t set up here yet.');
  const ses = await env.DB.prepare('SELECT host_user_id, status FROM open_sessions WHERE id = ?').bind(str(sessionId, 40)).first<{ host_user_id: string; status: string }>();
  if (!ses || ses.host_user_id !== user.id) throw new HttpError(404, 'That session is not there.');
  const room = await getRoom(env, sessionId);
  if (!room || ses.status !== 'open') throw new HttpError(400, 'This session has no room to lock.');
  // An invite-only Session's room is closed to everyone else from the start and stays that way.
  if (room.priv) { if (on) return { ok: true as const, locked: true }; throw new HttpError(400, 'This Session is invite only, so its room stays closed to everyone else.'); }
  await limit(env.DB, `discord-lock:${user.id}`, 30, 3_600_000);
  const guild = guildId(env);
  const refuse = async (r: Response | null, step: string): Promise<never> => {
    const code = await errCode(r);
    console.error('discord lock', step, r?.status ?? 0, code ?? '');
    if (r && (r.status === 404 || code === 10003)) {
      // The channel was removed in Discord: forget the room so the page stops offering a lock that can't work.
      await closeRoom(env, sessionId).catch(() => undefined); roomsMemo = null;
      throw new HttpError(409, 'This room is no longer in Discord, so there is nothing to lock.');
    }
    if (r && (r.status === 403 || code === 50013 || code === 50001)) {
      const check = await botCheck(env, true).catch(() => null);
      if (check && !check.inServer) throw new HttpError(502, 'The Opus bot isn’t in the Opus Discord server.');
      if (check?.missing.length) throw new HttpError(502, `The Opus bot needs ${andList(check.missing.map((m) => m.name))} in the Opus Discord to ${on ? 'lock' : 'unlock'} rooms.`);
      throw new HttpError(502, 'Discord refused to change this room. The Opus bot’s role may sit below a role this room is limited to.');
    }
    throw new HttpError(502, discordProblem(r?.status ?? 0, code));
  };
  // Keep whatever the channel already allows or denies everyone; only the Connect bit changes.
  const cr = await discordFetch(`${API}/channels/${room.channel}`, { headers: bot(env), signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!cr?.ok) await refuse(cr, 'read');
  const ows = ((await cr!.json()) as { permission_overwrites?: { id: string; type: number; allow: string; deny: string }[] }).permission_overwrites ?? [];
  const every = ows.find((o) => o.id === guild);
  let allow = BigInt(every?.allow ?? '0'), deny = BigInt(every?.deny ?? '0');
  // A channel Opus did not make, closed or opened there by someone else, is theirs to open. Opus only undoes its own lock.
  if (!runs(room) && !room.locked) {
    if (!on) return { ok: true as const, locked: false };
    if (deny & (CONNECT | VIEW)) throw new HttpError(409, 'This room is already limited in Discord, so Opus leaves it as it is.');
  }
  // Nor does it undo a lock someone set there: Discord said no, and Opus doesn't say yes over it.
  // `room.hand` may be a moment behind, so a deny Opus has no record of setting counts as well.
  const theirs = room.own === false && (!!room.hand || (!room.locked && !!(deny & CONNECT)));
  if (on && theirs) return { ok: true as const, locked: true };
  if (!on && theirs) throw new HttpError(409, 'This room was locked in Discord, so it is unlocked there.');
  if (on && !(await rememberPrior(env, sessionId, room, ows))) await refuse(null, 'remember');
  const let_: string[] = [];
  if (on) {
    // The bot's own way in comes first: Discord hides a voice channel from a bot that can't connect to it, so without
    // this it could neither unlock nor remove the room afterwards. If that is refused, nobody is shut out.
    const me = await botUserId(env);
    if (!me) await refuse(null, 'bot id');
    const mine = ows.find((o) => o.id === me);
    const has = (BigInt(mine?.allow ?? '0') & (CONNECT | VIEW)) === (CONNECT | VIEW);
    const br = has ? new Response(null, { status: 204 }) : await overwrite(env, room.channel, me!, { type: 1, allow: String(BigInt(mine?.allow ?? '0') | CONNECT | VIEW), deny: String(BigInt(mine?.deny ?? '0') & ~(CONNECT | VIEW)) }, 'Opus session');
    if (!br || !(br.ok || br.status === 204)) await refuse(br, 'bot access');
    // Then the people in the session, so nobody who belongs is shut out for a moment.
    const { results } = await env.DB.prepare("SELECT user_id FROM open_session_joins WHERE session_id = ? AND status = 'accepted' LIMIT 25").bind(sessionId).all<{ user_id: string }>();
    await Promise.all([ses.host_user_id, ...results.map((r) => r.user_id)].map(async (uid) => {
      const d = await myDiscord(env, uid);
      if (d && ((room.let?.includes(d.id) && ows.some((o) => o.id === d.id && (BigInt(o.allow) & CONNECT) !== 0n)) || (await allowIn(env, room.channel, d.id)))) let_.push(d.id);
    }));
    allow &= ~CONNECT; deny |= CONNECT;
  } else deny &= ~CONNECT;
  const pr = await overwrite(env, room.channel, guild, { type: 0, allow: String(allow), deny: String(deny) }, on ? 'Opus session locked' : 'Opus session unlocked');
  if (!pr || !(pr.ok || pr.status === 204)) await refuse(pr, 'everyone');
  await tellGateway(env, guild, room.channel, { locked: on });
  // Everyone holding their own way in is remembered through an unlock too, so it can be taken back when they leave.
  await patchRoom(env, sessionId, (r) => ({ locked: on, hand: undefined, setAt: now(), let: [...new Set([...(r.let ?? []), ...let_])].slice(-60) }));
  await audit(env.DB, user.id, on ? 'open_session.lock' : 'open_session.unlock', { id: sessionId });
  return { ok: true as const, locked: on };
}

/**
 * Someone in the Session is given their own way in: into a locked or private room. Only `yes` (the host accepted or
 * invited them, just now) also lifts a removal; a page that merely looks at the room never does.
 */
export async function admitToRoom(env: Env, sessionId: string, userId: string, yes = false) {
  const room = await getRoom(env, sessionId);
  if (!room) return;
  const closed = !!(room.locked || room.priv);
  if (!closed && !room.out?.length) return;
  const d = await myDiscord(env, userId);
  if (!d) return;
  const barred = !!room.out?.includes(d.id);
  if (barred ? !yes : !closed || room.let?.includes(d.id)) return;
  // Asked now, not when the page began to load: they may have been removed in between.
  if (!(await belongs(env, sessionId, userId))) return;
  const ok = closed ? await allowIn(env, room.channel, d.id)
    : await askDiscord(env, 'DELETE', `/channels/${room.channel}/permissions/${d.id}`, undefined, 'Opus session').then((r) => !!r && (r.ok || r.status === 404));
  if (!ok) return;
  // Removed while Discord was answering: the door closes again.
  if (!(await belongs(env, sessionId, userId))) { await overwrite(env, room.channel, d.id, { type: 1, allow: '0', deny: String(CONNECT) }, 'Removed from the Opus session'); return; }
  await patchRoom(env, sessionId, (r) => ({ ...(yes ? { out: (r.out ?? []).filter((x) => x !== d.id) } : {}), ...(closed ? { let: [...new Set([...(r.let ?? []), d.id])].slice(-60) } : {}) }));
}
const belongs = async (env: Env, sessionId: string, userId: string) => !!(await env.DB.prepare("SELECT 1 FROM open_sessions WHERE id = ?1 AND host_user_id = ?2 UNION ALL SELECT 1 FROM open_session_joins WHERE session_id = ?1 AND user_id = ?2 AND status = 'accepted' LIMIT 1").bind(sessionId, userId).first());
/** The bot's own way into a channel that was locked by hand, so it can still unlock and remove it. */
export async function keepBotIn(env: Env, sessionId: string) {
  const [room, me] = await Promise.all([getRoom(env, sessionId), botUserId(env)]);
  if (room && me) await allowIn(env, room.channel, me);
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
export interface CallPeople { members: { userId: string; handle: string; name: string; photo: string | null; host: boolean; muted: boolean; deaf: boolean; /** Muted by the host, from Opus. */ hushed?: boolean }[]; others: string[]; /** The same people as `others`, with their Discord id: for the host's own controls, never sent to anyone else. */ guests?: { id: string; name: string; /** They hold an Opus account, so their Discord name isn't used. */ linked?: boolean; muted: boolean; hushed: boolean }[]; /** What Discord says of the channel itself, when the listener knows. */ ch?: ChannelFact | null; /** The listener saw the channel removed in Discord. */ gone?: boolean; /** When this was asked (before the answer): anything Opus changed after it is newer than what it says. */ at: number }
const CALL_MS = 8_000;
const LIVE_MS = 250;
const callMemo = new Map<string, { at: number; v: CallPeople }>();
export async function callPeople(env: Env, sessionId: string, known?: Room | null): Promise<CallPeople | null> {
  if (!linkOn(env)) return null;
  const hit = callMemo.get(sessionId);
  if (hit && now() - hit.at < CALL_MS) return hit.v;
  const room = known === undefined ? await getRoom(env, sessionId) : known;
  if (!room) return null;
  const ses = await env.DB.prepare("SELECT host_user_id, start_at, end_at, status FROM open_sessions WHERE id = ?").bind(sessionId).first<{ host_user_id: string; start_at: number; end_at: number | null; status: string }>();
  if (!ses || ses.status !== 'open' || ses.start_at > now() || (ses.end_at != null && ses.end_at <= now())) return null;
  const { results } = await env.DB.prepare("SELECT user_id FROM open_session_joins WHERE session_id = ? AND status = 'accepted' LIMIT 99").bind(sessionId).all<{ user_id: string }>();
  const inCall = new Map<string, { muted: boolean; deaf: boolean }>(), names = new Set<string>();
  const ids = [ses.host_user_id, ...results.map((r) => r.user_id)];
  // The listener (gateway.ts) already knows who is in the channel, to the second, including people who never
  // connected Discord to Opus. With no picture from it (asleep, connecting, refused), Discord is asked directly.
  const lookedAt = now(), look = await gatewayLook(env, guildId(env), room.channel), live = look?.people ?? null;
  let unclear = false, extra: string[] | null = null, guests: CallPeople['guests'];
  const hushed = new Set<string>();
  if (live) {
    const byDiscord = new Map(live.map((p) => [p.id, p]));
    // One question for all of them, where the accounts are kept in the database.
    const mine = (await sharedReady(env.DB)) ? new Map((await env.DB.prepare('SELECT user_id AS u, discord_id AS d FROM discord_links WHERE user_id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(ids)).all<{ u: string; d: string }>()).results.map((r) => [r.u, r.d])) : null;
    await Promise.all(ids.map(async (uid) => {
      const did = mine?.get(uid) ?? (await myDiscord(env, uid))?.id;
      const p = did ? byDiscord.get(did) : undefined;
      if (p) { inCall.set(uid, { muted: p.muted, deaf: p.deaf }); byDiscord.delete(p.id); if (p.muted && room.mute?.includes(p.id)) hushed.add(uid); }
    }));
    const linked = new Set(mine && byDiscord.size ? (await env.DB.prepare('SELECT discord_id AS d FROM discord_links WHERE discord_id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify([...byDiscord.keys()])).all<{ d: string }>()).results.map((r) => r.d) : []);
    guests = [...byDiscord.values()].map((p) => ({ id: p.id, name: p.name || 'Someone on Discord', linked: linked.has(p.id), muted: p.muted, hushed: p.muted && !!room.mute?.includes(p.id) })).slice(0, 99);
    extra = guests.map((p) => p.name);
  } else {
    // Asked together, not one after another: a slow Discord costs one timeout, not one per person.
    await Promise.all(ids.map(async (uid) => {
      const d = await myDiscord(env, uid);
      if (!d) return;
      const r = await discordFetch(`${API}/guilds/${guildId(env)}/voice-states/${d.id}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
      // No answer, or "asked too fast": not the same as "not in the call". The last list stands.
      if (!r || r.status === 429 || r.status >= 500) { unclear = true; return; }
      if (!r.ok) return;
      const v = (await r.json().catch(() => ({}))) as { channel_id?: string | null; mute?: boolean; self_mute?: boolean; deaf?: boolean; self_deaf?: boolean; suppress?: boolean };
      if (String(v.channel_id ?? '') === room.channel) { inCall.set(uid, voiceFlags(v)); names.add(d.name.trim().toLowerCase()); if (voiceFlags(v).muted && room.mute?.includes(d.id)) hushed.add(uid); }
    }));
  }
  if (unclear && hit) { callMemo.set(sessionId, { at: now() - CALL_MS / 2, v: hit.v }); return hit.v; }
  const order = [...inCall.keys()].sort((a, b) => Number(b === ses.host_user_id) - Number(a === ses.host_user_id));
  const members: CallPeople['members'] = [];
  const faces = new Map((order.length ? (await env.DB.prepare("SELECT owner_user_id AS u, handle, display_name, photo_key FROM profiles WHERE kind = 'musician' AND status = 'published' AND owner_user_id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(order)).all<{ u: string; handle: string; display_name: string; photo_key: string | null }>()).results : []).map((p) => [p.u, p]));
  for (const uid of order) {
    const p = faces.get(uid);
    if (p) members.push({ userId: uid, handle: p.handle, name: p.display_name, photo: mediaUrl(p.photo_key), host: uid === ses.host_user_id, ...inCall.get(uid)!, ...(hushed.has(uid) ? { hushed: true } : {}) });
  }
  let others: string[] = extra ?? [];
  if (!extra) try {
    const wr = await discordFetch(`https://discord.com/api/guilds/${guildId(env)}/widget.json`, { signal: AbortSignal.timeout(4000) });
    const w = wr.ok ? ((await wr.json()) as { members?: { username?: string; channel_id?: string | null }[] }) : null;
    const seen = (w?.members ?? []).filter((m) => m && m.channel_id === room.channel).map((m) => String(m.username ?? '').trim().slice(0, 40)).filter(Boolean);
    // The widget also lists the members found above; one of each is left out by name, as far as the names match.
    const left = new Set(names);
    others = seen.filter((n) => !left.delete(n.toLowerCase())).slice(0, 30);
    if (others.length > Math.max(0, seen.length - members.length)) others = others.slice(0, Math.max(0, seen.length - members.length));
  } catch { /* the certain list still shows */ }
  const v: CallPeople = { members, others, guests, ch: look?.ch ?? null, gone: look?.gone ?? false, at: lookedAt };
  // From the listener the answer is fresh for a second (pages are told when it changes); from Discord directly, eight.
  callMemo.set(sessionId, { at: live ? now() - CALL_MS + LIVE_MS : now(), v });
  if (callMemo.size > 200) callMemo.clear();
  // Someone from the session is in the room: the sweep's "has anyone joined" follows at once, not at the next pass.
  if (members.length && !room.joined) { const keep = callMemo.get(sessionId); await patchRoom(env, sessionId, () => ({ joined: true, seen: now() })).catch(() => undefined); if (keep) callMemo.set(sessionId, keep); }
  return v;
}

/**
 * Sessions held in the Opus Discord need two things of a member (Bogo 2026-12-15): their Discord connected to Opus,
 * and membership of the Opus server. Both are checked here, on the server, with the bot: `linked` from the saved
 * link, `member` from Discord's own member list (remembered an hour once true). `on: false` = Discord isn't
 * configured here, so nothing is asked of anyone. When Discord can't be reached, membership is not held against them.
 */
export interface DiscordGate { on: boolean; linked: boolean; member: boolean; name: string | null }
const MEMBER_MS = 60 * 60_000;
export async function discordGate(env: Env, userId: string): Promise<DiscordGate> {
  if (!linkOn(env)) return { on: false, linked: false, member: false, name: null };
  const d = await env.WAITLIST.get<MyDiscord & { mem?: number }>(`dc:u:${userId}`, 'json').catch(() => null);
  if (!d) return { on: true, linked: false, member: false, name: null };
  // Membership is remembered under its own key: the gate never rewrites the link itself (a stale read must not bring a removed link back).
  if (await env.WAITLIST.get(`dc:mem:${userId}`).catch(() => null) === d.id) return { on: true, linked: true, member: true, name: d.name };
  const r = await discordFetch(`${API}/guilds/${guildId(env)}/members/${d.id}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
  // Only Discord's clear "not a member of this server" counts as no.
  if (r && r.status === 404) return { on: true, linked: true, member: false, name: d.name };
  if (r?.ok) await env.WAITLIST.put(`dc:mem:${userId}`, d.id, { expirationTtl: Math.max(60, Math.round(MEMBER_MS / 1000)) }).catch(() => undefined);
  return { on: true, linked: true, member: true, name: d.name };
}
/**
 * The start screen is open: find out now what the press will need (is this member in the server, which category rooms
 * stand in, who the bot is), so the press itself only makes the room. It looks things up and never makes anything.
 */
export async function warmRooms(env: Env, userId: string): Promise<void> {
  if (!linkOn(env)) return;
  const category = async () => {
    if (SNOWFLAKE.test(env.DISCORD_SESSIONS_CATEGORY_ID ?? '') || (await env.WAITLIST.get(CAT_KEY))) return;
    const r = await discordFetch(`${API}/guilds/${guildId(env)}/channels`, { headers: bot(env), signal: AbortSignal.timeout(6000) });
    const id = r.ok ? String(((await r.json()) as { id?: string; type?: number; name?: string }[]).find((c) => c.type === CATEGORY && (c.name ?? '').trim().toLowerCase() === CAT_NAME.toLowerCase())?.id ?? '') : '';
    if (SNOWFLAKE.test(id)) await env.WAITLIST.put(CAT_KEY, id);
  };
  await Promise.all([discordGate(env, userId), botUserId(env), category()]);
}
/** Refuses with a 403 the pages understand (`field: 'discord'`) when a Discord-held session needs something of this member first. */
export async function requireDiscord(env: Env, userId: string) {
  const g = await discordGate(env, userId);
  if (!g.on) return;
  if (!g.linked) throw new HttpError(403, 'Connect your Discord to join Sessions.', 'discord');
  if (!g.member) throw new HttpError(403, 'Join the Opus Collective Discord to enter Sessions.', 'discord');
}

const disconnect = (env: Env, discordId: string, reason: string, unmute = false) => discordFetch(`${API}/guilds/${guildId(env)}/members/${discordId}`, {
  method: 'PATCH', headers: { ...bot(env), 'x-audit-log-reason': reason }, signal: AbortSignal.timeout(5000), body: JSON.stringify({ channel_id: null, ...(unmute ? { mute: false } : {}) }),
}).catch(() => null);

/**
 * Someone left the Session or was taken out of it. Their own way into the room goes, and if they are sitting in its
 * call they are disconnected. With `bar` (the host removed them) they are also shut out of the channel, so they can't
 * walk straight back in. Best effort: a refusal from Discord never blocks leaving on Opus; the answer says what
 * Discord confirmed, so the page never claims more than that.
 */
export interface Revoked { /** They have no way back into the room. */ shut: boolean; /** They are not in the call (any more). */ away: boolean }
export async function revokeDiscord(env: Env, sessionId: string, discordId: string, bar: boolean): Promise<Revoked> {
  const room = await getRoom(env, sessionId);
  if (!room) return { shut: true, away: true };
  let shut = false;
  // Written down first, whatever Discord says: nobody the host removed is given a place again for still sitting there.
  if (bar) await patchRoom(env, sessionId, (r) => ({ out: [...new Set([...(r.out ?? []), discordId])].slice(-60) }));
  if (bar && (await rememberPrior(env, sessionId, room))) {
    const r = await overwrite(env, room.channel, discordId, { type: 1, allow: '0', deny: String(CONNECT) }, 'Removed from the Opus session');
    shut = !!r && (r.ok || r.status === 204);
  } else if (!bar && room.let?.includes(discordId))
    await discordFetch(`${API}/channels/${room.channel}/permissions/${discordId}`, { method: 'DELETE', headers: { ...bot(env), 'x-audit-log-reason': 'Left the Opus session' }, signal: AbortSignal.timeout(5000) }).catch(() => null);
  const muted = !!room.mute?.includes(discordId);
  let away = false, free = !muted;
  const vr = await askDiscord(env, 'GET', `/guilds/${guildId(env)}/voice-states/${discordId}`);
  if (vr?.ok) {
    if (String(((await vr.json()) as { channel_id?: string | null }).channel_id ?? '') !== room.channel) { away = true; if (muted) free = await liftMute(env, discordId); }
    else { away = !!(await disconnect(env, discordId, bar ? 'Removed from the Opus session' : 'Left the Opus session', muted))?.ok; free ||= away; }
  } else away = vr?.status === 404;
  if (!free) await oweMutes(env, [discordId]);
  if (muted || shut || room.let?.includes(discordId)) await patchRoom(env, sessionId, (r) => ({
    let: (r.let ?? []).filter((x) => x !== discordId), mute: (r.mute ?? []).filter((x) => x !== discordId),
  })).catch(() => undefined);
  return { shut, away };
}
/** The Discord account this member holds, from where that is decided. A failed read throws: "none" would let a removal pass as done. */
async function discordIdOf(env: Env, userId: string): Promise<string | null> {
  if (!linkOn(env)) return null;
  if (!(await sharedReady(env.DB))) return (await myDiscord(env, userId))?.id ?? null;
  await import('./session-sync').then((m) => m.fillLinks(env));
  return (await env.DB.prepare('SELECT discord_id FROM discord_links WHERE user_id = ?').bind(userId).first<{ discord_id: string }>())?.discord_id ?? null;
}
/** Before someone's place is taken away: the sync must not give it back while Discord is being asked. */
export async function barFromRoom(env: Env, sessionId: string, userId: string): Promise<void> {
  const d = await discordIdOf(env, userId);
  if (d) await patchRoom(env, sessionId, (r) => ({ out: [...new Set([...(r.out ?? []), d])].slice(-60) }));
}
export async function revokeFromRoom(env: Env, sessionId: string, userId: string, bar = false): Promise<Revoked> {
  const d = await discordIdOf(env, userId);
  return d ? revokeDiscord(env, sessionId, d, bar) : { shut: true, away: true };
}

/**
 * Mutes the host gave from Opus. Discord's own mute belongs to the whole server, not to one channel, so it would
 * follow a person into their next call. The room's note says who was muted from Opus (never someone a moderator had
 * already muted), and every one is lifted when the Session ends or they leave it. Discord only changes it for someone
 * who is in voice at that moment; the rest are owed (`dc:mutes`) and lifted by the sweep once they are.
 */
const MUTES = 'dc:mutes';
const owedMutes = async (env: Env): Promise<string[]> => { const v = await env.WAITLIST.get<unknown>(MUTES, 'json').catch(() => null); return Array.isArray(v) ? v.map(String) : []; };
async function oweMutes(env: Env, ids: string[]) { await env.WAITLIST.put(MUTES, JSON.stringify([...new Set([...(await owedMutes(env)), ...ids])].slice(-500))); }
/** Muted again by a host, on purpose: an older debt must not lift it. */
export async function settleMute(env: Env, discordId: string) {
  const all = await owedMutes(env);
  if (all.includes(discordId)) await env.WAITLIST.put(MUTES, JSON.stringify(all.filter((x) => x !== discordId)));
}
/** The one request that mutes or unmutes. The answer is Discord's. */
export const setVoiceMute = (env: Env, discordId: string, on: boolean, reason = 'Opus session host') => askDiscord(env, 'PATCH', `/guilds/${guildId(env)}/members/${discordId}`, { mute: on }, reason);
/** True = Discord lifted it, or the person is no longer in the server at all. */
const liftMute = (env: Env, discordId: string) => setVoiceMute(env, discordId, false, 'Opus session over').then((r) => !!r && (r.ok || r.status === 404));
/** Lift the mutes still owed, fifteen a pass, taking turns so nobody waits behind people who never come back. One read when nothing is owed. */
export async function releaseOwedMutes(env: Env, t = now()) {
  const all = await owedMutes(env), n = all.length;
  if (!n) return;
  const from = n > 15 ? (Math.floor(t / 300_000) * 15) % n : 0, turn = [...all, ...all].slice(from, from + Math.min(15, n));
  const free = new Set((await Promise.all(turn.map(async (d) => ((await liftMute(env, d)) ? d : null)))).filter(Boolean));
  if (free.size) await env.WAITLIST.put(MUTES, JSON.stringify((await owedMutes(env)).filter((x) => !free.has(x))));
}

/** The host takes someone out of the call (they can come back unless the call is locked and they aren't in the session). Needs the bot's Move Members. */
export async function removeFromCall(env: Env, user: SessionUser, sessionId: string, targetUserId: unknown) {
  if (!linkOn(env)) throw new HttpError(503, 'Discord isn’t set up here yet.');
  const ses = await env.DB.prepare('SELECT host_user_id FROM open_sessions WHERE id = ?').bind(str(sessionId, 40)).first<{ host_user_id: string }>();
  if (!ses || ses.host_user_id !== user.id) throw new HttpError(404, 'That session is not there.');
  const target = str(targetUserId, 60);
  if (!target || target === user.id) throw new HttpError(400, 'Choose someone else in the call.');
  const room = await getRoom(env, sessionId);
  const d = await myDiscord(env, target);
  if (!room || !d) throw new HttpError(400, 'They aren’t in this call.');
  await limit(env.DB, `discord-kick:${user.id}`, 30, 3_600_000);
  // Only out of THIS session's channel: never someone sitting in another call.
  const vr = await discordFetch(`${API}/guilds/${guildId(env)}/voice-states/${d.id}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
  if (!vr?.ok || String(((await vr.json()) as { channel_id?: string | null }).channel_id ?? '') !== room.channel) throw new HttpError(400, 'They aren’t in this call.');
  const r = await discordFetch(`${API}/guilds/${guildId(env)}/members/${d.id}`, { method: 'PATCH', headers: { ...bot(env), 'x-audit-log-reason': 'Opus session host' }, signal: AbortSignal.timeout(5000), body: JSON.stringify({ channel_id: null }) }).catch(() => null);
  if (!r?.ok) { const code = await errCode(r); console.error('discord remove', r?.status, code ?? ''); throw new HttpError(502, r?.status === 403 ? 'The Opus bot needs Move Members in the Opus Discord to remove someone from a call.' : discordProblem(r?.status ?? 0, code)); }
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

/** Where a Discord member is in voice, and whether the server has muted them (not their own mute). Null = not in voice, or no answer. */
export async function voiceState(env: Env, discordId: string): Promise<{ channel: string; mute: boolean } | null> {
  const r = await askDiscord(env, 'GET', `/guilds/${guildId(env)}/voice-states/${discordId}`);
  const v = r?.ok ? ((await r.json().catch(() => ({}))) as { channel_id?: string | null; mute?: boolean }) : null;
  return v?.channel_id ? { channel: String(v.channel_id), mute: !!v.mute } : null;
}
/** The voice channel a Discord member is in right now, or null. */
export async function voiceOf(env: Env, discordId: string): Promise<string | null> {
  const r = await discordFetch(`${API}/guilds/${guildId(env)}/voice-states/${discordId}`, { headers: bot(env), signal: AbortSignal.timeout(4000) }).catch(() => null);
  const c = r?.ok ? String(((await r.json()) as { channel_id?: string | null }).channel_id ?? '') : '';
  return SNOWFLAKE.test(c) ? c : null;
}

/**
 * Move a member from where they are waiting into a session's call. 'in' = already there, 'moved' = the bot moved
 * them, 'no' = they aren't in voice (or not in the Lobby when `lobbyOnly`), so nothing was done. Never pulls anyone
 * out of another call unless they just started this session themselves.
 */
export async function pullIntoRoom(env: Env, sessionId: string, userId: string, lobbyOnly = true, /** Where they are, when the caller has just asked. */ seen?: string | null): Promise<'in' | 'moved' | 'no'> {
  if (!linkOn(env)) return 'no';
  const room = await getRoom(env, sessionId);
  const d = room ? await myDiscord(env, userId) : null;
  if (!room || !d) return 'no';
  const at = seen === undefined ? await voiceOf(env, d.id) : seen;
  if (!at) return 'no';
  if (at === room.channel) return 'in';
  if (lobbyOnly && at !== (await lobbyChannel(env))) return 'no';
  if ((room.locked || room.priv) && !room.let?.includes(d.id)) await allowIn(env, room.channel, d.id);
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

/**
 * A Session page asks for the listener's "the call changed" socket: the voice channel to listen to, or null (the
 * caller answers 404, the same for no Session, no room, no listener and a Session this member may not see).
 * Same rule as the page and `GET /api/sessions/<id>`: an invite-only Session exists only for its host, the people
 * in it and the invited.
 */
export async function sessionChannelFor(env: Env, userId: string, sessionId: string): Promise<string | null> {
  if (!linkOn(env) || !gatewayOn(env) || !sessionId || sessionId.length > 40) return null;
  const t = now();
  const row = await env.DB.prepare(`SELECT s.host_user_id, s.visibility, s.status, s.start_at, s.end_at,
      (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?2 AND j.status = 'accepted') AS inside,
      (SELECT 1 FROM open_session_invites i WHERE i.session_id = s.id AND i.user_id = ?2) AS invited FROM open_sessions s WHERE s.id = ?1`)
    .bind(sessionId, userId).first<{ host_user_id: string; visibility: string | null; status: string; start_at: number; end_at: number | null; inside: number | null; invited: number | null }>().catch(() => null);
  if (!row) return (await getRoom(env, sessionId).then(async (r) => (r && (await env.DB.prepare('SELECT 1 FROM discord_sessions WHERE id = ? AND ended_at IS NULL').bind(sessionId).first().catch(() => null)) ? r.channel : null))) ?? null;
  if (row.status !== 'open' || row.start_at > t || (row.end_at ?? row.start_at + 4 * 3_600_000) <= t) return null;
  if (row.visibility === 'invite' && row.host_user_id !== userId && !row.inside && !row.invited) return null;
  const room = await getRoom(env, sessionId);
  return room && SNOWFLAKE.test(room.channel) ? room.channel : null;
}

/** A member steps out of a call Opus doesn't host: Discord is asked to take them out of that room, and only that one. */
export async function stepOut(env: Env, userId: string, sessionId: string): Promise<boolean> {
  const [room, d] = await Promise.all([getRoom(env, sessionId), myDiscord(env, userId)]);
  if (!room || !d || (await voiceOf(env, d.id)) !== room.channel) return true;
  return !!(await disconnect(env, d.id, 'Left the Opus session').catch(() => null))?.ok;
}
