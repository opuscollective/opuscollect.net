/**
 * Account flows: sign up, sign in, email verification, password reset, password change,
 * account deletion. Every function validates input on the server; nothing trusts the browser.
 */
import { recordConsent, requireConsent } from './consent';
import { claim, earlyAccess, gate, INVITE_NEEDED, promoteIfAdmin, spend, unclaim } from './access';
import { isRevoked } from './revoke';
import { readMedia } from '@/lib/mediums';

/**
 * Codes on screen instead of by email: only where DEV_CODES=1 (local .dev.vars, or a preview Bogo chooses), never
 * production. Previews used to show them to anyone, which let a stranger sign in as any preview account.
 */
const devCodes = (env: Env) => env.DEV_CODES === '1' && env.SITE_ENV !== 'production';
import { track } from './track';
import type { AstroCookies } from 'astro';
import { DUMMY_HASH, hashPassword, passwordProblem, verifyPassword } from './password';
import { limit } from './ratelimit';
import { createSession, destroyOtherSessions, type SessionUser } from './session';
import { confirmCodeMail, loginCodeMail, resetPasswordMail, sendMail, type EmailResult } from './email';
import { checkTurnstile } from './turnstile';
import { HttpError, audit, isEmail, now, randomId, sha256 } from './util';

const MIN = 60_000;
const ENDED = 'Your access to Opus has ended.';
const RESET_TTL = 60 * MIN;

interface Ctx { env: Env; cookies: AstroCookies; request: Request; ip: string; origin: string; secure: boolean; /** Work that may finish after the answer (the Worker's waitUntil). */ later?: (p: Promise<unknown>) => void }

const normEmail = (e: unknown) => (typeof e === 'string' ? e.trim().toLowerCase() : '');

async function issueToken(db: D1Database, userId: string, purpose: 'verify_email' | 'reset_password', ttl: number) {
  // Only the newest link of each kind works.
  await db.prepare('UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL').bind(now(), userId, purpose).run();
  const token = randomId(32);
  await db.prepare('INSERT INTO auth_tokens (id, user_id, purpose, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), userId, purpose, now() + ttl, now()).run();
  return token;
}

/** Marks a token used and returns its user id, or null if invalid, expired or already used. */
async function consumeToken(db: D1Database, token: string, purpose: 'verify_email' | 'reset_password') {
  if (!token || token.length > 100) return null;
  const row = await db
    .prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ? AND purpose = ? AND used_at IS NULL AND expires_at > ? RETURNING user_id')
    .bind(now(), await sha256(token), purpose, now()).first<{ user_id: string }>();
  return row?.user_id ?? null;
}

const CODE_TTL_S = 10 * 60;
const CODE_TRIES = 5;
const sixDigits = () => String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0');

/**
 * Confirming an email is a 6-digit code typed during sign-up (Bogo, 2026-11-24), not a link to find later.
 * Codes live in KV for 10 minutes, hashed, with a try limit; only the newest one works. Outside production with
 * no email provider the code is also returned (devCode) so previews can be tested; production never returns it.
 */
export async function sendConfirmCode(ctx: Ctx, user: { id: string; email: string }): Promise<{ status: EmailResult | 'failed'; devCode?: string }> {
  const code = sixDigits();
  await ctx.env.WAITLIST.put(`confirm:${user.id}`, JSON.stringify({ h: await sha256(`${user.id}:${code}`), n: 0, exp: Date.now() + CODE_TTL_S * 1000 }), { expirationTtl: CODE_TTL_S });
  const status = await sendMail(ctx.env, confirmCodeMail(user.email, code));
  return { status, ...(status === 'logged' && devCodes(ctx.env) ? { devCode: code } : {}) };
}

export async function confirmWithCode(ctx: Ctx, user: SessionUser, body: { code?: unknown }) {
  const db = ctx.env.DB;
  if (user.emailConfirmed) return { ok: true as const };
  const code = typeof body.code === 'string' ? body.code.replace(/\D/g, '').slice(0, 6) : '';
  await limit(db, `confirm:user:${user.id}`, 20, 15 * MIN);
  const bad = () => new HttpError(400, 'That code didn’t work. Check it or send a new one.', 'code');
  const key = `confirm:${user.id}`;
  const rec = code.length === 6 ? await ctx.env.WAITLIST.get<{ h: string; n: number; exp: number }>(key, 'json') : null;
  if (!rec || rec.n >= CODE_TRIES || rec.exp < Date.now()) throw bad();
  if (rec.h !== (await sha256(`${user.id}:${code}`))) {
    await ctx.env.WAITLIST.put(key, JSON.stringify({ ...rec, n: rec.n + 1 }), { expirationTtl: Math.max(60, Math.ceil((rec.exp - Date.now()) / 1000)) });
    throw bad();
  }
  await ctx.env.WAITLIST.delete(key);
  await db.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?').bind(now(), now(), user.id).run();
  await audit(db, user.id, 'account.email_verified');
  await promoteIfAdmin(ctx.env, user.id);
  await track(ctx.env, user.id, 'email_confirmed');
  // Joined with Spotify: the code was typed in the session that brought the Spotify, so the same person holds both
  // and the held Spotify account is connected now (src/server/connected.ts releaseHold).
  await import('./connected').then((m) => m.releaseHold(ctx.env, user.id)).catch((e) => console.error('spotify hold', e instanceof Error ? e.message : 'error'));
  return { ok: true as const };
}

export async function register(ctx: Ctx, body: { email?: unknown; password?: unknown; agree?: unknown; adult?: unknown; turnstile?: unknown; access?: unknown }) {
  const db = ctx.env.DB;
  const email = normEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.', 'email');
  const pwErr = passwordProblem(password);
  if (pwErr) throw new HttpError(400, pwErr, 'password');
  requireConsent(body);
  // 60 an hour per address: a room of invited people on one Wi-Fi must be able to join together (staff demo); an invitation is still required.
  await limit(db, `register:ip:${ctx.ip}`, 60, 60 * MIN);
  await checkTurnstile(ctx.env, body.turnstile, ctx.ip);

  // Early access: no account without an invitation (src/server/access.ts). Asked first, so without one the answer is the
  // same whether or not the address already has an account; someone invited who is already a member is told to sign in.
  const invite = await gate(ctx.env, ctx.cookies, email, body.access);
  const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  // A team address passes without an invitation; whether it already has an account is not for a stranger to learn.
  if (existing && !invite && earlyAccess(ctx.env)) throw new HttpError(403, INVITE_NEEDED, 'invite');
  if (existing) throw new HttpError(409, 'An account with this email already exists. Try signing in or resetting your password.', 'email');
  await claim(ctx.env, invite);

  const id = randomId();
  const t = now();
  // The unique index on email decides between two sign-ups with the same address at once; the loser's place on the
  // invitation is given back, so a single-use link is never burned without an account.
  try {
    await db.prepare('INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, email, await hashPassword(password), t, t).run();
  } catch (e) {
    await unclaim(ctx.env, invite);
    if (/UNIQUE/i.test(String((e as Error)?.message ?? e))) throw new HttpError(409, 'An account with this email already exists. Try signing in or resetting your password.', 'email');
    throw e;
  }
  await recordConsent(ctx.env, id, 'email');
  await audit(db, id, 'account.created');
  await spend(ctx.env, ctx.cookies, id, invite);
  await track(ctx.env, id, 'account_created');
  await createSession(db, ctx.cookies, id, ctx.request.headers.get('user-agent'), ctx.secure);
  // The account exists now; a mail provider hiccup must not turn into "something went wrong" followed by "already exists".
  const sent = await sendConfirmCode(ctx, { id, email }).catch((e) => { console.error('confirm mail', e); return { status: 'failed' as const, devCode: undefined }; });
  return { id, email, email_status: sent.status, devCode: sent.devCode };
}

export async function login(ctx: Ctx, body: { email?: unknown; password?: unknown }) {
  const db = ctx.env.DB;
  const email = normEmail(body.email);
  const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
  await limit(db, `login:ip:${ctx.ip}`, 30, 15 * MIN);
  await limit(db, `login:email:${email}`, 8, 15 * MIN);
  const user = await db.prepare('SELECT id, password_hash FROM users WHERE email = ?').bind(email).first<{ id: string; password_hash: string }>();
  const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'That email and password don’t match an account.');
  // Only someone who knows the password learns this; without it the gate would bounce them back to sign-in in silence.
  if (await isRevoked(ctx.env, user.id)) throw new HttpError(403, ENDED);
  await createSession(db, ctx.cookies, user.id, ctx.request.headers.get('user-agent'), ctx.secure);
  await audit(db, user.id, 'account.signed_in');
  return { id: user.id };
}

/**
 * Sign in by emailed code. Always answers the same way so it can't reveal which emails have accounts.
 * Codes live in KV for 10 minutes, hashed, with a try limit. Outside production with no email provider,
 * the code is also returned (devCode) so previews can be tested; production never returns it.
 */
export async function requestLoginCode(ctx: Ctx, body: { email?: unknown }) {
  const db = ctx.env.DB;
  const email = normEmail(body.email);
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.', 'email');
  await limit(db, `code:ip:${ctx.ip}`, 60, 15 * MIN);
  await limit(db, `code:email:${email}`, 5, 15 * MIN);
  const user = await db.prepare('SELECT id, email FROM users WHERE email = ?').bind(email).first<{ id: string; email: string }>();
  if (!user) return { ok: true as const };
  const code = sixDigits();
  const issue = async () => {
    await ctx.env.WAITLIST.put(`login:${email}`, JSON.stringify({ h: await sha256(`${user.id}:${code}`), n: 0, exp: Date.now() + CODE_TTL_S * 1000 }), { expirationTtl: CODE_TTL_S });
    const sent = await sendMail(ctx.env, loginCodeMail(user.email, code));
    if (sent !== 'unconfigured') await audit(db, user.id, 'account.login_code_sent');
    return sent;
  };
  // With codes shown on screen (never production) the answer waits for the code. Everywhere else the email is written
  // after the answer has left: how long it takes, or a mail service that refuses, would say that the account exists.
  if (devCodes(ctx.env) || !ctx.later) { const sent = await issue(); return { ok: true as const, ...(sent === 'logged' && devCodes(ctx.env) ? { devCode: code } : {}) }; }
  ctx.later(issue().catch((e) => console.error('login code mail', e)));
  return { ok: true as const };
}

export async function loginWithCode(ctx: Ctx, body: { email?: unknown; code?: unknown }) {
  const db = ctx.env.DB;
  const email = normEmail(body.email);
  const code = typeof body.code === 'string' ? body.code.replace(/\D/g, '').slice(0, 6) : '';
  await limit(db, `codein:ip:${ctx.ip}`, 30, 15 * MIN);
  await limit(db, `codein:email:${email}`, 12, 15 * MIN);
  const bad = () => new HttpError(401, 'That code didn’t work. Check it or ask for a new one.');
  const key = `login:${email}`;
  const rec = code.length === 6 ? await ctx.env.WAITLIST.get<{ h: string; n: number; exp: number }>(key, 'json') : null;
  // Asked for every address, and a wrong guess is counted after the answer, so the wait doesn't say which addresses were
  // sent a code. The hard ceiling is the one above (12 tries an address), which is counted before anything is compared.
  const user = await db.prepare('SELECT id, email_verified_at FROM users WHERE email = ?').bind(email).first<{ id: string; email_verified_at: number | null }>();
  if (!rec || !user || rec.n >= CODE_TRIES || rec.exp < Date.now()) throw bad();
  if (rec.h !== (await sha256(`${user.id}:${code}`))) {
    const ttl = Math.max(60, Math.ceil((rec.exp - Date.now()) / 1000));
    const count = ctx.env.WAITLIST.put(key, JSON.stringify({ ...rec, n: rec.n + 1 }), { expirationTtl: ttl }).catch((e) => console.error('login code count', e));
    if (ctx.later) ctx.later(count); else await count;
    throw bad();
  }
  await ctx.env.WAITLIST.delete(key);
  if (await isRevoked(ctx.env, user.id)) throw new HttpError(403, ENDED);
  // Receiving the code proves the address, so mark it verified.
  await db.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?').bind(now(), now(), user.id).run();
  // An account whose email was never confirmed may have been made by someone else with this address: whoever made it
  // is signed out (as Forgot password does), and a Spotify account held for it is dropped, never connected.
  if (!user.email_verified_at) {
    await destroyOtherSessions(db, user.id);
    await import('./connected').then((m) => m.dropHold(ctx.env, user.id)).catch(() => undefined);
  }
  await createSession(db, ctx.cookies, user.id, ctx.request.headers.get('user-agent'), ctx.secure);
  await audit(db, user.id, 'account.signed_in_code');
  return { id: user.id };
}

export async function verifyEmail(env: Env, token: string) {
  const userId = await consumeToken(env.DB, token, 'verify_email');
  if (!userId) return false;
  await env.DB.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?').bind(now(), now(), userId).run();
  await audit(env.DB, userId, 'account.email_verified');
  await promoteIfAdmin(env, userId);
  await track(env, userId, 'email_confirmed');
  return true;
}

export async function resendVerification(ctx: Ctx, user: SessionUser) {
  if (user.emailConfirmed) return { status: 'already' as const };
  await limit(ctx.env.DB, `verify:user:${user.id}`, 8, 60 * MIN);
  return sendConfirmCode(ctx, user);
}

/** Always answers the same way so the form can't be used to discover which emails have accounts. */
export async function requestReset(ctx: Ctx, body: { email?: unknown }) {
  const db = ctx.env.DB;
  const email = normEmail(body.email);
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.', 'email');
  await limit(db, `reset:ip:${ctx.ip}`, 10, 60 * MIN);
  await limit(db, `reset:email:${email}`, 3, 60 * MIN);
  const user = await db.prepare('SELECT id, email FROM users WHERE email = ?').bind(email).first<{ id: string; email: string }>();
  if (!user) return { ok: true };
  const issue = async () => {
    const token = await issueToken(db, user.id, 'reset_password', RESET_TTL);
    await sendMail(ctx.env, resetPasswordMail(user.email, `${ctx.origin}/reset-password?token=${token}`));
    await audit(db, user.id, 'account.reset_requested');
  };
  // After the answer, as for a sign-in code: neither the wait nor a mail failure tells who has an account.
  if (ctx.later) ctx.later(issue().catch((e) => console.error('reset mail', e))); else await issue();
  return { ok: true };
}

export async function resetPassword(ctx: Ctx, body: { token?: unknown; password?: unknown }) {
  const db = ctx.env.DB;
  const password = typeof body.password === 'string' ? body.password : '';
  const pwErr = passwordProblem(password);
  if (pwErr) throw new HttpError(400, pwErr, 'password');
  await limit(db, `reset-confirm:ip:${ctx.ip}`, 20, 60 * MIN);
  const userId = await consumeToken(db, typeof body.token === 'string' ? body.token : '', 'reset_password');
  if (!userId) throw new HttpError(400, 'This reset link has expired or was already used. Request a new one.');
  // Resetting by email also proves the address, so mark it verified.
  await db.prepare('UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?')
    .bind(await hashPassword(password), now(), now(), userId).run();
  await destroyOtherSessions(db, userId);
  // Proves the email, not a Spotify account held for it at sign-up: that one is dropped (connected.ts releaseHold).
  await import('./connected').then((m) => m.dropHold(ctx.env, userId)).catch(() => undefined);
  await createSession(db, ctx.cookies, userId, ctx.request.headers.get('user-agent'), ctx.secure);
  await audit(db, userId, 'account.password_reset');
}

export async function changePassword(env: Env, user: SessionUser, body: { current?: unknown; password?: unknown }) {
  const db = env.DB;
  await limit(db, `pwchange:user:${user.id}`, 10, 60 * MIN);
  const row = await db.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(typeof body.current === 'string' ? body.current : '', row.password_hash))) {
    throw new HttpError(400, 'Your current password is incorrect.', 'current');
  }
  const password = typeof body.password === 'string' ? body.password : '';
  const pwErr = passwordProblem(password);
  if (pwErr) throw new HttpError(400, pwErr, 'password');
  await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(await hashPassword(password), now(), user.id).run();
  await destroyOtherSessions(db, user.id, user.sessionId);
  await audit(db, user.id, 'account.password_changed');
}

/**
 * Did this member ever choose a password? Accounts made by Continue with Discord or Spotify (and accounts Discord took
 * over) get a random one nobody knows, until the member sets one through Forgot password. Read from the audit log
 * (no migration): the latest of those events decides; an account with none of them was made with a password.
 */
export async function hasOwnPassword(db: D1Database, userId: string): Promise<boolean> {
  const r = await db.prepare(`SELECT action FROM audit_log WHERE user_id = ?1 AND (action IN ('account.password_reset', 'account.password_changed')
      OR (action = 'account.created' AND detail LIKE '%"via":%') OR (action = 'account.email_verified' AND detail LIKE '%"via":"discord"%'))
    ORDER BY created_at DESC LIMIT 1`).bind(userId).first<{ action: string }>().catch(() => null);
  return !r || r.action === 'account.password_reset' || r.action === 'account.password_changed';
}

/** Permanently deletes the account, its profiles, connections and uploaded media. */
export async function deleteAccount(env: Env, user: SessionUser, body: { password?: unknown; confirm?: unknown }) {
  const db = env.DB;
  await limit(db, `delete:user:${user.id}`, 5, 60 * MIN);
  const row = await db.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(typeof body.password === 'string' ? body.password : '', row.password_hash))) {
    throw new HttpError(400, (await hasOwnPassword(db, user.id)) ? 'Your password is incorrect.' : 'Your account doesn’t have a password yet. Set one with the emailed link first.', 'password');
  }
  if (body.confirm !== 'DELETE') throw new HttpError(400, 'Type DELETE to confirm.', 'confirm');
  const media = await db.prepare('SELECT photo_key, cover_key FROM profiles WHERE owner_user_id = ?').bind(user.id).all<{ photo_key: string | null; cover_key: string | null }>();
  const gallery = await db.prepare('SELECT g.key FROM profile_gallery g JOIN profiles p ON p.id = g.profile_id WHERE p.owner_user_id = ?').bind(user.id).all<{ key: string }>();
  const covers = await db.prepare('SELECT cover_key FROM releases WHERE owner_user_id = ? AND cover_key IS NOT NULL').bind(user.id).all<{ cover_key: string }>();
  const keys = [...media.results.flatMap((r) => [r.photo_key, r.cover_key]), ...gallery.results.map((g) => g.key), ...covers.results.map((c) => c.cover_key)].filter((k): k is string => !!k);
  // Their Demos' audio (every file in a Demo they own, and files they sent to other people's Demos) leaves storage with them.
  await import('./online').then((m) => m.forgetPresence(db, user.id)).catch(() => undefined);
  const { demoKeysOf } = await import('./demos');
  keys.push(...(await demoKeysOf(db, user.id).catch(() => [])));
  // Post pictures (served under /media while their key is known), event images and listening-party audio and video
  // (unreleased music) go too. Each table may be missing on an older database, so each read stands alone.
  const col = async (sql: string) => (await db.prepare(sql).bind(user.id).all<{ k: string | null }>().catch(() => ({ results: [] as { k: string | null }[] }))).results.map((r) => r.k);
  keys.push(...(await col('SELECT m.key AS k FROM post_media m JOIN posts p ON p.id = m.post_id WHERE p.user_id = ?')).filter((k): k is string => !!k));
  keys.push(...(await col('SELECT audio_key AS k FROM posts WHERE user_id = ? AND audio_key IS NOT NULL')).filter((k): k is string => !!k));
  keys.push(...(await col('SELECT image_key AS k FROM events WHERE organizer_user_id = ? AND image_key IS NOT NULL')).filter((k): k is string => !!k));
  keys.push(...(await col('SELECT t.audio_key AS k FROM party_tracks t JOIN parties p ON p.id = t.party_id WHERE p.host_user_id = ?')).filter((k): k is string => !!k));
  keys.push(...(await col('SELECT t.visual_key AS k FROM party_tracks t JOIN parties p ON p.id = t.party_id WHERE p.host_user_id = ?')).filter((k): k is string => !!k));
  // The pictures of works that aren't music (migration 0054) are read through the same rule that shows them.
  const works = await db.prepare("SELECT id, media FROM releases WHERE owner_user_id = ? AND media <> ''").bind(user.id).all<{ id: string; media: string }>().catch(() => ({ results: [] as { id: string; media: string }[] }));
  keys.push(...works.results.flatMap((w) => readMedia(w.media, w.id).shots.map((x) => x.k)));
  for (let i = 0; i < keys.length; i += 500) await env.MEDIA.delete(keys.slice(i, i + 500));
  // Private settings kept outside the database: why they came to Opus, the email switch, Discover, availability,
  // guidance seen, the page settings of every profile they own (tagline, links, notes), their Discord link and calendar feed.
  const kv = env.WAITLIST;
  // The Discord voice sweep walks one list of linked members (`dc:all`): they leave it too.
  await import('./discord-link').then((m) => m.forgetMember(env, user.id)).catch(() => {});
  const owned = await col('SELECT id AS k FROM profiles WHERE owner_user_id = ?');
  const discord = await kv.get<{ id?: string }>('dc:u:' + user.id, 'json').catch(() => null);
  const calendar = await kv.get('calu:' + user.id).catch(() => null);
  await Promise.all([
    ...['intent:', 'relstep:', 'world:', 'arrival:', 'mailoff:', 'discover:', 'avail:v1:', 'guide:', 'qa:v1:', 'dc:u:', 'dc:st:', 'dc:card:', 'calu:', 'confirm:'].map((p) => kv.delete(p + user.id)),
    kv.delete('login:' + user.email.toLowerCase()),
    ...owned.filter((id): id is string => !!id).map((id) => kv.delete('page:' + id)),
    ...(discord?.id ? [kv.delete('dc:d:' + discord.id)] : []),
    ...(calendar ? [kv.delete('cal:' + calendar)] : []),
  ].map((p) => p.catch(() => {})));
  // Connected accounts (Spotify and the rest, src/server/connected.ts): their document and every key naming them.
  await import('./connected').then((m) => m.forgetConnections(env, user.id)).catch(() => {});
  // Their start year in World's one shared index (page-config.ts, `since:v1`).
  try {
    const all = JSON.parse((await kv.get('since:v1')) ?? '{}') as Record<string, unknown>;
    const mine = owned.filter((id): id is string => !!id && id in all);
    if (mine.length) { for (const id of mine) delete all[id]; await kv.put('since:v1', JSON.stringify(all)); }
  } catch { /* the index only feeds a proof line; a profile that no longer exists is never shown */ }
  // Their reactions, and how they arranged their own inbox (no foreign keys on these two).
  await db.batch([db.prepare('DELETE FROM dm_reactions WHERE user_id = ?').bind(user.id), db.prepare('DELETE FROM chat_prefs WHERE user_id = ?').bind(user.id)]).catch(() => {});
  // Their likes, comments and reposts leave with them: the counts kept on other people's posts are recounted after.
  const touched = await col('SELECT post_id AS k FROM post_likes WHERE user_id = ?1 UNION SELECT post_id FROM post_comments WHERE user_id = ?1 UNION SELECT repost_post FROM posts WHERE user_id = ?1 AND repost_post IS NOT NULL LIMIT 5000').catch(() => [] as (string | null)[]);
  await db.batch([
    db.prepare('DELETE FROM users WHERE id = ?').bind(user.id), // cascades to sessions, tokens, profiles, connections, blocks, releases
    db.prepare('INSERT INTO audit_log (id, user_id, action, created_at) VALUES (?, NULL, ?, ?)').bind(randomId(), 'account.deleted', now()),
  ]);
  const ids = touched.filter((k): k is string => !!k);
  for (let i = 0; i < ids.length; i += 40) {
    await db.batch(ids.slice(i, i + 40).map((id) => db.prepare(`UPDATE posts SET
      like_count = (SELECT COUNT(*) FROM post_likes WHERE post_id = ?1),
      comment_count = (SELECT COUNT(*) FROM post_comments WHERE post_id = ?1 AND status = 'visible'),
      repost_count = (SELECT COUNT(*) FROM posts r WHERE r.repost_post = ?1 AND r.status = 'visible') WHERE id = ?1`).bind(id))).catch(() => {});
  }
}

export function ctxFrom(env: Env, cookies: AstroCookies, request: Request, later?: Ctx['later']): Ctx {
  const url = new URL(request.url);
  return {
    env, cookies, request,
    ip: request.headers.get('cf-connecting-ip') ?? '0.0.0.0',
    origin: url.origin,
    secure: url.protocol === 'https:',
    later,
  };
}
