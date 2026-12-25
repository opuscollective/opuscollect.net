/**
 * The rules between Opus and its Discord, with no Discord and no database in them (tests/discord-ecosystem.test.ts):
 * comparing the real server with src/data/discord-server.ts, which roles Opus may give, who the bot answers and what
 * it says. What talks to Discord is src/server/discord-ecosystem.ts and src/server/discord-interactions.ts.
 */
import { BLUEPRINT, CHANNELS, INTRO, ROLES, type ChannelKind, type RolePlan } from '../data/discord-server.ts';
import { SPECIALTY_BY_ID, familyOf } from '../data/taxonomy.ts';

export interface SrvRole { id: string; name: string; position: number; permissions: string; managed?: boolean; tags?: { bot_id?: string } }
export interface SrvChannel { id: string; name: string; type: number; parent_id?: string | null; position?: number; permission_overwrites?: { id: string; type: number; allow: string; deny: string }[] }

const bit = (n: number) => 1n << BigInt(n);
/** Permissions that let someone change the server, other people or other people's messages. A role with any is never Opus's to give. */
const POWER: [bigint, string][] = [
  [bit(3), 'Administrator'], [bit(5), 'Manage Server'], [bit(28), 'Manage Roles'], [bit(4), 'Manage Channels'], [bit(1), 'Kick Members'], [bit(2), 'Ban Members'],
  [bit(40), 'Time Out Members'], [bit(13), 'Manage Messages'], [bit(29), 'Manage Webhooks'], [bit(30), 'Manage Expressions'], [bit(33), 'Manage Events'], [bit(34), 'Manage Threads'],
  [bit(27), 'Manage Nicknames'], [bit(17), 'Mention Everyone'], [bit(7), 'View Audit Log'], [bit(19), 'View Server Insights'], [bit(41), 'View Subscription Insights'],
  [bit(22), 'Mute Members'], [bit(23), 'Deafen Members'], [bit(24), 'Move Members'], [bit(51), 'Pin Messages'], [bit(52), 'Bypass Slowmode'],
];
const toBits = (s: string) => { try { return BigInt(s); } catch { return ~0n; } };
/** The powerful permissions a role carries, by name. Unreadable permissions count as all of them. */
export const powersOf = (permissions: string): string[] => { const p = toBits(permissions); return POWER.filter(([b]) => (p & b) !== 0n).map(([, n]) => n); };

const VIEW = bit(10);
/** What a role opens inside a channel that everyone else there doesn't have: power, a hidden channel, or anything else. '' = nothing. */
export function opensBeyond(roleId: string, guildId: string, channels: SrvChannel[], everyone = String(VIEW)): string {
  for (const c of channels) {
    const o = c.permission_overwrites?.find((x) => x.id === roleId);
    if (!o) continue;
    const power = powersOf(o.allow)[0];
    if (power) return power + ' in ' + c.name;
    const all = c.permission_overwrites?.find((x) => x.id === guildId);
    const shut = all ? (toBits(all.deny) & VIEW) !== 0n || ((toBits(everyone) & VIEW) === 0n && (toBits(all.allow) & VIEW) === 0n) : (toBits(everyone) & VIEW) === 0n;
    if (shut && (toBits(o.allow) & VIEW) !== 0n) return 'a way into ' + c.name + ', which is hidden from everyone else';
    const theirs = (toBits(everyone) & ~toBits(all?.deny ?? '0')) | toBits(all?.allow ?? '0');
    if ((toBits(o.allow) & ~theirs) !== 0n) return 'more than everyone else has in ' + c.name;
  }
  return '';
}
/** Why Opus must not give this role; '' = it may. Asked when an admin picks it and again every time before Opus uses it. */
export function whyNotGive(role: SrvRole | undefined, guildId: string, botTop: number, channels: SrvChannel[] = [], everyone?: string): string {
  if (!role) return 'That role is no longer in the server.';
  if (role.id === guildId) return 'That is everyone’s role.';
  if (role.managed) return 'That role belongs to another app.';
  const powers = powersOf(role.permissions);
  if (powers.length) return 'That role carries ' + powers.slice(0, 2).join(' and ') + '. Opus only gives roles with no power over the server.';
  // Server-wide too: in a server that hides its channels from everyone, one "View Channels" on a role opens them all.
  if ((toBits(role.permissions) & ~toBits(everyone ?? '0')) !== 0n) return 'That role carries permissions everyone else doesn’t have. Clear them in Server Settings, Roles, or make a new one.';
  const opens = opensBeyond(role.id, guildId, channels, everyone);
  if (opens) return 'That role carries ' + opens + '. Opus only gives roles that open nothing extra.';
  if (role.position >= botTop) return 'That role is above the Opus bot’s own role. Move it below in Server Settings, Roles.';
  return '';
}
/** The highest place among the bot's roles. */
export const topOf = (roles: SrvRole[], mine: string[]) => roles.reduce((m, r) => (mine.includes(r.id) ? Math.max(m, r.position) : m), 0);

/** Roles Opus gives and takes by itself. The team's and the hand-given ones are not in it, so they can never be. */
export const GIVEN = ROLES.filter((r) => r.owner === 'opus');
/** Roles an admin may point Opus at: those, and Core Collective, which is only ever read (it can open the door). */
export const MAPPABLE = ROLES.filter((r) => r.owner === 'opus' || r.key === 'core');

const wrote = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}&]+/gu, ' ').trim();
/** A role or channel's name without decoration: "『🎧』producer・" is "producer". */
export const plainName = wrote;
const named = (name: string, plan: { name: string; aka: string[] }) => { const n = wrote(name); return n === wrote(plan.name) ? 2 : plan.aka.some((a) => wrote(a) === n) ? 1 : 0; };
function match<T extends { name: string }>(list: T[], plan: { name: string; aka: string[] }): T | null {
  return list.find((x) => named(x.name, plan) === 2) ?? list.find((x) => named(x.name, plan) === 1) ?? null;
}

const KIND: Record<number, ChannelKind> = { 0: 'text', 2: 'voice', 4: 'category', 5: 'news', 13: 'stage', 15: 'forum', 16: 'forum' };
export const channelKind = (t: number): ChannelKind | 'other' => KIND[t] ?? 'other';
const talk = (k: string) => (k === 'text' || k === 'news' || k === 'forum' ? 'talk' : k);

export type Verdict = 'keep' | 'rename' | 'add';
export interface Compared { key: string; name: string; what: string; verdict: Verdict; now: string | null; id: string | null; note: string }
export interface Diff { roles: Compared[]; channels: Compared[]; otherRoles: { id: string; name: string; powers: string[] }[]; otherChannels: { id: string; name: string; kind: string; under: string }[]; deletes: 0 }
/**
 * The plan beside the real server. It never proposes removing anything: whatever the plan doesn't name is listed as
 * "yours to decide", because Opus can't tell what a channel means to the people in it.
 */
export function compareServer(roles: SrvRole[], channels: SrvChannel[], guildId: string, chosen: Record<string, string> = {}, opusRooms: ReadonlySet<string> = new Set()): Diff {
  const line = (p: { key: string; name: string; what: string }, hit: { id: string; name: string } | null, note = ''): Compared =>
    ({ key: p.key, name: p.name, what: p.what, id: hit?.id ?? null, now: hit?.name ?? null, verdict: !hit ? 'add' : hit.name === p.name ? 'keep' : 'rename', note });
  const own = roles.filter((r) => r.id !== guildId && !r.managed);
  const usedR = new Set<string>(), usedC = new Set<string>();
  const outR = ROLES.map((p) => {
    const free = own.filter((r) => !usedR.has(r.id));
    const hit = own.find((r) => r.id === chosen[p.key]) ?? match(free, p);
    if (hit) usedR.add(hit.id);
    const powers = hit && p.family !== 'team' ? powersOf(hit.permissions) : [];
    return line(p, hit, powers.length ? 'Carries ' + powers.slice(0, 2).join(' and ') : '');
  });
  const outC = CHANNELS.map((p) => {
    const hit = match(channels.filter((c) => !usedC.has(c.id) && talk(channelKind(c.type)) === talk(p.kind)), p);
    if (hit) usedC.add(hit.id);
    const kind = hit ? channelKind(hit.type) : p.kind;
    return line(p, hit, hit && kind !== p.kind ? 'Is a ' + kind + ' channel; the plan has a ' + p.kind : '');
  });
  const under = (id?: string | null) => channels.find((c) => c.id === id)?.name ?? '';
  return {
    roles: outR, channels: outC, deletes: 0,
    otherRoles: own.filter((r) => !usedR.has(r.id)).sort((a, b) => b.position - a.position).map((r) => ({ id: r.id, name: r.name, powers: powersOf(r.permissions) })),
    otherChannels: channels.filter((c) => !usedC.has(c.id) && !opusRooms.has(c.id)).map((c) => ({ id: c.id, name: c.name, kind: channelKind(c.type), under: under(c.parent_id) })),
  };
}

export const LIMITS = { channels: 500, perCategory: 50, roles: 250 } as const;
export type Load = 'fine' | 'watch' | 'soon' | 'near' | 'full';
export interface Capacity { used: number; max: number; pct: number; load: Load }
/** 60, 75, 85 and 95 percent are where someone should look, plan, act, and stop opening rooms. */
export function capacity(used: number, max: number): Capacity {
  const pct = max > 0 ? Math.round((used / max) * 100) : 0, p = max > 0 ? used / max : 0;
  return { used, max, pct, load: p >= .95 ? 'full' : p >= .85 ? 'near' : p >= .75 ? 'soon' : p >= .6 ? 'watch' : 'fine' };
}

/** What Opus knows about a member that a role may say. `shown` = they switched on "Show my Opus profile in Discord". */
export interface MemberFacts { inside: boolean; shown: boolean; verified: boolean; specialties: string[] }
/** The specialty role for one Opus specialty: an exact one first, then its family, then its discipline. */
export function specialtyRole(id: string): string | null {
  const def = SPECIALTY_BY_ID.get(id);
  if (!def) return null;
  const list = ROLES.filter((r) => r.family === 'specialty');
  const by = (f: (r: RolePlan) => boolean) => list.find(f)?.key ?? null;
  return by((r) => !!r.specialties?.includes(id)) ?? by((r) => !!r.specialties?.includes(familyOf(id))) ?? by((r) => !!r.disciplines?.includes(def.disciplines[0]));
}
/** The role keys a member should hold. Someone who is out holds none; what describes them needs their own yes. */
export function rolesFor(f: MemberFacts): Set<string> {
  const out = new Set<string>();
  if (!f.inside) return out;
  out.add('member');
  if (!f.shown) return out;
  if (f.verified) out.add('verified');
  for (const s of f.specialties.slice(0, 3)) { const k = specialtyRole(s); if (k) out.add(k); }
  return out;
}
/**
 * What to change for one person. Only roles an admin pointed Opus at are looked at. Giving asks `may` again; taking back
 * never does: a role that has since been opened up is the one that must come off. Specialty roles are only ever added: the same role can be the member's own answer in onboarding, and
 * that answer is not Opus's to take away.
 */
export function roleChanges(want: Set<string>, holds: string[], chosen: Record<string, string>, may: (id: string) => boolean): { add: string[]; remove: string[] } {
  const add = new Set<string>(), remove = new Set<string>(), keep = new Set<string>();
  for (const r of GIVEN) {
    const id = chosen[r.key];
    if (!id) continue;
    if (want.has(r.key)) { keep.add(id); if (!holds.includes(id) && may(id)) add.add(id); }
    else if (r.family !== 'specialty' && holds.includes(id)) remove.add(id);
  }
  return { add: [...add], remove: [...remove].filter((id) => !keep.has(id)) };
}

// ---- What the bot says. Discord's own shapes: buttons with a link (style 5) or an id (1 to 4), rows of up to five.

export interface Button { type: 2; style: number; label: string; url?: string; custom_id?: string }
export interface Reply { content?: string; embeds?: Record<string, unknown>[]; components?: { type: 1; components: Button[] }[]; allowed_mentions: { parse: never[] }; flags?: number }
export const EPHEMERAL = 64;
const link = (label: string, url: string): Button => ({ type: 2, style: 5, label: label.slice(0, 80), url });
const press = (label: string, custom_id: string, style = 2): Button => ({ type: 2, style, label: label.slice(0, 80), custom_id });
const rows = (b: Button[]) => { const out: { type: 1; components: Button[] }[] = []; for (let i = 0; i < b.length; i += 5) out.push({ type: 1, components: b.slice(i, i + 5) }); return out; };
const INK = 0xf4f4f4;
const say = (embed: { title?: string; description?: string; url?: string; footer?: string }, buttons: Button[] = []): Reply => ({
  embeds: [{ color: INK, ...(embed.title ? { title: embed.title.slice(0, 256) } : {}), ...(embed.description ? { description: embed.description.slice(0, 2000) } : {}), ...(embed.url ? { url: embed.url } : {}), ...(embed.footer ? { footer: { text: embed.footer.slice(0, 200) } } : {}) }],
  components: rows(buttons), allowed_mentions: { parse: [] },
});
/** A member's own words inside a Discord message: no formatting, no mentions, no links that look like something else. */
export const quiet = (s: string, max = 100) => s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/([\\`*_~|<>[\]()#@:/-])/g, '\\$1');

/** The one message that stays in the server. The buttons answer only the person who pressed them. */
export const panel = (site: string): Reply => say(
  { title: INTRO.title, description: INTRO.lead + '\n\n' + INTRO.body + '\n\n' + INTRO.line },
  [press('My Opus', 'op:me', 1), press('The Blueprint', 'op:blueprint'), link('Open Opus', site + '/')],
);

export type Door = 'invited' | 'connect' | 'private' | 'open';
/** Someone whose Discord isn't connected to Opus. `invite` is their own single-use invitation, when they have one. */
export function hello(site: string, door: Door, invite: string | null): Reply {
  const connect = link('I’m already on Opus', site + '/account/discord');
  if (door === 'invited' && invite) return say({ title: 'You’re invited.', description: 'Opus is where your profile, your work and your Sessions live. This invitation is yours and works once.' }, [link('Create my profile', site + invite), connect]);
  if (door === 'connect') return say({ title: 'Connect your Discord.', description: 'Your invitation has been used. Connect this Discord to your Opus account and it knows you here.' }, [connect]);
  if (door === 'open') return say({ title: 'Create your Opus profile.', description: 'Opus is where your profile, your work and your Sessions live.' }, [link('Create my profile', site + '/sign-up'), connect]);
  return say({ title: 'Opus is in private early access.', description: 'It is where profiles, work and Sessions live. Joining takes an invitation, or you can ask for one.' }, [link('Enter an invitation', site + '/sign-up'), connect]);
}
export function home(site: string, me: { name: string; handle: string | null; shown: boolean }): Reply {
  return say(
    { title: me.handle ? quiet(me.name) : 'Your Opus account is connected.', description: me.handle ? (me.shown ? 'Members can open your Opus profile from here.' : 'Your Opus profile isn’t shown here. You choose that in settings.') : 'Your profile isn’t live yet. It takes a photo, a name, what you do and your city.' },
    [me.handle ? link('My profile', site + '/' + me.handle) : link('Finish my profile', site + '/start'), link('Start a Session', site + '/sessions/new'), press('Open Sessions', 'op:sessions'), press('The Blueprint', 'op:blueprint'), link('Discord settings', site + '/account/discord')],
  );
}
/** One answer for every reason a profile can't be shown. (Who is on Opus at all shows only through the Opus Member role, once an admin turns role sync on.) */
export const noCard = (): Reply => say({ description: 'There’s no Opus profile to show for them.' });
export const connectFirst = (site: string): Reply => say({ description: 'Connect your Opus account to see this.' }, [press('My Opus', 'op:me', 1), link('Connect', site + '/account/discord')]);
export interface Card { name: string; handle: string; role: string; city: string; tagline: string; verified: boolean }
/** Verified stands in the footer, where nothing a member types can appear. */
export const profileCard = (site: string, c: Card): Reply => say(
  { title: quiet(c.name), ...(c.verified ? { footer: 'Verified on Opus' } : {}), url: site + '/' + c.handle, description: [[c.role, c.city].filter(Boolean).map((x) => quiet(x)).join(' · '), c.tagline ? quiet(c.tagline, 160) : ''].filter(Boolean).join('\n') },
  [link('Open profile', site + '/' + c.handle)],
);
export interface SessionLine { title: string; host: string; href: string; live: boolean; startAt: number; left: number; looking: string }
export function sessionList(site: string, list: SessionLine[]): Reply {
  if (!list.length) return say({ title: 'No open Sessions right now.', description: 'Start one and it shows here.' }, [link('Start a Session', site + '/sessions/new')]);
  const row = (s: SessionLine) => '**' + quiet(s.title, 80) + '**\n' + [quiet(s.host, 40), s.live ? 'Live now' : '<t:' + Math.floor(s.startAt / 1000) + ':f>', s.left > 0 ? s.left + (s.left === 1 ? ' place' : ' places') : 'Full', s.looking ? 'Looking for ' + quiet(s.looking, 60) : ''].filter(Boolean).join(' · ');
  return say({ title: 'Open Sessions', description: list.slice(0, 4).map(row).join('\n\n') }, [...list.slice(0, 4).map((s) => link(s.title.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Session', site + s.href)), link('Start a Session', site + '/sessions/new')]);
}
export const goals = (): Reply => say({ title: 'What do you need help with?', description: INTRO.line }, BLUEPRINT.map((g) => press(g.label, 'op:goal:' + g.key)));
export function goal(site: string, key: string): Reply | null {
  const g = BLUEPRINT.find((x) => x.key === key);
  return g ? say({ title: g.label, description: g.line + '\n\n' + g.steps.map((s, i) => i + 1 + '. ' + s.text).join('\n') }, [...g.steps.map((s) => link(s.label, site + s.path)), press('Another goal', 'op:blueprint')]) : null;
}
export const sorry = (text = 'That didn’t work. Try again in a moment.'): Reply => say({ description: text });

/** What the bot offers in the Opus server. Only what works today. */
export const COMMANDS = [
  { name: 'opus', type: 1, description: 'Your Opus: profile, Sessions and settings', contexts: [0], integration_types: [0] },
  { name: 'sessions', type: 1, description: 'Open Sessions on Opus', contexts: [0], integration_types: [0] },
  { name: 'blueprint', type: 1, description: 'Pick a goal and get the next steps', contexts: [0], integration_types: [0] },
  { name: 'profile', type: 1, description: 'Open a member’s Opus profile', contexts: [0], integration_types: [0], options: [{ type: 6, name: 'member', description: 'Whose profile', required: false }] },
  { name: 'View Opus Profile', type: 2, contexts: [0], integration_types: [0] },
] as const;

const hex = (s: string): Uint8Array<ArrayBuffer> | null => { if (!/^(?:[0-9a-f]{2})+$/i.test(s)) return null; const out = new Uint8Array(s.length / 2); for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16); return out; };
/** Did Discord sign this? Ed25519 over the timestamp and the exact bytes received; a stamp more than five minutes off is refused. */
export async function signedByDiscord(publicKey: string, signature: string | null, stamp: string | null, body: string, at = Date.now()): Promise<boolean> {
  const key = hex(publicKey), sig = hex(signature ?? '');
  if (!key || key.length !== 32 || !sig || sig.length !== 64 || !stamp || !/^\d{1,12}$/.test(stamp)) return false;
  if (Math.abs(at - Number(stamp) * 1000) > 300_000) return false;
  try {
    const k = await crypto.subtle.importKey('raw', key, { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, k, sig, new TextEncoder().encode(stamp + body));
  } catch { return false; }
}
