/**
 * Who is an Opus admin: the addresses in the Worker variable ADMIN_EMAILS, once confirmed, and nobody else
 * (tests/admin-role.test.ts). The role is also stored on `users.role` because some checks read the database
 * (chat moderators, the moderator emails), so the middleware keeps that column in step with the variable on
 * every request: taking an address off ADMIN_EMAILS ends its admin powers at once, everywhere.
 */
export const parseAdminEmails = (raw: string | undefined) => (raw ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean);

/** The role this member should have now. `null` = what is stored is right. */
export function roleChange(stored: string, email: string, confirmed: boolean, admins: string[]): 'admin' | 'member' | null {
  const should = confirmed && admins.includes(email.trim().toLowerCase());
  if (stored === 'admin' && !should) return 'member';
  if (stored !== 'admin' && should) return 'admin';
  return null;
}
