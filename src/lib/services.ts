/**
 * Professional Services and paid opportunities: the rules, with no database in them (tests/services.test.ts).
 *
 * One identity: a member lists services on their own profile and can also hire. A studio's owner lists services
 * on the studio's profile the same way. Paid work is always worded as paid and is separate from voluntary
 * collaboration: asking for a Session or contributing to a Demo never creates anything here.
 *
 * A piece of paid work is a **project**: one client, one provider, an agreed scope (price, deliverables,
 * turnaround, revisions) and one lifecycle (`nextStatus`). Every page and every API call goes through `can()`.
 */

/** Categories. The first eight are the Demo NEEDS keys, so a Demo's need and a service line up. */
export const CATEGORIES = [
  ['production', 'Music production'], ['vocals', 'Vocals'], ['feature', 'Vocal feature'], ['songwriting', 'Songwriting'],
  ['mixing', 'Mixing'], ['mastering', 'Mastering'], ['engineering', 'Recording engineering'], ['instrumentation', 'Instrumentation'],
  ['session', 'Session musician'], ['photography', 'Photography'], ['videography', 'Videography'], ['direction', 'Creative direction'],
] as const;
export type CategoryKey = (typeof CATEGORIES)[number][0];
const CAT = new Map<string, string>(CATEGORIES);
export const isCategory = (v: unknown): v is CategoryKey => typeof v === 'string' && CAT.has(v);
export const categoryLabel = (k: string) => CAT.get(k) ?? '';

export type PriceKind = 'fixed' | 'from' | 'quote';
export type WorkMode = 'remote' | 'in_person' | 'both';
export const MODE_LABEL: Record<WorkMode, string> = { remote: 'Remote', in_person: 'In person', both: 'Remote or in person' };
export const isMode = (v: unknown): v is WorkMode => v === 'remote' || v === 'in_person' || v === 'both';

export const SERVICE_LIMITS = {
  /** Services one profile can list. */
  perProfile: 8,
  /** Open opportunities one member can have at a time. */
  openOpportunities: 5,
  /** Smallest and largest price, in cents. The floor exists because card fees swallow tiny amounts (docs/services-and-payments.md). */
  minCents: 1000, maxCents: 2_000_000,
  maxTurnaroundDays: 180, maxRevisions: 10,
  inquiriesPerDay: 10, proposalsPerDay: 15,
  /** Unanswered inquiries one person may have waiting with the same provider. */
  openPerPair: 2,
} as const;

/** "1,250.50", "$80" or 80 → cents, or null. */
export function parseMoney(v: unknown): number | null {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.replace(/[$,\s]/g, '') : '';
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}
export const money = (cents: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100);
export function priceLabel(kind: PriceKind, cents: number | null, currency = 'USD'): string {
  if (kind === 'quote' || cents == null) return 'Ask for a quote';
  return (kind === 'from' ? 'From ' : '') + money(cents, currency);
}
export function budgetLabel(min: number | null, max: number | null, currency = 'USD'): string {
  if (min == null && max == null) return 'Budget open';
  if (min != null && max != null && max > min) return 'Budget ' + money(min, currency) + ' to ' + money(max, currency);
  return min == null ? 'Budget up to ' + money(max as number, currency) : max == null ? 'Budget from ' + money(min, currency) : 'Budget ' + money(min, currency);
}
export const turnaroundLabel = (days: number | null) => (!days ? '' : days === 1 ? '1 day' : days % 7 === 0 && days <= 56 ? (days === 7 ? '1 week' : days / 7 + ' weeks') : days + ' days');
export const revisionsLabel = (n: number) => (n === 0 ? 'No revisions' : n === 1 ? '1 revision' : n + ' revisions');

/* ------------------------------------------------------------------ the lifecycle */

/**
 * inquiry   the client asked; nothing is agreed.
 * proposed  the provider named the scope and price; the client has not answered.
 * accepted  the client agreed; payment is due (only when payments are on).
 * active    work is under way (straight from the proposal when payments are off).
 * delivered the provider says it is done; the client reviews.
 * revision  the client asked for changes within the agreed allowance.
 * completed the client approved. Final.
 * declined / withdrawn / cancelled  final, nothing owed.
 * disputed  a paid project one side has flagged; a person at Opus has to look. Not final.
 */
export type ProjectStatus = 'inquiry' | 'proposed' | 'accepted' | 'active' | 'delivered' | 'revision' | 'completed' | 'declined' | 'withdrawn' | 'cancelled' | 'disputed';
export type Role = 'client' | 'provider';
export type Action = 'propose' | 'accept' | 'decline' | 'withdraw' | 'paid' | 'deliver' | 'revise' | 'complete' | 'cancel' | 'dispute' | 'resolve_complete' | 'resolve_cancel';
export const FINAL: ReadonlySet<ProjectStatus> = new Set(['completed', 'declined', 'withdrawn', 'cancelled']);
export const STATUS_LABEL: Record<ProjectStatus, string> = {
  inquiry: 'Inquiry', proposed: 'Proposal sent', accepted: 'Awaiting payment', active: 'In progress', delivered: 'Delivered', revision: 'Changes requested',
  completed: 'Completed', declined: 'Declined', withdrawn: 'Withdrawn', cancelled: 'Cancelled', disputed: 'Under review',
};

export interface ProjectFacts { status: ProjectStatus; paymentsOn: boolean; paid: boolean; revisions: number; revisionsUsed: number }

/**
 * The one rule for what may happen next. `who` is 'client', 'provider', 'system' (the payment provider's signed
 * message) or 'admin' (a person at Opus resolving a dispute). Returns the new status, or null when not allowed.
 */
export function nextStatus(f: ProjectFacts, who: Role | 'system' | 'admin', action: Action): ProjectStatus | null {
  const s = f.status;
  switch (action) {
    case 'propose': return who === 'provider' && (s === 'inquiry' || s === 'proposed') ? 'proposed' : null;
    case 'accept': return who === 'client' && s === 'proposed' ? (f.paymentsOn ? 'accepted' : 'active') : null;
    case 'decline': return (who === 'provider' && s === 'inquiry') || (who === 'client' && s === 'proposed') ? 'declined' : null;
    case 'withdraw': return (who === 'client' && s === 'inquiry') || (who === 'provider' && s === 'proposed') ? 'withdrawn' : null;
    case 'paid': return who === 'system' && s === 'accepted' ? 'active' : null;
    case 'deliver': return who === 'provider' && (s === 'active' || s === 'revision') ? 'delivered' : null;
    case 'revise': return who === 'client' && s === 'delivered' && f.revisionsUsed < f.revisions ? 'revision' : null;
    case 'complete': return who === 'client' && s === 'delivered' ? 'completed' : null;
    // Before the first delivery either person can stop. Once paid work has been delivered (also while changes are
    // being made) it is a review by Opus, not a cancel: nobody takes the work and the refund.
    case 'cancel': return (who === 'client' || who === 'provider') && (s === 'accepted' || s === 'active' || ((s === 'revision' || s === 'delivered') && !f.paid)) ? 'cancelled' : null;
    case 'dispute': return (who === 'client' || who === 'provider') && f.paid && (s === 'active' || s === 'delivered' || s === 'revision') ? 'disputed' : null;
    case 'resolve_complete': return who === 'admin' && s === 'disputed' ? 'completed' : null;
    case 'resolve_cancel': return who === 'admin' && s === 'disputed' ? 'cancelled' : null;
  }
}
export const can = (f: ProjectFacts, who: Role, action: Action) => nextStatus(f, who, action) !== null;

/** What the viewer should do now, as one plain line. */
export function nextLine(f: ProjectFacts, who: Role, other: string): string {
  switch (f.status) {
    case 'inquiry': return who === 'provider' ? 'Reply with a proposal: what you will deliver, by when, and the price.' : `Waiting for ${other} to reply with a proposal.`;
    case 'proposed': return who === 'client' ? 'Read the proposal. Accepting it is the agreement for this project.' : `Waiting for ${other} to answer your proposal.`;
    case 'accepted': return who === 'client' ? 'Pay to start the project.' : `Waiting for ${other} to pay. Don’t start until this says In progress.`;
    case 'active': return who === 'provider' ? 'Do the work, then mark it delivered.' : `${other} is working on it.`;
    case 'delivered': return who === 'client' ? 'Review the delivery. Approve it, or ask for changes.' : `Waiting for ${other} to review.`;
    case 'revision': return who === 'provider' ? 'Changes were requested. Deliver again when ready.' : `${other} is making your changes.`;
    case 'disputed': return 'This project is under review by Opus. Keep your messages and files here.';
    case 'completed': return 'Completed.';
    case 'declined': return 'Declined.'; case 'withdrawn': return 'Withdrawn.'; case 'cancelled': return 'Cancelled.';
  }
}

/* ------------------------------------------------------------------ money */

/**
 * The platform fee on a project, in cents. `bps` is basis points (1000 = 10%). The rate is a PROPOSAL: it is read
 * from configuration, shown only inside a project to the two people in it, and never advertised (Bogo 2026-12-12).
 */
export function platformFee(priceCents: number, bps: number, minFeeCents = 0): number {
  if (priceCents <= 0 || bps <= 0) return 0;
  return Math.min(priceCents, Math.max(minFeeCents, Math.round((priceCents * bps) / 10_000)));
}

/**
 * What a card payment of this size costs Opus when Opus is the one paying the processor (destination charges),
 * from Stripe's published US prices on 2026-12-12: 2.9% + 30¢ a charge, 0.25% + 25¢ a payout. The $2 a month for
 * each account that is paid out is not per project and is left out here. Used by the fee table in the document
 * and by tests; never shown to members.
 */
export function processorCost(priceCents: number): number {
  return Math.round(priceCents * 0.029) + 30 + Math.round(priceCents * 0.0025) + 25;
}
export const netToOpus = (priceCents: number, bps: number, minFeeCents = 0) => platformFee(priceCents, bps, minFeeCents) - processorCost(priceCents);
