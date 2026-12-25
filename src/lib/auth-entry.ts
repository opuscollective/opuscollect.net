/**
 * Who sees which door on the sign-in family. Pure rules, no reading of cookies or tables here: the pages pass in what
 * the server already knows (src/server/access.ts). Nothing in this file lets anyone in; the Worker checks every
 * invitation again when an account is made. Tests: tests/auth-entry.test.ts.
 */
export interface Entry { lead: string; label: string; href: string }

/** The one line under the card on /sign-in: how someone new gets in, by the access policy in force. */
export function entryFor(o: { gated: boolean; holdsInvite?: boolean; groupInvite?: string; next?: string }): Entry {
  const next = o.next ? `next=${encodeURIComponent(o.next)}` : '';
  if (o.groupInvite) return { lead: 'New to Opus?', label: 'Create an account', href: `/sign-up?invite=${encodeURIComponent(o.groupInvite)}&join=1` };
  if (o.gated && o.holdsInvite) return { lead: 'You’re invited.', label: 'Claim your invitation', href: `/sign-up?setup=individual${next ? '&' + next : ''}` };
  if (o.gated) return { lead: 'New to Opus?', label: 'Request early access', href: '/sign-up?ask=1' };
  return { lead: 'New to Opus?', label: 'Create an account', href: `/sign-up${next ? '?' + next : ''}` };
}

export type InviteState = 'live' | 'used' | 'expired' | 'ended' | 'unknown';
/** Why an invitation does or doesn't work, said plainly. The order matters: an ended one is ended even if it was also used. */
export function inviteState(i: { live: boolean; revoked: boolean; uses: number; maxUses: number; expiresAt: number | null } | null, at = Date.now()): InviteState {
  if (!i) return 'unknown';
  if (i.live) return 'live';
  if (i.revoked) return 'ended';
  if (i.uses >= i.maxUses) return 'used';
  if (i.expiresAt && i.expiresAt <= at) return 'expired';
  return 'ended';
}
export const INVITE_SAYS: Record<Exclude<InviteState, 'live'>, { title: string; lead: string }> = {
  used: { title: 'This invitation has been used', lead: 'Each one opens a single account. If it was yours, sign in.' },
  expired: { title: 'This invitation has expired', lead: 'Ask the person who sent it for a new one, or request early access.' },
  ended: { title: 'This invitation is no longer active', lead: 'Ask the person who sent it, or request early access.' },
  unknown: { title: 'That invitation isn’t valid', lead: 'Check the link you were sent, or request early access.' },
};

/**
 * Discord first or email first. Presentation only: both ways in are always there. Someone who came through the Opus
 * Discord (a link carrying ?from=discord, remembered for a week, or a link pressed on discord.com) sees Discord first.
 */
export function discordFirst(o: { from?: string | null; remembered?: string; referrer?: string | null; note?: string | null }): boolean {
  if (o.from === 'discord' || o.remembered === 'discord') return true;
  if (o.note || !o.referrer) return false; // coming back from Discord's own screen with an error is not an arrival
  try { return /(^|\.)discord(app)?\.com$/.test(new URL(o.referrer).hostname); } catch { return false; }
}
