/**
 * How much a credit can be trusted, in words people understand. Opus never calls a credit "verified":
 * - confirmed: someone else credited a member, and that member confirmed it on Opus.
 * - self: a member credited themselves (for example the role they chose when adding a work).
 * - pending: a member was credited and hasn't answered yet.
 * - listed: a name typed by the work's owner for someone who isn't on Opus.
 * - imported: a name taken from a public source (MusicBrainz, a streaming service) that the owner chose to keep.
 * A member who puts themselves on somebody else's work is asking its owner: until the owner agrees, only the two of them see it.
 * Declined credits are never shown.
 */
export type CreditTrust = 'confirmed' | 'self' | 'pending' | 'listed' | 'imported';

export function creditTrust(c: { status: string; userId: string | null; createdBy: string | null; source?: string | null }): CreditTrust {
  if (c.status === 'pending') return 'pending';
  if (c.status === 'unlinked' || !c.userId) return c.source ? 'imported' : 'listed';
  return c.userId === c.createdBy ? 'self' : 'confirmed';
}

export const TRUST_LABEL: Record<CreditTrust, string> = {
  confirmed: 'Confirmed',
  self: 'Self-reported',
  pending: 'Awaiting confirmation',
  listed: 'Not on Opus',
  imported: 'Imported',
};

export const TRUST_HELP: Record<CreditTrust, string> = {
  confirmed: 'Confirmed on Opus by the person credited.',
  self: 'Added by the member themselves.',
  pending: 'Sent to the member, who hasn’t answered yet.',
  listed: 'Named by the work’s owner. This person isn’t on Opus.',
  imported: 'Taken from a public source. This person hasn’t confirmed it on Opus.',
};

/** A member asking to be credited on somebody else's work. The member can take it back; only the work's owner can say yes. */
export const isAsk = (c: { status: string; userId: string | null; createdBy: string | null }, ownerId: string) =>
  c.status === 'pending' && !!c.userId && c.userId === c.createdBy && c.userId !== ownerId;
/** Whether this viewer may see the credit at all: declined never shows, and an unanswered ask is between the asker and the owner. */
export const creditShows = (c: { status: string; userId: string | null; createdBy: string | null }, ownerId: string, viewerId: string | null) =>
  c.status !== 'declined' && (!isAsk(c, ownerId) || viewerId === ownerId || viewerId === c.userId);
