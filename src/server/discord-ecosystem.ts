/**
 * Opus and the Opus Collective server, beyond Sessions: reading the server (never changing it by itself), the few
 * things an admin may do from /account/access/discord, and keeping roles in step with Opus.
 * Rules: src/lib/discord-ecosystem.ts. The plan it compares with: src/data/discord-server.ts. Why: docs/discord-ecosystem.md.
 *
 * Everything that changes the server is off until an admin switches it on, one press at a time: role sync, the bot's
 * commands, the panel message, making a role, and the door (an invitation for Core Collective). Nothing here deletes
 * a role or a channel, edits one that exists, or messages anyone. What is chosen is one KV document, `dc:server:v1`.
 */
import { discordFetch } from './discord';
import { botUserId, guildId, linkOn, linkedMembers, myDiscord } from './discord-link';
import { hiddenOwners, publicMusicians } from './directory';
import { getPageConfig } from './page-config';
import { earlyAccess, findInvite, newCode } from './access';
import { hasTable } from './schema';
import { isRevoked } from './revoke';
import type { SessionUser } from './session';
import { HttpError, audit, now, str } from './util';
import { ROLES } from '@/data/discord-server';
import { SPECIALTIES } from '@/data/specialties';
import { botPermissions } from '@/lib/session-room';
import { COMMANDS, GIVEN, LIMITS, MAPPABLE, capacity, compareServer, panel, plainName, roleChanges, rolesFor, topOf, whyNotGive, type Capacity, type Card, type Diff, type SrvChannel, type SrvRole } from '@/lib/discord-ecosystem';

const API = 'https://discord.com/api/v10', KEY = 'dc:server:v1', ID = /^\d{5,25}$/;
export const ENDPOINT = '/api/discord/interactions';

export interface ServerSettings {
  /** Plan key -> the server's own role id, as an admin chose. */
  map: Record<string, string>;
  sync: boolean;
  /** People holding the Core Collective role get their own single-use invitation from the bot. `by` = the admin who opened it. */
  door: { by: string; max: number } | null;
  panel: { channel: string; message: string } | null;
}
const EMPTY: ServerSettings = { map: {}, sync: false, door: null, panel: null };
export async function serverSettings(env: Env): Promise<ServerSettings> {
  const s = await env.WAITLIST.get<Partial<ServerSettings>>(KEY, 'json').catch(() => null);
  return { ...EMPTY, ...(s ?? {}), map: { ...(s?.map ?? {}) } };
}
const save = (env: Env, s: ServerSettings) => env.WAITLIST.put(KEY, JSON.stringify(s));

const ask = (env: Env, path: string, method = 'GET', body?: unknown, reason?: string) => discordFetch(API + path, {
  method, signal: AbortSignal.timeout(6000),
  headers: { authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'content-type': 'application/json', ...(reason ? { 'x-audit-log-reason': encodeURIComponent(reason) } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const read = async <T>(env: Env, path: string): Promise<{ v: T | null; status: number }> => {
  try { const r = await ask(env, path); return { v: r.ok ? ((await r.json()) as T) : null, status: r.status }; } catch { return { v: null, status: 0 }; }
};
/** A refusal in plain words, for the admin who pressed. */
async function must(r: Response | null, what: string) {
  if (r && (r.ok || r.status === 204)) return r;
  const code = r ? ((await r.json().catch(() => ({}))) as { code?: number }).code : undefined;
  throw new HttpError(502, !r ? 'Discord didn’t answer. Try again in a moment.' : r.status === 429 ? 'Discord is busy. Try again in a few seconds.'
    : r.status === 403 ? 'Discord didn’t let the Opus bot ' + what + '. Check the bot’s role in Server Settings, Roles.' : 'Discord refused to ' + what + (code ? ' (code ' + code + ')' : '') + '.');
}

// ---- Reading the server

interface App { id?: string; name?: string; verify_key?: string; interactions_endpoint_url?: string | null }
interface Onboard { enabled?: boolean; mode?: number; default_channel_ids?: string[]; prompts?: { title: string; single_select?: boolean; required?: boolean; in_onboarding?: boolean; options: { title: string; description?: string | null; role_ids?: string[]; channel_ids?: string[] }[] }[] }
export interface ServerRead {
  at: number; name: string; members: number | null; online: number | null; boosts: number | null; verification: number | null;
  roles: SrvRole[]; channels: SrvChannel[]; bots: string[]; botTop: number; botPowers: bigint; admin: boolean;
  onboarding: { on: boolean; prompts: { title: string; options: { title: string; roles: string[]; channels: string[] }[] }[]; defaults: string[] } | null;
  diff: Diff; channelUse: Capacity; roleUse: Capacity; fullest: { name: string; use: Capacity } | null;
  app: { set: string; ours: boolean } | null; commands: string[] | null; linked: number;
}
/** The server as it is now: seven reads and nothing else. Null = Discord couldn't be asked, or the bot isn't in it. */
export async function readServer(env: Env, origin: string): Promise<ServerRead | null> {
  if (!linkOn(env)) return null;
  const g = guildId(env), me = await botUserId(env);
  const [guild, roles, channels, mine, onb, app, cmds, set, linked] = await Promise.all([
    read<{ name?: string; approximate_member_count?: number; approximate_presence_count?: number; premium_subscription_count?: number; verification_level?: number }>(env, `/guilds/${g}?with_counts=true`),
    read<SrvRole[]>(env, `/guilds/${g}/roles`), read<SrvChannel[]>(env, `/guilds/${g}/channels`), read<{ roles?: string[] }>(env, `/guilds/${g}/members/${me}`),
    read<Onboard>(env, `/guilds/${g}/onboarding`), read<App>(env, '/applications/@me'), read<{ name: string }[]>(env, `/applications/${env.DISCORD_CLIENT_ID}/guilds/${g}/commands`),
    serverSettings(env), linkedMembers(env),
  ]);
  if (!guild.v || !roles.v || !channels.v || !mine.v) return null;
  const R = roles.v, C = channels.v, held = mine.v.roles ?? [], powers = botPermissions(R, held, g);
  const roleName = (id: string) => R.find((r) => r.id === id)?.name ?? 'a removed role', chanName = (id: string) => C.find((c) => c.id === id)?.name ?? 'a removed channel';
  const byCat = C.filter((c) => c.type === 4).map((c) => ({ name: c.name, use: capacity(C.filter((x) => x.parent_id === c.id).length, LIMITS.perCategory) })).sort((a, b) => b.use.used - a.use.used);
  const v = guild.v, o = onb.v, url = app.v?.interactions_endpoint_url ?? '';
  return {
    at: now(), name: v.name ?? 'Discord', members: v.approximate_member_count ?? null, online: v.approximate_presence_count ?? null, boosts: v.premium_subscription_count ?? null, verification: v.verification_level ?? null,
    roles: R, channels: C, bots: R.filter((r) => r.managed && r.tags?.bot_id).map((r) => r.name), botTop: topOf(R, held), botPowers: powers, admin: R.some((r) => held.includes(r.id) && (BigInt(r.permissions) & 8n) !== 0n),
    onboarding: o ? { on: !!o.enabled, defaults: (o.default_channel_ids ?? []).map(chanName), prompts: (o.prompts ?? []).map((p) => ({ title: p.title, options: p.options.map((x) => ({ title: x.title, roles: (x.role_ids ?? []).map(roleName), channels: (x.channel_ids ?? []).map(chanName) })) })) } : null,
    diff: compareServer(R, C, g, set.map, await roomIds(env)), channelUse: capacity(C.length, LIMITS.channels), roleUse: capacity(R.length, LIMITS.roles), fullest: byCat[0] ?? null,
    app: app.v ? { set: url, ours: url === origin + ENDPOINT } : null, commands: cmds.v ? cmds.v.map((c) => c.name) : null, linked: linked.length,
  };
}
const roomIds = (env: Env) => import('./discord-link').then((m) => m.roomChannels(env)).catch(() => new Set<string>());

// ---- What an admin may do, one press each

const adminOnly = (u: SessionUser) => { if (u.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.'); };
interface Standing { roles: SrvRole[]; top: number; channels: SrvChannel[] }
async function rolesNow(env: Env): Promise<Standing> {
  const g = guildId(env), me = await botUserId(env);
  const [r, m, c] = await Promise.all([read<SrvRole[]>(env, `/guilds/${g}/roles`), read<{ roles?: string[] }>(env, `/guilds/${g}/members/${me}`), read<SrvChannel[]>(env, `/guilds/${g}/channels`)]);
  if (!r.v || !m.v || !c.v) throw new HttpError(502, 'Discord didn’t answer. Try again in a moment.');
  return { roles: r.v, top: topOf(r.v, m.v.roles ?? []), channels: c.v };
}
/** Why Opus may not give this role here, read from the server as it stands. */
const refuse = (env: Env, s: Standing, id: string) => { const g = guildId(env); return whyNotGive(s.roles.find((r) => r.id === id), g, s.top, s.channels, s.roles.find((r) => r.id === g)?.permissions); };
/** The Core Collective role can open the door to Opus, so it must be one people can't give themselves in onboarding. */
async function handGiven(env: Env, role: string) {
  const o = await read<Onboard>(env, `/guilds/${guildId(env)}/onboarding`);
  if (!o.v) throw new HttpError(502, 'Discord didn’t answer. Try again in a moment.');
  if ((o.v.prompts ?? []).some((p) => p.options.some((x) => x.role_ids?.includes(role)))) throw new HttpError(400, 'Anyone can pick that role in the server’s onboarding. Choose one you give by hand.');
}

export async function serverAction(env: Env, user: SessionUser, b: Record<string, unknown>, origin: string) {
  adminOnly(user);
  if (!linkOn(env)) throw new HttpError(503, 'Discord isn’t available right now.');
  const set = await serverSettings(env), g = guildId(env), act = str(b.action, 20), done = (detail: Record<string, unknown> = {}) => audit(env.DB, user.id, 'discord.server.' + act, detail);

  if (act === 'choose') {
    const plan = MAPPABLE.find((r) => r.key === b.key), role = str(b.role, 25);
    if (!plan) throw new HttpError(400, 'Opus doesn’t use that role.');
    if (!role) { delete set.map[plan.key]; if (plan.key === 'member') set.sync = false; } // sync stands on Opus Member
    else {
      if (!ID.test(role)) throw new HttpError(400, 'Choose a role.');
      if (Object.entries(set.map).some(([k, v]) => v === role && k !== plan.key)) throw new HttpError(409, 'That role is already chosen for something else.');
      const s = await rolesNow(env), hit = s.roles.find((r) => r.id === role);
      // Core Collective is only read, so its place under the bot's role doesn't matter; it still may not be everyone's.
      const why = plan.owner === 'opus' ? refuse(env, s, role) : !hit || hit.managed || hit.id === g ? 'Choose a role people are given by hand.' : '';
      if (why) throw new HttpError(400, why);
      if (plan.key === 'core') await handGiven(env, role);
      set.map[plan.key] = role;
    }
    // A door stands on its role: without one it closes.
    if (!set.map.core) set.door = null;
    await save(env, set); await done({ key: plan.key, role }); return { ok: true as const };
  }

  if (act === 'make-role') {
    const plan = ROLES.find((r) => r.key === b.key && r.family !== 'team');
    if (!plan) throw new HttpError(400, 'Opus doesn’t make that role.');
    const { roles } = await rolesNow(env);
    if (roles.some((r) => plainName(r.name) === plainName(plan.name))) throw new HttpError(409, 'The server already has a role called ' + plan.name + '. Choose it instead.');
    if (roles.length >= LIMITS.roles) throw new HttpError(409, 'The server has no room for another role.');
    const r = await must(await ask(env, `/guilds/${g}/roles`, 'POST', { name: plan.name, permissions: '0', color: 0, hoist: false, mentionable: false }, 'Opus: made by an admin').catch(() => null), 'make a role');
    const id = String(((await r.json()) as { id?: string }).id ?? '');
    if (MAPPABLE.some((m) => m.key === plan.key) && ID.test(id)) { set.map[plan.key] = id; await save(env, set); }
    await done({ key: plan.key, role: id }); return { ok: true as const };
  }

  if (act === 'sync') {
    set.sync = b.on === true;
    if (set.sync && !set.map.member) throw new HttpError(400, 'Choose the Opus Member role first.');
    await save(env, set); await done({ on: set.sync }); return { ok: true as const };
  }

  if (act === 'door') {
    if (b.on === true && !set.map.core) throw new HttpError(400, 'Choose the Core Collective role first.');
    if (b.on === true) await handGiven(env, set.map.core);
    set.door = b.on === true ? { by: user.id, max: Math.min(200, Math.max(1, Math.round(Number(b.max) || 80))) } : null;
    await save(env, set); await done({ on: !!set.door, max: set.door?.max }); return { ok: true as const };
  }

  if (act === 'commands') {
    if (!origin.startsWith('https://') && !env.DISCORD_API_MOCK) throw new HttpError(400, 'This works on the live site only.');
    const app = await read<App>(env, '/applications/@me'), at = origin + ENDPOINT;
    if (!app.v) throw new HttpError(502, 'Discord didn’t answer. Try again in a moment.');
    // Saved before Discord knocks, so its first ping finds the key.
    if (app.v.id === env.DISCORD_CLIENT_ID && app.v.verify_key) await env.WAITLIST.put('dc:pubkey', JSON.stringify({ app: app.v.id, key: app.v.verify_key }));
    if (app.v.interactions_endpoint_url && app.v.interactions_endpoint_url !== at) throw new HttpError(409, 'The Opus app already sends its commands to another address. Clear Interactions Endpoint URL in the Developer Portal first.');
    // Discord calls the address at once with a signed and a badly signed ping, and refuses it unless both are answered right.
    if (!app.v.interactions_endpoint_url) await must(await ask(env, '/applications/@me', 'PATCH', { interactions_endpoint_url: at }).catch(() => null), 'use this address for commands');
    // One at a time by name (an upsert), never a bulk replace: a command someone else added to the app stays.
    for (const c of COMMANDS) await must(await ask(env, `/applications/${env.DISCORD_CLIENT_ID}/guilds/${g}/commands`, 'POST', c).catch(() => null), 'add a command');
    await done(); return { ok: true as const };
  }

  if (act === 'panel') {
    const channel = str(b.channel, 25), list = await read<SrvChannel[]>(env, `/guilds/${g}/channels`);
    if (!list.v?.some((c) => c.id === channel && c.type === 0)) throw new HttpError(400, 'Choose a text channel in the Opus server.');
    const body = panel(origin);
    if (set.panel?.channel === channel) {
      const r = await ask(env, `/channels/${channel}/messages/${set.panel.message}`, 'PATCH', body).catch(() => null);
      if (r?.ok) { await done({ channel, edited: true }); return { ok: true as const }; }
      if (r?.status !== 404) await must(r, 'update the panel');
    }
    const r = await must(await ask(env, `/channels/${channel}/messages`, 'POST', body).catch(() => null), 'post there');
    set.panel = { channel, message: String(((await r.json()) as { id?: string }).id ?? '') };
    await save(env, set); await done({ channel }); return { ok: true as const };
  }
  throw new HttpError(400, 'Unknown action.');
}

// ---- Who someone in Discord is on Opus

/** The member's own yes to being shown in the server (setCard in discord-link.ts): the key exists or it doesn't. */
export const CARD = 'dc:card:';
/** The Opus member behind a Discord id, only if both sides of the link agree, the account is in and access hasn't ended. */
export async function memberOf(env: Env, discordId: string): Promise<{ id: string; name: string; shown: boolean } | null> {
  if (!ID.test(discordId)) return null;
  const userId = await env.WAITLIST.get(`dc:d:${discordId}`);
  if (!userId) return null;
  const [mine, u, out, card] = await Promise.all([
    myDiscord(env, userId),
    env.DB.prepare('SELECT 1 FROM users WHERE id = ? AND email_verified_at IS NOT NULL').bind(userId).first(),
    isRevoked(env, userId),
    env.WAITLIST.get(CARD + userId),
  ]);
  return mine?.id === discordId && u && !out ? { id: userId, name: mine.name, shown: card !== null } : null;
}
export const ownProfile = (env: Env, userId: string) => env.DB.prepare("SELECT id, handle, display_name AS name FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first<{ id: string; handle: string; name: string }>();

/**
 * A member's profile as the bot may show it to another member: the same row World lists (so "Show me in World",
 * their city setting and moderation all count), only with their own yes, and never across a block.
 */
export async function cardFor(env: Env, viewerId: string, discordId: string): Promise<Card | null> {
  const them = await memberOf(env, discordId);
  if (!them || (them.id !== viewerId && !them.shown)) return null;
  const [p, hidden] = await Promise.all([ownProfile(env, them.id), hiddenOwners(env, viewerId)]);
  if (!p || hidden.has(them.id)) return null;
  const [l] = await publicMusicians(env.DB, p.id);
  if (!l) return null;
  const page = await getPageConfig(env.WAITLIST, p.id).catch(() => null);
  return { name: l.name, handle: l.slug, role: SPECIALTIES[l.primarySpecialty]?.label ?? '', city: l.location.city || l.location.region || '', tagline: page?.tagline ?? '', verified: l.verification === 'verified' };
}

/**
 * The door (off until an admin opens it): someone holding the Core Collective role, as Discord itself says in the
 * signed press, gets their own invitation. It works once, ends in 14 days, and is found again by their Discord id
 * whoever opened the door, so nobody gets a second. The role alone lets nobody in: sign-up, the terms and a confirmed
 * email still apply. A Discord that belongs to an account, or did before it was disconnected (`dc:was:`), gets none,
 * so ended access can't be walked around by disconnecting. Someone who never connected can't be recognised: ending
 * their access means taking the Core Collective role away too (docs/discord-ecosystem.md).
 * These invitations have no creator, and members can't write a note that starts like theirs (createInvite).
 */
const WAS = 'dc:was:';
/** Written when a Discord is disconnected from an account that goes on existing. */
export const rememberDiscord = (env: Env, discordId: string, userId: string) => env.WAITLIST.put(WAS + discordId, userId, { metadata: { u: userId } });
const wasOf = async (env: Env, userId: string) => (await env.WAITLIST.list<{ u?: string }>({ prefix: WAS, limit: 1000 })).keys.filter((k) => k.metadata?.u === userId).map((k) => k.name.slice(WAS.length));
/** The account is deleted: the memory of which Discord it had goes. A used bot invitation keeps its note, or that Discord could be given another. */
export const forgetDiscords = async (env: Env, userId: string) => { for (const id of await wasOf(env, userId)) await env.WAITLIST.delete(WAS + id); };
/** They are on Opus already, or their access was ended: an invitation the bot gave them and nobody has used ends. */
export async function endDoorInvites(env: Env, userId: string, discordId?: string) {
  if (!(await hasTable(env.DB, 'access_invites'))) return;
  for (const id of new Set([...(discordId ? [discordId] : []), ...(await wasOf(env, userId))])) {
    await env.DB.prepare('UPDATE access_invites SET revoked_at = ?1 WHERE created_by IS NULL AND uses = 0 AND revoked_at IS NULL AND note LIKE ?2').bind(now(), 'Discord:%(' + id + ')').run();
  }
}
export async function doorFor(env: Env, who: { id: string; name: string; roles: string[] }): Promise<{ path: string | null; used: boolean }> {
  const none = { path: null, used: false }, set = await serverSettings(env), db = env.DB;
  if (!earlyAccess(env) || !set.door || !set.map.core || !who.roles.includes(set.map.core) || !(await hasTable(db, 'access_invites'))) return none;
  if (!(await db.prepare("SELECT id FROM users WHERE id = ? AND role = 'admin'").bind(set.door.by).first())) return none;
  for (const owner of await Promise.all([env.WAITLIST.get(`dc:d:${who.id}`), env.WAITLIST.get(WAS + who.id)])) {
    if (owner && await db.prepare('SELECT 1 FROM users WHERE id = ?').bind(owner).first()) return none;
  }
  const t = now(), theirs = 'Discord:%(' + who.id + ')';
  const live = '(uses > 0 OR revoked_at IS NOT NULL OR expires_at > ?3)';
  // One statement, so two presses at once can't make two and the limit can't be passed.
  await db.prepare(`INSERT INTO access_invites (code, note, max_uses, created_by, created_at, expires_at) SELECT ?1, ?2, 1, NULL, ?3, ?4
      WHERE NOT EXISTS (SELECT 1 FROM access_invites WHERE created_by IS NULL AND note LIKE ?5 AND ${live})
        AND (SELECT COUNT(*) FROM access_invites WHERE created_by IS NULL AND note LIKE 'Discord:%(%)' AND (uses > 0 OR (revoked_at IS NULL AND expires_at > ?3))) < ?6`)
    .bind(newCode(), 'Discord: ' + who.name.replace(/[()%_]/g, '').slice(0, 40) + ' (' + who.id + ')', t, t + 14 * 86_400_000, theirs, set.door.max).run();
  const had = await db.prepare('SELECT code FROM access_invites WHERE created_by IS NULL AND note LIKE ? ORDER BY created_at DESC LIMIT 1').bind(theirs).first<{ code: string }>();
  const inv = had ? await findInvite(db, had.code) : null;
  return inv?.live ? { path: '/invite/' + inv.code, used: false } : { path: null, used: !!inv && inv.uses >= inv.maxUses };
}

// ---- Roles in step with Opus

/** Remembered for a minute once Discord has answered (never the promise: one request must not wait on another's). */
let memo: { at: number; v: Standing } | null = null;
const rolesSoon = async (env: Env) => { if (memo && now() - memo.at < 60_000) return memo.v; const v = await rolesNow(env); memo = { at: now(), v }; return v; };

async function apply(env: Env, discordId: string, want: Set<string>, set: ServerSettings): Promise<boolean> {
  const g = guildId(env), standing = await rolesSoon(env);
  const m = await ask(env, `/guilds/${g}/members/${discordId}`);
  if (m.status === 404) return true; // not in the server: nothing to hold
  if (!m.ok) return false;
  const holds = ((await m.json()) as { roles?: string[] }).roles ?? [];
  const { add, remove } = roleChanges(want, holds, set.map, (id) => !refuse(env, standing, id));
  let ok = true; // a removal Discord refuses (the role was moved above the bot) stays to be done
  for (const [method, ids] of [['PUT', add], ['DELETE', remove]] as const) for (const id of ids) {
    const r = await ask(env, `/guilds/${g}/members/${discordId}/roles/${id}`, method, undefined, 'Opus: kept in step with their account').catch(() => null);
    if (!r || !(r.ok || r.status === 204 || r.status === 404)) { ok = false; console.error('discord role', method, r?.status); if (r?.status === 429) return false; }
  }
  return ok;
}
/** Bring one member's roles in line. Quietly does nothing while role sync is off. */
export async function syncMember(env: Env, userId: string, card?: boolean): Promise<boolean> {
  if (!linkOn(env)) return false;
  const set = await serverSettings(env);
  if (!set.sync) return false;
  const mine = await myDiscord(env, userId);
  if (!mine) return false;
  const them = await memberOf(env, mine.id);
  if (them && card !== undefined) them.shown = card; // just changed: storage may still answer with the old one
  let verified = false, specialties: string[] = [];
  if (them?.shown) {
    const p = await ownProfile(env, userId), l = p ? (await publicMusicians(env.DB, p.id))[0] : null;
    if (l) { verified = l.verification === 'verified'; specialties = [l.primarySpecialty, ...l.specialties]; }
  }
  return apply(env, mine.id, rolesFor({ inside: !!them, shown: !!them?.shown, verified, specialties }), set).catch(() => false);
}
/**
 * Someone disconnected, left Opus or lost access: the roles that say otherwise go. It is written down first, so if
 * Discord is slow, down, or role sync is off for now, the timer still does it.
 */
export async function clearMember(env: Env, discordId: string): Promise<void> {
  if (!linkOn(env) || !ID.test(discordId)) return;
  const set = await serverSettings(env);
  if (!set.map.member) return;
  await env.WAITLIST.put('dc:clear:' + discordId, '1', { expirationTtl: 30 * 86_400 });
  if (set.sync) await apply(env, discordId, new Set(), set).catch(() => false);
}
/** Its own five-minute timer (wrangler.jsonc), a few members in turn by the clock, so nothing is written to remember the place. At most about 35 calls a pass; Cloudflare allows 50. */
export const PER_SWEEP = 4;
export async function sweepRoles(env: Env, t = now()): Promise<number> {
  if (!linkOn(env)) return 0;
  const set = await serverSettings(env), tick = Math.floor(t / 300_000);
  // Someone may add Core Collective to the server's onboarding after the door was opened: then anyone could take it, so it closes.
  if (set.door && set.map.core && tick % 6 === 3) {
    const open = await handGiven(env, set.map.core).then(() => true, (e) => !(e instanceof HttpError && e.status === 400));
    if (!open) { set.door = null; await save(env, set); await audit(env.DB, null, 'discord.server.door', { on: false, why: 'onboarding' }); }
  }
  if (!set.sync) return 0;
  if (tick % 6 === 0) {
    const { keys } = await env.WAITLIST.list({ prefix: 'dc:clear:', limit: 3 });
    for (const k of keys) {
      const id = k.name.slice(9), back = await env.WAITLIST.get(`dc:d:${id}`);
      // Linked again, or linked still but out of Opus: bring that member in line instead. The note goes only once it is done.
      if (back ? await syncMember(env, back) : await apply(env, id, new Set(), set).catch(() => false)) await env.WAITLIST.delete(k.name);
    }
  }
  const all = await linkedMembers(env), turns = Math.ceil(all.length / PER_SWEEP) || 1, at = (tick % turns) * PER_SWEEP;
  const mine = all.slice(at, at + PER_SWEEP);
  for (const [userId] of mine) await syncMember(env, userId);
  return mine.length;
}

/** Which roles Opus may give here, for the settings page. */
export const givenKeys = GIVEN.map((r) => r.key);
