/**
 * Automatic status, the server's side (Bogo 2026-12-24). Rules and the list of music apps: src/lib/studio.ts.
 *
 * One function does the work, `studioCheck`, and it is only ever called by the member's OWN open page (the shell's
 * beat, src/scripts/presence-beat.ts): no timer and no other member can start it. So with Opus closed nothing is
 * asked of Discord and nothing is shown; the last automatic status ends by itself within six minutes.
 *
 * Where things live (no migration):
 * - the opt-in is `studio` on the member's own Discord link in KV (`dc:u:<userId>`): 'on' or 'app'; absent = off;
 * - the status itself is the member's own row in `member_presence` (0051) with kind 'studio', so every rule Online
 *   already has applies unchanged: connections only, only while they are online, never while invisible;
 * - a status the member set themselves always wins: while one is running the automatic one is not written.
 *
 * Discord must have given the Opus bot the Presence intent (a switch in Discord's developer portal, Bogo's to turn on).
 * Until then the switch is not offered at all (`studioOffered`).
 */
import { myDiscord, guildId, linkOn, type MyDiscord } from './discord-link.ts';
import { discordFetch } from './discord.ts';
import { gatewayOn, gatewayPresence } from './gateway.ts';
import { presenceReady } from './online.ts';
import { invisibleUsers } from './status.ts';
import type { SessionUser } from './session.ts';
import { HttpError, now } from './util.ts';
import { hasPresenceIntent, isStudioShare, studioLabel, STUDIO_TTL_MS, type StudioAnswer, type StudioShare } from '../lib/studio.ts';

const API = 'https://discord.com/api/v10';
const INTENT_KEY = 'dc:pint';
let intentMemo: { at: number; v: boolean | null } | null = null;

/** `DISCORD_PRESENCE=0` switches automatic status off without a deploy of code. */
export const studioOn = (env: Env) => linkOn(env) && gatewayOn(env) && env.DISCORD_PRESENCE !== '0';

/**
 * Has Discord given the bot the Presence intent? Read from the application's own flags (no member is involved),
 * remembered ten minutes. Null = Discord could not be asked. `fresh` is for the admin's line on /account/discord.
 */
export async function presenceIntent(env: Env, fresh = false): Promise<boolean | null> {
  if (!studioOn(env)) return false;
  const t = now();
  if (!fresh && intentMemo && t - intentMemo.at < 600_000) return intentMemo.v;
  if (!fresh) {
    const saved = await env.WAITLIST.get(INTENT_KEY).catch(() => null);
    if (saved === '1' || saved === '0') { intentMemo = { at: t, v: saved === '1' }; return intentMemo.v; }
  }
  let v: boolean | null = null;
  try {
    const r = await discordFetch(`${API}/applications/@me`, { headers: { authorization: `Bot ${env.DISCORD_BOT_TOKEN}` }, signal: AbortSignal.timeout(4000) });
    if (r.ok) v = hasPresenceIntent(((await r.json()) as { flags?: unknown }).flags);
  } catch { /* asked again later */ }
  intentMemo = { at: t, v };
  if (v !== null) await env.WAITLIST.put(INTENT_KEY, v ? '1' : '0', { expirationTtl: 600 }).catch(() => undefined);
  return v;
}

/** Whether the switch may be drawn for anyone on this build: Discord is set up, 0051 is here and the intent is given. */
export async function studioOffered(env: Env): Promise<boolean> {
  return studioOn(env) && (await presenceReady(env.DB)) && (await presenceIntent(env)) === true;
}

export const studioOf = (mine: MyDiscord | null | undefined): StudioShare => (mine && isStudioShare(mine.studio) ? mine.studio : 'off');

const clearAuto = (db: D1Database, userId: string, t: number) =>
  db.prepare("UPDATE member_presence SET kind = NULL, text = '', status_at = NULL, status_until = NULL, updated_at = ?2 WHERE user_id = ?1 AND kind = 'studio'").bind(userId, t).run().catch(() => undefined);
/** Leaving (Discord disconnected, account deleted): nothing automatic stays behind. */
export const forgetStudio = async (env: Env, userId: string) => { if (await presenceReady(env.DB)) await clearAuto(env.DB, userId, now()); };

/** The member's own switch. Only someone with Discord connected and a published profile can turn it on; off always works. */
export async function setStudio(env: Env, user: SessionUser, share: unknown): Promise<StudioShare> {
  if (!isStudioShare(share)) throw new HttpError(400, 'That setting isn’t one Opus knows.');
  const mine = await myDiscord(env, user.id);
  if (share !== 'off') {
    if (!mine) throw new HttpError(400, 'Connect your Discord first.');
    if (!(await studioOffered(env))) throw new HttpError(503, 'Automatic status isn’t available right now.');
    if (!user.emailVerified) throw new HttpError(403, 'Confirm your email first.');
    if (!(await env.DB.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first())) throw new HttpError(403, 'Publish your profile first.');
  }
  if (mine) await env.WAITLIST.put(`dc:u:${user.id}`, JSON.stringify({ ...mine, studio: share } satisfies MyDiscord));
  // Off, or the name no longer shared: what is showing must not outlive the choice.
  if (await presenceReady(env.DB)) await clearAuto(env.DB, user.id, now());
  return mine ? share : 'off';
}

/**
 * One check, for the member whose page is asking. Answers whether they are in the studio right now and keeps their
 * automatic status in step: written (six minutes ahead) on a yes, removed on a no. `yes` also means "this member is
 * here": the caller counts it as presence even when the page is behind the music app.
 */
export async function studioCheck(env: Env, user: SessionUser, t = now()): Promise<StudioAnswer> {
  if (!studioOn(env) || !(await presenceReady(env.DB))) return 'off';
  const mine = await myDiscord(env, user.id).catch(() => null);
  const share = studioOf(mine);
  // Off (or Discord disconnected): a check that raced the switch must not leave anything showing.
  if (!mine || share === 'off') { await clearAuto(env.DB, user.id, t); return 'off'; }
  const row = await env.DB.prepare('SELECT invisible, kind, status_at, status_until FROM member_presence WHERE user_id = ?').bind(user.id).first<{ invisible: number | null; kind: string | null; status_at: number | null; status_until: number | null }>();
  // Invisible: Discord is not even asked about them.
  if (row?.invisible || (await invisibleUsers(env, t).catch(() => new Set<string>([user.id]))).has(user.id)) { if (row?.kind === 'studio') await clearAuto(env.DB, user.id, t); return 'no'; }
  if ((await presenceIntent(env)) !== true) { if (row?.kind === 'studio') await clearAuto(env.DB, user.id, t); return 'no'; }
  const p = await gatewayPresence(env, guildId(env), mine.id);
  if (p.state === 'wait') return 'wait';
  // Refused although the application's flags said yes: read the flags again, so the switch is offered only where it works.
  if (p.state === 'refused') void presenceIntent(env, true).catch(() => undefined);
  const app = p.state === 'known' && p.live ? studioLabel(p.app) : '';
  const manual = !!row?.kind && row.kind !== 'studio' && (row.status_until ?? 0) > t;
  if (!app) { if (row?.kind === 'studio') await clearAuto(env.DB, user.id, t); return 'no'; }
  if (manual) return 'yes'; // their own words stand; the automatic one waits
  const at = row?.kind === 'studio' && (row.status_until ?? 0) > t ? row.status_at ?? t : t;
  await env.DB.prepare(`INSERT INTO member_presence (user_id, kind, text, status_at, status_until, updated_at) VALUES (?1, 'studio', ?2, ?3, ?4, ?5)
    ON CONFLICT (user_id) DO UPDATE SET kind = 'studio', text = excluded.text, status_at = excluded.status_at, status_until = excluded.status_until, updated_at = excluded.updated_at
    WHERE member_presence.kind IS NULL OR member_presence.kind = 'studio' OR COALESCE(member_presence.status_until, 0) <= ?5`)
    .bind(user.id, share === 'app' ? app : '', at, t + STUDIO_TTL_MS, t).run();
  return 'yes';
}

/** The page was behind another app, so the request itself did not count as being here; a "yes" does. */
export const markHere = (db: D1Database, user: SessionUser, t = now()) =>
  db.prepare('UPDATE sessions SET last_seen_at = ?1 WHERE id = ?2 AND last_seen_at < ?1').bind(t, user.sessionId).run().catch(() => undefined);
