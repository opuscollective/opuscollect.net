/**
 * Continue with Spotify, and connecting Spotify to an existing account (Bogo 2026-12-14). Authorization Code with
 * PKCE: no client secret travels in this flow, the verifier stays in Opus's own storage, and Spotify's code is
 * useless without it. Opus asks for NO scopes: Get Current User's Profile then gives the account's immutable
 * `account_id` and display name, which is all sign-in needs. Spotify's token is used once and dropped.
 *
 * Rules (src/lib/connected.ts, tested): a Spotify account signs in only to the Opus account it is connected to.
 * Emails are never matched to accounts (Opus doesn't ask Spotify for one: Spotify calls its emails unverified, and the
 * Personal tier no longer returns them). A new person gives an email on Opus, confirmed by code like any sign-up, and
 * needs the invitation and the 18+ / terms yes, exactly like the email and Discord routes.
 *
 * Needs SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET (already set for catalogue search) and SPOTIFY_LOGIN=1, set only
 * once `<site>/api/connect/spotify/return` is registered as a Redirect URI in the Spotify app's dashboard.
 */
import type { AstroCookies } from 'astro';
import { finishPlan, pkceChallenge, pkceVerifier, refusal, returnPlan, safeNext, spotifyWhoIs, type Refusal } from '@/lib/connected';
import { claim, gate, promoteIfAdmin, spend } from './access';
import { ctxFrom, sendConfirmCode } from './auth';
import { holdLink, readConnections, ownerOf, providerOn, saveLink } from './connected';
import { recordConsent } from './consent';
import { hashPassword } from './password';
import { limit } from './ratelimit';
import { createSession } from './session';
import { track } from './track';
import { HttpError, audit, isEmail, now, randomId, str } from './util';

const AUTH = 'https://accounts.spotify.com/authorize';
export const returnUrl = (origin: string) => `${origin}/api/connect/spotify/return`;
/** The browser that started a round trip (Spotify's answer only counts there). */
export const BROWSER_COOKIE = 'opus_ca';
/** A new account between Spotify and its email step. */
export const PENDING_COOKIE = 'opus_ca_p';

interface Held { mode: 'login' | 'link'; u?: string; b: string; v: string; next: string; ok?: true }
export interface Pending { id: string; name: string; image: string | null; next: string; ok: true }

export class Refused extends HttpError { constructor(public reason: Refusal) { super(reason === 'taken' || reason === 'email-exists' || reason === 'has-other' ? 409 : 403, refusal(reason)); } }

/** Step 1: Spotify's own screen. `userId` = connecting to a signed-in member; else sign in or join. */
export async function startUrl(env: Env, origin: string, o: { userId: string | null; confirmed?: boolean; browser: string; next: unknown; consent: boolean; ip: string }): Promise<string> {
  if (!providerOn(env, 'spotify')) throw new HttpError(503, 'Spotify isn’t set up here.');
  if (o.userId && !o.confirmed) throw new HttpError(403, refusal('unconfirmed'));
  await limit(env.DB, o.userId ? `ca-spotify:u:${o.userId}` : `ca-spotify:ip:${o.ip}`, 30, 3_600_000);
  const state = randomId(24), v = pkceVerifier();
  const held: Held = { mode: o.userId ? 'link' : 'login', ...(o.userId ? { u: o.userId } : {}), b: o.browser, v, next: safeNext(o.next, ''), ...(o.consent ? { ok: true as const } : {}) };
  await env.WAITLIST.put(`ca:v1:st:${state}`, JSON.stringify(held), { expirationTtl: 600 });
  const q = new URLSearchParams({ client_id: (env.SPOTIFY_CLIENT_ID ?? '').trim(), response_type: 'code', redirect_uri: returnUrl(origin), state, code_challenge_method: 'S256', code_challenge: await pkceChallenge(v) });
  return `${AUTH}?${q}`;
}

export type ReturnResult =
  | { kind: 'signin'; userId: string; next: string }
  | { kind: 'linked'; next: string }
  | { kind: 'create'; ticket: string }
  | { kind: 'refuse'; reason: Refusal; mode: 'login' | 'link' };

/** Step 2: Spotify sent them back. Everything about who they are comes from Spotify's own answer. */
export async function handleReturn(env: Env, q: { code: string; state: string; error: string; origin: string; browser: string; me: string | null; meConfirmed?: boolean }): Promise<ReturnResult> {
  const key = `ca:v1:st:${str(q.state, 80)}`;
  const held = q.state ? await env.WAITLIST.get<Held>(key, 'json').catch(() => null) : null;
  const mode = held?.mode ?? (q.me ? 'link' : 'login');
  const stateOk = !!held && !!q.browser && held.b === q.browser && (held.mode === 'login' || held.u === q.me);
  if (held) await env.WAITLIST.delete(key);
  const base = { mode, denied: !!q.error, stateOk, me: q.me, meConfirmed: q.meConfirmed === true, emailAccount: false, consent: held?.ok === true };
  // Nothing is asked of Spotify after a refusal on its screen or a stale state.
  const early = returnPlan({ ...base, externalId: 'x', owner: null, mine: null });
  if (early.kind === 'refuse' && (early.reason === 'expired' || early.reason === 'denied' || early.reason === 'unconfirmed')) return { kind: 'refuse', reason: early.reason, mode };
  if (!providerOn(env, 'spotify')) return { kind: 'refuse', reason: 'failed', mode };
  const who = await spotifyWhoIs(fetch, { clientId: (env.SPOTIFY_CLIENT_ID ?? '').trim(), code: q.code, verifier: held!.v, redirectUri: returnUrl(q.origin) });
  if (!who) return { kind: 'refuse', reason: 'failed', mode };
  const owner = await ownerOf(env, 'spotify', who.id);
  const mine = q.me ? (await readConnections(env, q.me)).links.spotify?.id ?? null : null;
  const plan = returnPlan({ ...base, externalId: who.id, owner, mine });
  const next = held!.next;
  switch (plan.kind) {
    case 'refuse': return { kind: 'refuse', reason: plan.reason, mode };
    case 'signin':
      await promoteIfAdmin(env, plan.userId);
      await audit(env.DB, plan.userId, 'account.signed_in', { via: 'spotify' });
      return { kind: 'signin', userId: plan.userId, next };
    case 'linked': return { kind: 'linked', next: next || '/account/connected' };
    case 'link':
      if (!(await saveLink(env, q.me!, 'spotify', { id: who.id, name: who.name, at: now(), image: who.image }))) return { kind: 'refuse', reason: 'taken', mode };
      return { kind: 'linked', next: next || '/account/connected' };
    case 'create': {
      const ticket = randomId(24);
      await env.WAITLIST.put(`ca:v1:pend:${ticket}`, JSON.stringify({ id: who.id, name: who.name, image: who.image, next, ok: true } satisfies Pending), { expirationTtl: 900 });
      return { kind: 'create', ticket };
    }
  }
}

export async function readPending(env: Env, ticket: string): Promise<Pending | null> {
  if (!/^[\w-]{20,64}$/.test(ticket)) return null;
  return env.WAITLIST.get<Pending>(`ca:v1:pend:${ticket}`, 'json').catch(() => null);
}

/**
 * Step 3, new people only: the email Opus will confirm by code. The Spotify account and the email must both be free;
 * an email that already has an account is never joined to this Spotify (they sign in there and connect from Settings).
 * Then the same steps as every sign-up: invitation, 18+ and terms (given before leaving for Spotify), account, consent
 * record, confirmation code. The Spotify account is held, not connected, until that code is confirmed in this session
 * (a typed email proves nothing). The account has no password: an emailed code or Forgot password bring them back,
 * and Spotify once it is connected.
 */
export async function completeJoin(env: Env, cookies: AstroCookies, request: Request, ticket: string, rawEmail: unknown): Promise<{ next: string; devCode?: string }> {
  const ctx = ctxFrom(env, cookies, request);
  if (!providerOn(env, 'spotify')) throw new HttpError(503, 'Spotify isn’t set up here.');
  await limit(env.DB, `ca-spotify-join:ip:${ctx.ip}`, 60, 3_600_000);
  const p = await readPending(env, ticket);
  if (!p) throw new Refused('expired');
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  const db = env.DB;
  const taken = isEmail(email) ? !!(await db.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) : false;
  const plan = finishPlan({ email: isEmail(email) ? email : '', emailAccount: taken, owner: await ownerOf(env, 'spotify', p.id), consent: p.ok === true });
  if (plan.kind === 'refuse') { const e = new Refused(plan.reason); if (plan.reason === 'no-email' || plan.reason === 'email-exists') e.field = 'email'; throw e; }
  const invite = await gate(env, cookies, email);
  await claim(env, invite);
  const userId = randomId(), t = now();
  await db.prepare('INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(userId, email, await hashPassword(randomId(32)), t, t).run();
  await recordConsent(env, userId, 'spotify');
  await audit(db, userId, 'account.created', { via: 'spotify' });
  await spend(env, cookies, userId, invite);
  await track(env, userId, 'account_created');
  await env.WAITLIST.delete(`ca:v1:pend:${ticket}`);
  // Held, not connected: the email was only typed. It connects when they confirm the code (connected.ts releaseHold).
  await holdLink(env, userId, { id: p.id, name: p.name, at: t, image: p.image });
  await createSession(db, cookies, userId, request.headers.get('user-agent'), ctx.secure);
  const sent = await sendConfirmCode(ctx, { id: userId, email }).catch((e) => { console.error('confirm mail', e); return { status: 'failed' as const, devCode: undefined }; });
  return { next: '/start', ...(sent.devCode ? { devCode: sent.devCode } : {}) };
}
