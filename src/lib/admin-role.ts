/**
 * Who is an Opus admin: the addresses in the Worker variable ADMIN_EMAILS, once confirmed, and nobody else
 * (tests/admin-role.test.ts). The role is also stored on `users.role` because some checks read the database
 * (chat moderators, the moderator emails), so the middleware keeps that column in step with the variable on
 * every request: taking an address off ADMIN_EMAILS ends its admin powers at once, everywhere.
 */
export const parseAdminEmails = (raw: string | undefined) => (raw ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean);

/**
 * The role this member should have now. `null` = what is stored is right, or nothing can be said: an empty or missing
 * ADMIN_EMAILS is read as a configuration slip (a preview without the variable, a mistyped name), never as "nobody is
 * an admin", so it can't strip the only admin's role from a shared database. Taking someone off a non-empty list works.
 */
export function roleChange(stored: string, email: string, confirmed: boolean, admins: string[]): 'admin' | 'member' | null {
  if (!admins.length) return null;
  const should = confirmed && admins.includes(email.trim().toLowerCase());
  if (stored === 'admin' && !should) return 'member';
  if (stored !== 'admin' && should) return 'admin';
  return null;
}
