/**
 * What the Opus bot answers when someone in the server uses a command or presses a button. Discord sends each one to
 * POST /api/discord/interactions, signed; nothing is read before the signature is checked. Every answer is seen only by
 * the person who asked. Discord waits three seconds, so an answer here comes from Opus's own data and never calls Discord.
 */
import { listOpenSessions } from './open-sessions';
import { hiddenOwners } from './directory';
import { discordFetch } from './discord';
import { guildId, linkOn } from './discord-link';
import { cardFor, doorFor, memberOf, ownProfile, syncMember } from './discord-ecosystem';
import { earlyAccess } from './access';
import { limit } from './ratelimit';
import { HttpError, now } from './util';
import { EPHEMERAL, connectFirst, goal, goals, hello, home, noCard, profileCard, sessionList, signedByDiscord, sorry, type Reply } from '@/lib/discord-ecosystem';

const PUB = 'dc:pubkey', HEX = /^[0-9a-f]{64}$/i;
let askedAt = 0, known: { app: string; key: string } | null = null;
/** The app's public key: from the settings, else asked from Discord with the bot once and kept. Public, not a secret. */
async function publicKey(env: Env): Promise<string> {
  if (HEX.test(env.DISCORD_PUBLIC_KEY ?? '')) return env.DISCORD_PUBLIC_KEY!;
  const id = env.DISCORD_CLIENT_ID ?? '', saved = known?.app === (env.DISCORD_CLIENT_ID ?? '') ? known : await env.WAITLIST.get<{ app: string; key: string }>(PUB, 'json').catch(() => null);
  if (saved?.app === id && HEX.test(saved.key)) { known = saved; return saved.key; }
  // Anyone can knock here, so Discord is asked at most once every ten seconds until it has answered.
  if (now() - askedAt < 10_000) return '';
  askedAt = now();
  const r = await discordFetch('https://discord.com/api/v10/applications/@me', { headers: { authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, signal: AbortSignal.timeout(2000) }, true);
  const app = r.ok ? ((await r.json()) as { id?: string; verify_key?: string }) : null;
  if (!app || app.id !== id || !HEX.test(app.verify_key ?? '')) return '';
  known = { app: id, key: app.verify_key! };
  await env.WAITLIST.put(PUB, JSON.stringify({ app: id, key: app.verify_key }));
  return app.verify_key!;
}

interface Person { user?: { id?: string; username?: string; global_name?: string | null }; roles?: string[] }
export interface Interaction {
  type?: number; id?: string; application_id?: string; guild_id?: string; member?: Person; message?: { flags?: number };
  data?: { name?: string; type?: number; custom_id?: string; target_id?: string; options?: { name: string; value?: unknown }[] };
}

/** 401 = not signed by Discord. Otherwise the answer Discord expects. */
export async function answer(env: Env, request: Request, body: string, origin: string, later: (p: Promise<unknown>) => void): Promise<{ status: number; body: unknown }> {
  const key = linkOn(env) ? await publicKey(env).catch(() => '') : '';
  if (!key || !(await signedByDiscord(key, request.headers.get('x-signature-ed25519'), request.headers.get('x-signature-timestamp'), body))) return { status: 401, body: { error: 'Not signed by Discord.' } };
  let i: Interaction;
  try { i = JSON.parse(body) as Interaction; } catch { return { status: 400, body: { error: 'Unreadable.' } }; }
  if (i.application_id && i.application_id !== env.DISCORD_CLIENT_ID) return { status: 401, body: { error: 'Another app.' } };
  if (i.type === 1) return { status: 200, body: { type: 1 } };
  if (i.type !== 2 && i.type !== 3) return { status: 400, body: { error: 'Not something Opus answers.' } };
  let reply: Reply;
  try { reply = await respond(env, i, origin, later); }
  catch (e) { if (!(e instanceof HttpError)) console.error('discord interaction', e); reply = sorry(e instanceof HttpError && e.status === 429 ? 'One moment, then try again.' : undefined); }
  // A press inside an answer only this person sees changes that answer; anything else gets a new one only they see.
  const own = i.type === 3 && ((i.message?.flags ?? 0) & EPHEMERAL) !== 0;
  return { status: 200, body: own ? { type: 7, data: { ...reply, content: '' } } : { type: 4, data: { ...reply, flags: EPHEMERAL } } };
}

async function respond(env: Env, i: Interaction, site: string, later: (p: Promise<unknown>) => void): Promise<Reply> {
  const who = i.member?.user?.id ?? '';
  if (i.guild_id !== guildId(env) || !/^\d{5,25}$/.test(who)) return sorry('This works in the Opus Collective server.');
  await limit(env.DB, 'dc-press:' + who, 30, 60_000);
  const op = i.type === 3 ? i.data?.custom_id ?? '' : i.data?.type === 2 ? 'op:view' : 'op:' + (i.data?.name === 'opus' ? 'me' : i.data?.name ?? '');
  if (op === 'op:blueprint') return goals();
  if (op.startsWith('op:goal:')) return goal(site, op.slice(8)) ?? goals();

  const me = await memberOf(env, who);
  if (op === 'op:me') {
    if (me) {
      later(syncMember(env, me.id));
      const p = await ownProfile(env, me.id);
      return home(site, { name: p?.name ?? me.name, handle: p?.handle ?? null, shown: me.shown });
    }
    if (!earlyAccess(env)) return hello(site, 'open', null);
    const door = await doorFor(env, { id: who, name: String(i.member?.user?.global_name || i.member?.user?.username || 'member'), roles: i.member?.roles ?? [] });
    return hello(site, door.path ? 'invited' : door.used ? 'connect' : 'private', door.path);
  }
  // Below here is members' own: someone who isn't on Opus is told how to get in, never what is there.
  if (!me) return connectFirst(site);
  if (op === 'op:sessions') {
    const t = now(), [list, hidden] = await Promise.all([listOpenSessions(env.DB, null, t, 40), hiddenOwners(env, me.id)]);
    const open = list.filter((s) => s.remote && !hidden.has(s.host.userId)).map((s) => ({ title: s.title, host: s.host.name, href: s.href, live: s.startAt <= t, startAt: s.startAt, left: s.left, looking: s.lookingFor }));
    return sessionList(site, open.sort((a, b) => Number(b.live) - Number(a.live) || a.startAt - b.startAt));
  }
  if (op === 'op:profile' || op === 'op:view') {
    const target = String((i.data?.target_id ?? i.data?.options?.find((o) => o.name === 'member')?.value) ?? who);
    const c = await cardFor(env, me.id, target);
    return c ? profileCard(site, c) : target === who ? sorry('Your profile isn’t listed on Opus yet. Finish it, and check that “Show me in World” is on.') : noCard();
  }
  return sorry('That isn’t something Opus does.');
}
