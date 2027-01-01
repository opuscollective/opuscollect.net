/**
 * Early access (Bogo 2026-12-12: "a controlled group of real creatives", no extra sign-up complexity).
 * While the Worker variable EARLY_ACCESS is "1", an account can only be created with an invitation: a link
 * (`/invite/<code>`) made by an admin on /account/access, or by a member from their own few invites.
 * The invitation is remembered in a cookie so it survives Continue with Discord. Existing members are unaffected.
 * The first admins are the addresses in the Worker variable ADMIN_EMAILS (set in Cloudflare, never in the repo):
 * they can join without an invitation and become admins once their email is confirmed.
 */
import type { AstroCookies } from 'astro';
import { hasTable } from './schema';
import type { SessionUser } from './session';
import { track } from './track';
import { parseAdminEmails } from '@/lib/admin-role';
import { planWave } from '@/lib/invite-wave';
import { HELD_SAYS, MAX_ALLOWANCE, allowanceOf, held, planRules, readRules, type AccessRules, type Held } from '@/lib/access-rules';
import { HttpError, audit, now, str } from './util';

/** How Opus grows (src/lib/access-rules.ts): one KV document, so no migration. A change reaches everyone within about a minute. */
const RULES = 'access:rules:v1';
export const accessRules = async (env: Env): Promise<AccessRules> => readRules(await env.WAITLIST.get(RULES, 'json').catch(() => null));
/** For anything that lets somebody in, or saves: when the rules can't be read, nobody slips past a pause. */
const rulesOrStop = async (env: Env): Promise<AccessRules> => readRules(await env.WAITLIST.get(RULES, 'json').catch(() => { throw new HttpError(503, 'Opus couldn’t check invitations just now. Try again in a minute.', 'invite'); }));
const COOKIE = 'opus_invite';
const CODE = /^[a-z0-9]{6,16}$/;

export const earlyAccess = (env: Env) => env.EARLY_ACCESS === '1';
export const adminEmails = (env: Env) => parseAdminEmails(env.ADMIN_EMAILS);
export const isAdminEmail = (env: Env, email: string) => adminEmails(env).includes(email.toLowerCase());

export function newCode(length = 8) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const b = new Uint8Array(length); crypto.getRandomValues(b);
  return [...b].map((x) => abc[x % abc.length]).join('');
}

export interface Invite { code: string; note: string; maxUses: number; uses: number; createdAt: number; expiresAt: number | null; revoked: boolean; by: string | null; live: boolean; /** Made by a member, not by the team. */ byMember?: boolean; used?: Redeemed[] }
/** Who came in with an invitation, and how far they got. Admins only. */
export interface Redeemed { at: number; name: string | null; handle: string | null; confirmed: boolean; published: boolean }
const shape = (r: { code: string; note: string; max_uses: number; uses: number; created_at: number; expires_at: number | null; revoked_at: number | null; by?: string | null }): Invite => ({
  code: r.code, note: r.note, maxUses: r.max_uses, uses: r.uses, createdAt: r.created_at, expiresAt: r.expires_at, revoked: !!r.revoked_at, by: r.by ?? null,
  live: !r.revoked_at && r.uses < r.max_uses && (!r.expires_at || r.expires_at > now()),
});

export async function findInvite(db: D1Database, raw: unknown): Promise<Invite | null> {
  const code = str(raw, 20).toLowerCase();
  if (!CODE.test(code) || !(await hasTable(db, 'access_invites'))) return null;
  const r = await db.prepare("SELECT code, note, max_uses, uses, created_at, expires_at, revoked_at, (SELECT role FROM users u WHERE u.id = i.created_by) AS role FROM access_invites i WHERE code = ?").bind(code).first<Parameters<typeof shape>[0] & { role: string | null }>();
  return r ? { ...shape(r), byMember: !!r.role && r.role !== 'admin' } : null;
}

const accounts = async (db: D1Database) => (await db.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())?.n ?? 0;
/** Why an invitation has to wait (a pause, or Opus is full); null when it can be used now. */
export async function holdOn(env: Env, inv: Invite | null): Promise<Held | null> {
  const r = await rulesOrStop(env);
  return held(r, r.capacity === null ? 0 : await accounts(env.DB), !!inv?.byMember);
}

/** Remembers a good invitation on this device for a week. */
export function rememberInvite(cookies: AstroCookies, code: string, secure: boolean) {
  cookies.set(COOKIE, code, { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: 7 * 86_400 });
}
export const rememberedInvite = (cookies: AstroCookies) => cookies.get(COOKIE)?.value ?? '';

export const INVITE_NEEDED = 'Opus is open by invitation right now. Use the link you were sent, or ask for an invitation.';

/**
 * The gate, called before any account is created (email sign-up and Continue with Discord). Returns the code to
 * spend, or null when no invitation is needed. Throws 403 with a message that is safe to show.
 */
export async function gate(env: Env, cookies: AstroCookies, email: string, given?: unknown): Promise<string | null> {
  if (isAdminEmail(env, email)) return null;
  if (!earlyAccess(env)) { const h = await holdOn(env, null); if (h) throw new HttpError(403, HELD_SAYS[h], 'invite'); return null; }
  const inv = (await findInvite(env.DB, given)) ?? (await findInvite(env.DB, rememberedInvite(cookies)));
  if (!inv) throw new HttpError(403, INVITE_NEEDED, 'invite');
  if (!inv.live) throw new HttpError(403, 'That invitation has already been used or has ended. Ask the person who sent it for a new one.', 'invite');
  const h = await holdOn(env, inv);
  if (h) throw new HttpError(403, HELD_SAYS[h], 'invite');
  return inv.code;
}

/**
 * Writes the account, the one way there is (email, Discord, Spotify), after `gate` and `claim`. The limit on how many
 * people Opus holds is counted again inside the same statement, so the last place can't be taken twice. When the
 * account can't be made the place on the invitation is given back, and the error goes on.
 */
export async function makeAccount(env: Env, invite: string | null, u: { id: string; email: string; hash: string; confirmedAt?: number | null }) {
  const t = now();
  try {
    const cap = isAdminEmail(env, u.email) ? null : (await rulesOrStop(env)).capacity;
    const w = await env.DB.prepare('INSERT INTO users (id, email, password_hash, email_verified_at, created_at, updated_at) SELECT ?1, ?2, ?3, ?4, ?5, ?5 WHERE ?6 IS NULL OR (SELECT COUNT(*) FROM users) < ?6')
      .bind(u.id, u.email, u.hash, u.confirmedAt ?? null, t, cap).run();
    if (!w.meta.changes) throw new HttpError(403, HELD_SAYS.full, 'invite');
  } catch (e) { await unclaim(env, invite); throw e; }
}

/**
 * Takes one place on the invitation BEFORE the account is made, with a guard, so a single-use link can't make two
 * accounts when two sign-ups arrive at once. No place left = no account. Call `spend` after the account exists.
 */
export async function claim(env: Env, code: string | null) {
  if (!code) return;
  const r = await env.DB.prepare('UPDATE access_invites SET uses = uses + 1 WHERE code = ? AND uses < max_uses AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)').bind(code, now()).run();
  if (!r.meta.changes) throw new HttpError(403, 'That invitation has already been used or has ended. Ask the person who sent it for a new one.', 'invite');
}

/** Gives the place back when the account could not be made after all (two sign-ups with one email at once). */
export async function unclaim(env: Env, code: string | null) {
  if (!code) return;
  await env.DB.prepare('UPDATE access_invites SET uses = MAX(0, uses - 1) WHERE code = ?').bind(code).run().catch((e) => console.error('invite.unclaim', e));
}

/** Records which invitation brought the new account in (its place was taken by `claim`). */
export async function spend(env: Env, cookies: AstroCookies, userId: string, code: string | null) {
  if (!code) return;
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO access_uses (user_id, code, used_at) VALUES (?, ?, ?)').bind(userId, code, now()).run();
    cookies.delete(COOKIE, { path: '/' });
  } catch (e) { console.error('invite.spend', e); }
}

/** An address on the admin list becomes an admin once it is confirmed (so nobody can claim the role with an unconfirmed email). */
export async function promoteIfAdmin(env: Env, userId: string) {
  try {
    const u = await env.DB.prepare('SELECT email, role, email_verified_at FROM users WHERE id = ?').bind(userId).first<{ email: string; role: string; email_verified_at: number | null }>();
    if (u && u.role !== 'admin' && u.email_verified_at && isAdminEmail(env, u.email)) {
      await env.DB.prepare("UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?").bind(now(), userId).run();
      await audit(env.DB, userId, 'account.made_admin');
    }
  } catch (e) { console.error('promoteIfAdmin', e); }
}

export async function myInvites(db: D1Database, userId: string): Promise<Invite[]> {
  if (!(await hasTable(db, 'access_invites'))) return [];
  const { results } = await db.prepare('SELECT code, note, max_uses, uses, created_at, expires_at, revoked_at FROM access_invites WHERE created_by = ? ORDER BY created_at DESC LIMIT 200').bind(userId).all<Parameters<typeof shape>[0]>();
  return results.map(shape);
}

export async function allInvites(db: D1Database): Promise<Invite[]> {
  if (!(await hasTable(db, 'access_invites'))) return [];
  const { results } = await db.prepare(`SELECT i.code, i.note, i.max_uses, i.uses, i.created_at, i.expires_at, i.revoked_at,
      (SELECT display_name FROM profiles p WHERE p.owner_user_id = i.created_by AND p.kind = 'musician') AS by
    FROM access_invites i ORDER BY i.created_at DESC, i.note LIMIT 2000`).all<Parameters<typeof shape>[0]>();
  const { results: used } = await db.prepare(`SELECT a.code, a.used_at, u.email_verified_at, p.display_name, p.handle, p.status FROM access_uses a JOIN users u ON u.id = a.user_id
    LEFT JOIN profiles p ON p.owner_user_id = a.user_id AND p.kind = 'musician' ORDER BY a.used_at DESC LIMIT 2000`)
    .all<{ code: string; used_at: number; email_verified_at: number | null; display_name: string | null; handle: string | null; status: string | null }>();
  const who = new Map<string, Redeemed[]>();
  for (const r of used) (who.get(r.code) ?? who.set(r.code, []).get(r.code)!).push({ at: r.used_at, name: r.display_name, handle: r.handle, confirmed: !!r.email_verified_at, published: r.status === 'published' });
  return results.map((r) => ({ ...shape(r), used: who.get(r.code) ?? [] }));
}

/** Ending an invitation gives back only its unused places, so make-use-end can't go past the limit. */
const MADE = 'COALESCE(SUM(CASE WHEN revoked_at IS NULL THEN max_uses ELSE uses END), 0)';
/** What a member may still do: how many they get, how many are left, and whether invitations are paused. */
export async function inviteAllowance(env: Env, user: SessionUser): Promise<{ allowed: number; left: number; paused: boolean }> {
  if (user.role === 'admin') return { allowed: Infinity, left: Infinity, paused: false };
  const r = await accessRules(env), allowed = allowanceOf(r, user.id), paused = r.membersPaused || r.joiningPaused;
  // Members need a published profile (real people invite real people).
  const p = allowed ? await env.DB.prepare("SELECT 1 AS ok FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first() : null;
  if (!p) return { allowed, left: 0, paused };
  const made = (await env.DB.prepare(`SELECT ${MADE} AS n FROM access_invites WHERE created_by = ?`).bind(user.id).first<{ n: number }>())?.n ?? 0;
  return { allowed, left: Math.max(0, allowed - made), paused };
}
/** How many more invitations a member may make right now. Admins: no limit. */
export async function invitesLeft(env: Env, user: SessionUser): Promise<number> { const a = await inviteAllowance(env, user); return a.paused ? 0 : a.left; }

/** How many invitations each member has made (admins' page). */
export async function invitesMade(db: D1Database): Promise<Map<string, number>> {
  if (!(await hasTable(db, 'access_invites'))) return new Map();
  const { results } = await db.prepare(`SELECT created_by AS id, ${MADE} AS n FROM access_invites WHERE created_by IS NOT NULL GROUP BY created_by`).all<{ id: string; n: number }>();
  return new Map(results.map((r) => [r.id, r.n]));
}

/** Admins only: how many invitations members get, how many people Opus holds, and what is paused. */
export async function setRules(env: Env, user: SessionUser, body: Record<string, unknown>) {
  if (user.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
  const next = planRules(await rulesOrStop(env), body);
  if ('error' in next) throw new HttpError(400, next.error, next.field);
  await env.WAITLIST.put(RULES, JSON.stringify(next));
  const { per: _, ...said } = next;
  await audit(env.DB, user.id, 'invite.rules', said);
  return { ok: true, rules: said, accounts: await accounts(env.DB) };
}
/** Admins only: one member's own number of invitations; empty puts them back on the ordinary one. */
export async function setAllowance(env: Env, user: SessionUser, member: unknown, n: unknown) {
  if (user.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
  const id = str(member, 64), back = n === '' || n === null || n === undefined, v = Number(n);
  if (!back && !(Number.isSafeInteger(v) && v >= 0 && v <= MAX_ALLOWANCE)) throw new HttpError(400, `Choose a number from 0 to ${MAX_ALLOWANCE}.`, 'n');
  if (!(await env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(id).first())) throw new HttpError(404, 'That member isn’t here.');
  const r = await rulesOrStop(env);
  if (back) delete r.per[id]; else r.per[id] = v;
  await env.WAITLIST.put(RULES, JSON.stringify(r));
  await audit(env.DB, user.id, 'invite.allowance', { member: id, n: back ? null : v });
  return { ok: true, n: allowanceOf(r, id) };
}

export async function createInvite(env: Env, user: SessionUser, body: { note?: unknown; uses?: unknown; days?: unknown }) {
  const db = env.DB;
  if (!(await hasTable(db, 'access_invites'))) throw new HttpError(503, 'Invitations aren’t available right now.');
  const admin = user.role === 'admin';
  const uses = admin ? Math.min(500, Math.max(1, Math.round(Number(body.uses) || 1))) : 1;
  const { allowed, left, paused } = await inviteAllowance(env, user);
  if (paused) throw new HttpError(403, 'Invitations are paused right now.');
  if (left < uses) throw new HttpError(403, left ? `You have ${left} invitation${left === 1 ? '' : 's'} left.` : 'You have no invitations left right now.');
  const days = admin ? Math.min(90, Math.max(1, Math.round(Number(body.days) || 14))) : 14;
  const code = newCode();
  // "Discord: … (id)" is how the bot's own invitations are found again (doorFor in discord-ecosystem.ts): nobody types one.
  const note = str(body.note, 80).replace(/^(discord\s*:\s*)+/i, '');
  // Counted again as it is written, in the same statement: several presses at once can't go past the limit.
  const w = await db.prepare(`INSERT INTO access_invites (code, note, max_uses, created_by, created_at, expires_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6
    WHERE ?7 = 1 OR (SELECT ${MADE} FROM access_invites WHERE created_by = ?4) + ?3 <= ?8`)
    .bind(code, note, uses, user.id, now(), now() + days * 86_400_000, admin ? 1 : 0, admin ? 0 : allowed).run();
  if (!w.meta.changes) throw new HttpError(403, 'You have no invitations left right now.');
  await audit(db, user.id, 'invite.created', { uses }); // never the code: whoever holds it can join
  await track(env, user.id, 'invite_made');
  return { code, path: `/invite/${code}` };
}

export async function revokeInvite(env: Env, user: SessionUser, raw: unknown) {
  const code = str(raw, 20).toLowerCase();
  const r = await env.DB.prepare(`UPDATE access_invites SET revoked_at = ? WHERE code = ? AND revoked_at IS NULL${user.role === 'admin' ? '' : ' AND created_by = ?'}`)
    .bind(...(user.role === 'admin' ? [now(), code] : [now(), code, user.id])).run();
  if (!r.meta.changes) throw new HttpError(404, 'That invitation is not yours to end.');
  await audit(env.DB, user.id, 'invite.revoked', { code: code.slice(0, 2) + '…' });
  return { ok: true };
}

/**
 * A new link in place of one nobody used (admins only): the same person and wave, a new code, 14 more days. The old
 * address stops working in the same statement, and one that has been used can never be renewed. `at` renews every
 * expired, unused link of a wave; links somebody ended on purpose stay ended.
 */
export async function renewInvite(env: Env, user: SessionUser, body: { code?: unknown; at?: unknown }) {
  const db = env.DB;
  if (user.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
  if (!(await hasTable(db, 'access_invites'))) throw new HttpError(503, 'Invitations aren’t available right now.');
  const t = now(), until = t + 14 * 86_400_000, at = Number(body.at);
  const old = body.code ? [str(body.code, 20).toLowerCase()]
    : Number.isSafeInteger(at) && at > 0 ? (await db.prepare('SELECT code FROM access_invites WHERE created_at = ? AND max_uses = 1 AND uses = 0 AND revoked_at IS NULL AND expires_at <= ? LIMIT 100').bind(at, t).all<{ code: string }>()).results.map((r) => r.code) : [];
  if (!old.length) throw new HttpError(404, 'Nothing to renew.');
  const done = await db.batch(old.map((code) => db.prepare('UPDATE access_invites SET code = ?1, expires_at = ?2, revoked_at = NULL WHERE code = ?3 AND uses = 0').bind(newCode(10), until, code)));
  const renewed = done.reduce((n, d) => n + d.meta.changes, 0);
  if (!renewed) throw new HttpError(409, 'That link has been used, so it can’t be replaced.');
  await audit(db, user.id, 'invite.renewed', { renewed }); // never a code
  return { ok: true, renewed };
}

/**
 * A wave: one personal, single-use invitation for each person, made together (admins only). "January 3" and a list of
 * names, or only a number. They share the moment they were made, which is how the wave is found again: no new column.
 */
export async function createWave(env: Env, user: SessionUser, body: { wave?: unknown; people?: unknown; names?: unknown; days?: unknown }) {
  const db = env.DB;
  if (user.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
  if (!(await hasTable(db, 'access_invites'))) throw new HttpError(503, 'Invitations aren’t available right now.');
  const w = planWave(body);
  if ('error' in w) throw new HttpError(400, w.error, w.field);
  const t = now(), until = t + w.days * 86_400_000;
  await db.batch(w.notes.map((note) => db.prepare('INSERT INTO access_invites (code, note, max_uses, created_by, created_at, expires_at) VALUES (?, ?, 1, ?, ?, ?)').bind(newCode(10), note, user.id, t, until)));
  await audit(db, user.id, 'invite.wave_created', { wave: w.wave, people: w.notes.length, days: w.days });
  return { ok: true, made: w.notes.length };
}

/** Ends every invitation of a wave that nobody has used yet. People who already joined keep their accounts. */
export async function endWave(env: Env, user: SessionUser, at: unknown) {
  if (user.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
  const t = Number(at);
  if (!Number.isSafeInteger(t) || t <= 0) throw new HttpError(400, 'Unknown wave.');
  const r = await env.DB.prepare(`UPDATE access_invites SET revoked_at = ?1 WHERE created_at = ?2 AND max_uses = 1 AND uses = 0 AND revoked_at IS NULL
    AND (SELECT COUNT(*) FROM access_invites w WHERE w.created_at = ?2) > 1`).bind(now(), t).run();
  await audit(env.DB, user.id, 'invite.wave_ended', { at: t, ended: r.meta.changes });
  return { ok: true, ended: r.meta.changes };
}

/** The numbers an admin needs: who has joined, who is set up, and what is waiting. Real counts only. */
export async function accessSummary(db: D1Database) {
  const n = async (q: string) => (await db.prepare(q).first<{ n: number }>().catch(() => null))?.n ?? 0;
  return {
    accounts: await n('SELECT COUNT(*) AS n FROM users'),
    confirmed: await n('SELECT COUNT(*) AS n FROM users WHERE email_verified_at IS NOT NULL'),
    published: await n("SELECT COUNT(*) AS n FROM profiles WHERE kind = 'musician' AND status = 'published'"),
    studios: await n("SELECT COUNT(*) AS n FROM profiles WHERE kind = 'studio' AND status = 'published'"),
    openReports: await n('SELECT COUNT(*) AS n FROM reports WHERE resolved_at IS NULL'),
    openFeedback: await n('SELECT COUNT(*) AS n FROM member_feedback WHERE resolved_at IS NULL'),
  };
}
