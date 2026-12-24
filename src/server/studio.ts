/**
 * Automatic status, the server's side (Bogo 2026-12-24). Rules and the list of music apps: src/lib/studio.ts.
 *
 * One function does the work, `studioCheck`, and it is only ever called by the member's OWN open page (the shell's
 * beat, src/scripts/presence-beat.ts): no timer and no other member can start it. So with Opus closed nothing is
 * asked of Discord and nothing is shown; the last automatic status ends by itself within six minutes.
 *
 * Where things live (no migration):
 * - the opt-in is the member's own KV key `dc:st:<userId>`: 'on' or 'app'; anything else = off. Its own key, so no
 *   other save (the Discord link is rewritten whole) can bring an old choice back;
 * - switching off is final at once: KV may answer with an old choice for up to a minute and a check may be under way,
 *   so the member's row also carries a hold (no kind, `status_at` = when) that the automatic write refuses for a minute;
 * - the status itself is the member's own row in `member_presence` (0051) with kind 'studio', so every rule Online
 *   already has applies unchanged: connections only, only while they are online, never while invisible;
 * - a status the member set themselves always wins: while one is running the automatic one is not written.
 *
 * Discord must have given the Opus bot the Presence intent (a switch in Discord's developer portal, Bogo's to turn on).
 * Until then the switch is not offered at all (`studioOffered`).
 */
import { myDiscord, guildId, linkOn } from './discord-link.ts';
import { discordFetch } from './discord.ts';
import { gatewayOn, gatewayPresence } from './gateway.ts';
import { presenceReady } from './online.ts';
import { invisibleUsers } from './status.ts';
import type { SessionUser } from './session.ts';
import { HttpError, now } from './util.ts';
import { hasPresenceIntent, isStudioShare, studioLabel, STUDIO_TTL_MS, type StudioAnswer, type StudioShare } from '../lib/studio.ts';

const API = 'https://discord.com/api/v10';
const INTENT_KEY = 'dc:pint';
/** When the flags were last read again because of a refusal (once a minute at most). */
let refusedAt = 0;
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
  // Discord didn't answer: what was known stands, and it is asked again in half a minute.
  if (v === null) { intentMemo = { at: t - 570_000, v: intentMemo?.v ?? null }; return fresh ? null : intentMemo.v; }
  intentMemo = { at: t, v };
  await env.WAITLIST.put(INTENT_KEY, v ? '1' : '0', { expirationTtl: 600 }).catch(() => undefined);
  return v;
}

/** Whether the switch may be drawn for anyone on this build: Discord is set up, 0051 is here and the intent is given. */
export async function studioOffered(env: Env): Promise<boolean> {
  return studioOn(env) && (await presenceReady(env.DB)) && (await presenceIntent(env)) === true;
}

const choiceKey = (userId: string) => 'dc:st:' + userId;
/** The member's own choice. A read that fails is "off": Discord is then not asked. */
export async function studioOf(env: Env, userId: string): Promise<StudioShare> {
  const v = await env.WAITLIST.get(choiceKey(userId)).catch(() => null);
  return isStudioShare(v) ? v : 'off';
}

const clearAuto = (db: D1Database, userId: string, t: number) =>
  db.prepare("UPDATE member_presence SET kind = NULL, text = '', status_at = NULL, status_until = NULL, updated_at = ?2 WHERE user_id = ?1 AND kind = 'studio'").bind(userId, t).run().catch(() => undefined);
/** KV may serve an old choice for up to a minute; the hold outlasts it. */
const HOLD_MS = 65_000;
/** Remove what shows and refuse automatic writes for a minute. A status the member set themselves is left alone. */
const holdAuto = (db: D1Database, userId: string, t: number) =>
  db.prepare(`INSERT INTO member_presence (user_id, kind, text, status_at, status_until, updated_at) VALUES (?1, NULL, '', ?2, NULL, ?2)
    ON CONFLICT (user_id) DO UPDATE SET kind = NULL, text = '', status_at = ?2, status_until = NULL, updated_at = ?2
    WHERE member_presence.kind IS NULL OR member_presence.kind = 'studio' OR COALESCE(member_presence.status_until, 0) <= ?2`).bind(userId, t).run();
/** Leaving (Discord disconnected or changed, account deleted): nothing automatic stays behind. */
export async function forgetStudio(env: Env, userId: string) {
  await env.WAITLIST.delete(choiceKey(userId));
  if (await presenceReady(env.DB)) await holdAuto(env.DB, userId, now());
}

/** The member's own switch. Only someone with Discord connected and a published profile can turn it on; off always works. */
export async function setStudio(env: Env, user: SessionUser, share: unknown): Promise<StudioShare> {
  if (!isStudioShare(share)) throw new HttpError(400, 'That setting isn’t one Opus knows.');
  const was = await studioOf(env, user.id);
  if (share !== 'off') {
    if (!(await myDiscord(env, user.id))) throw new HttpError(400, 'Connect your Discord first.');
    if (!(await studioOffered(env))) throw new HttpError(503, 'Automatic status isn’t available right now.');
    if (!user.emailVerified) throw new HttpError(403, 'Confirm your email first.');
    if (!(await env.DB.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first())) throw new HttpError(403, 'Publish your profile first.');
  }
  await env.WAITLIST.put(choiceKey(user.id), share);
  if (await presenceReady(env.DB)) {
    // Sharing less (off, or no longer the app's name): what shows goes now, and no older check can put it back.
    if (share === 'off' || (share === 'on' && was === 'app')) await holdAuto(env.DB, user.id, now());
    else await env.DB.prepare("UPDATE member_presence SET status_at = NULL WHERE user_id = ? AND kind IS NULL").bind(user.id).run();
  }
  return share;
}

/**
 * One check, for the member whose page is asking. Answers whether they are in the studio right now and keeps their
 * automatic status in step: written (six minutes ahead) on a yes, removed on a no. `yes` also means "this member is
 * here": the caller counts it as presence even when the page is behind the music app.
 */
export async function studioCheck(env: Env, user: SessionUser, t = now()): Promise<StudioAnswer> {
  if (!studioOn(env) || !(await presenceReady(env.DB))) return 'off';
  const share = await studioOf(env, user.id);
  const mine = share === 'off' ? null : await myDiscord(env, user.id).catch(() => null);
  // Off (or Discord disconnected): a check that raced the switch must not leave anything showing.
  if (!mine || share === 'off') { await clearAuto(env.DB, user.id, t); return 'off'; }
  const row = await env.DB.prepare('SELECT invisible, kind, status_at, status_until FROM member_presence WHERE user_id = ?').bind(user.id).first<{ invisible: number | null; kind: string | null; status_at: number | null; status_until: number | null }>();
  // Invisible: Discord is not even asked about them.
  if (row?.invisible || (await invisibleUsers(env, t).catch(() => new Set<string>([user.id]))).has(user.id)) { if (row?.kind === 'studio') await clearAuto(env.DB, user.id, t); return 'no'; }
  const intent = await presenceIntent(env);
  if (intent === null) return 'wait'; // Discord couldn't be asked: nothing is changed on a guess
  if (!intent) { if (row?.kind === 'studio') await clearAuto(env.DB, user.id, t); return 'no'; }
  const p = await gatewayPresence(env, guildId(env), mine.id);
  if (p.state === 'wait') return 'wait';
  // Refused although the application's flags said yes: read the flags again, so the switch is offered only where it works.
  if (p.state === 'refused' && t - refusedAt > 60_000) { refusedAt = t; await presenceIntent(env, true).catch(() => undefined); }
  const app = p.state === 'known' && p.live ? studioLabel(p.app) : '';
  const manual = !!row?.kind && row.kind !== 'studio' && (row.status_until ?? 0) > t;
  if (!app) { if (row?.kind === 'studio') await clearAuto(env.DB, user.id, t); return 'no'; }
  if (manual) return 'yes'; // their own words stand; the automatic one waits
  const at = row?.kind === 'studio' && (row.status_until ?? 0) > t ? row.status_at ?? t : t;
  await env.DB.prepare(`INSERT INTO member_presence (user_id, kind, text, status_at, status_until, updated_at) VALUES (?1, 'studio', ?2, ?3, ?4, ?5)
    ON CONFLICT (user_id) DO UPDATE SET kind = 'studio', text = excluded.text, status_at = excluded.status_at, status_until = excluded.status_until, updated_at = excluded.updated_at
    WHERE (member_presence.kind IS NULL AND COALESCE(member_presence.status_at, 0) <= ?6) OR member_presence.kind = 'studio' OR (member_presence.kind IS NOT NULL AND COALESCE(member_presence.status_until, 0) <= ?5)`)
    .bind(user.id, share === 'app' ? app : '', at, t + STUDIO_TTL_MS, t, t - HOLD_MS).run();
  return 'yes';
}

/** The page was behind another app, so the request itself did not count as being here; a "yes" does. */
export const markHere = (db: D1Database, user: SessionUser, t = now()) =>
  db.prepare('UPDATE sessions SET last_seen_at = ?1 WHERE id = ?2 AND last_seen_at < ?1').bind(t, user.sessionId).run().catch(() => undefined);
