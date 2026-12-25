/**
 * Ending a member's access (Bogo 2026-12-13: "invite individual Founding Creatives and revoke access when
 * necessary"). An admin ends it at /account/access; every session the member has is deleted at once, and the
 * private gate (private-gate.ts) and the middleware refuse them from then on, even if they sign in again.
 * Restoring lets them sign in again, and nothing else is lost: their account, profile and work are kept, not
 * deleted. While revoked they are left out of World's lists, map and counts, Discover and Network's suggestions
 * (directory.ts hiddenOwners, read from these keys), and with PUBLIC_PROFILE_LINKS signed-out visitors don't get their
 * page (private-gate.ts). A member who follows a direct link still opens their profile page: hide it through moderation
 * if it should disappear for members too. Kept in KV (`revoked:<userId>`) so it needs no migration.
 */
import type { SessionUser } from './session';
import { HttpError, audit } from './util';
import { isAdminEmail } from './access';

const key = (userId: string) => `revoked:${userId}`;

export async function isRevoked(env: Env, userId: string): Promise<boolean> {
  if (!env.WAITLIST) return false;
  try { return (await env.WAITLIST.get(key(userId))) !== null; }
  // A storage error lets the request through rather than locking every member out; it is logged to be seen.
  catch (e) { console.error('isRevoked: KV read failed', e); return false; }
}

/** An unused invitation the Opus bot gave them ends, and their roles in the Opus Discord follow (nothing happens while role sync is off, or without a connected Discord). */
async function discordRoles(env: Env, userId: string, out: boolean) {
  try {
    const { myDiscord, roles } = await import('./discord-link'), mine = await myDiscord(env, userId);
    if (out) await import('./discord-ecosystem').then((m) => m.endDoorInvites(env, userId, mine?.id));
    if (mine) await roles((m) => (out ? m.clearMember(env, mine.id) : m.syncMember(env, userId)));
  } catch (e) { console.error('revoke: discord roles', e); }
}

async function target(env: Env, raw: unknown) {
  const id = typeof raw === 'string' ? raw.trim().slice(0, 64) : '';
  if (!id) throw new HttpError(400, 'Choose a member.');
  const u = await env.DB.prepare('SELECT id, email, role FROM users WHERE id = ?').bind(id).first<{ id: string; email: string; role: string }>();
  if (!u) throw new HttpError(404, 'That account isn’t here.');
  return u;
}

export async function revokeMember(env: Env, admin: SessionUser, raw: unknown) {
  if (admin.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
  const u = await target(env, raw);
  if (u.id === admin.id) throw new HttpError(400, 'You can’t end your own access.');
  // Only a listed address is an admin; someone taken off ADMIN_EMAILS can be ended even before their role is synced.
  if (u.role === 'admin' && isAdminEmail(env, u.email)) throw new HttpError(400, 'Remove them from the admin list in Cloudflare first.');
  await env.WAITLIST.put(key(u.id), JSON.stringify({ by: admin.id, at: Date.now() }));
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id).run();
  await discordRoles(env, u.id, true);
  await audit(env.DB, admin.id, 'access.revoked', { member: u.id });
  return { ok: true };
}

export async function restoreMember(env: Env, admin: SessionUser, raw: unknown) {
  if (admin.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
  const u = await target(env, raw);
  await env.WAITLIST.delete(key(u.id));
  await discordRoles(env, u.id, false);
  await audit(env.DB, admin.id, 'access.restored', { member: u.id });
  return { ok: true };
}

export interface MemberRow { id: string; email: string; name: string | null; handle: string | null; joined: number; confirmed: boolean; admin: boolean; revoked: boolean }

/** Everyone with an account, newest first, for the admin page. */
export async function allMembers(env: Env, max = 500): Promise<MemberRow[]> {
  const { results } = await env.DB.prepare(`SELECT u.id, u.email, u.role, u.created_at, u.email_verified_at, p.display_name AS name, p.handle
    FROM users u LEFT JOIN profiles p ON p.owner_user_id = u.id AND p.kind = 'musician'
    ORDER BY u.created_at DESC LIMIT ?`).bind(max)
    .all<{ id: string; email: string; role: string; created_at: number; email_verified_at: number | null; name: string | null; handle: string | null }>()
    .catch(() => ({ results: [] as never[] }));
  const ended = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await env.WAITLIST.list({ prefix: 'revoked:', cursor }).catch(() => null);
    if (!page) break;
    page.keys.forEach((k) => ended.add(k.name.slice('revoked:'.length)));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return results.map((r) => ({
    id: r.id, email: r.email, name: r.name, handle: r.handle, joined: r.created_at, confirmed: !!r.email_verified_at, admin: r.role === 'admin', revoked: ended.has(r.id),
  }));
}
