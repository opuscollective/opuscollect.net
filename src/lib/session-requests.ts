/**
 * The state rule for session requests between two members (Bogo 2026-12-14). One function decides who may do what,
 * so the server, the pages and the tests agree. A request is `pending` until the person who did NOT put the current
 * time on the table answers; accepting confirms it for both. Either person may cancel. No payments.
 */
export type RequestStatus = 'pending' | 'accepted' | 'declined' | 'canceled' | 'expired';
export type RequestAction = 'accept' | 'decline' | 'propose' | 'cancel';

export interface RequestRow {
  status: RequestStatus; from_user_id: string; to_user_id: string; proposed_by: string; start_at: number; expires_at: number | null;
}

/** An unanswered request lapses after this long, and never later than its start. */
export const REQUEST_TTL_MS = 72 * 3_600_000;
export const expiryFor = (now: number, startAt: number) => Math.min(now + REQUEST_TTL_MS, startAt);
/** Longest ahead a time may be proposed. */
export const MAX_AHEAD_DAYS = 180;
/** Earliest a time may be proposed past now. */
export const MIN_LEAD_MS = 30 * 60_000;

export type Outcome = { ok: true; status: RequestStatus; proposedBy: string; canceledBy?: string } | { ok: false; error: string };

/** Whether a pending request has lapsed (its start passed, or nobody answered in time). */
export const isLapsed = (r: Pick<RequestRow, 'status' | 'start_at' | 'expires_at'>, now: number) =>
  r.status === 'pending' && (r.start_at <= now || (r.expires_at != null && r.expires_at <= now));

export function nextRequest(row: RequestRow, actorId: string, action: RequestAction, now: number): Outcome {
  if (actorId !== row.from_user_id && actorId !== row.to_user_id) return { ok: false, error: 'This request isn’t yours.' };
  if (row.status !== 'pending' && row.status !== 'accepted') return { ok: false, error: 'This request is closed.' };
  if (isLapsed(row, now)) return { ok: false, error: 'This request has expired.' };
  const myTurn = row.proposed_by !== actorId;
  if (action === 'cancel') {
    if (row.status === 'accepted' && row.start_at <= now) return { ok: false, error: 'This session has already started.' };
    return { ok: true, status: 'canceled', proposedBy: row.proposed_by, canceledBy: actorId };
  }
  if (row.status === 'accepted') return { ok: false, error: 'This session is already confirmed. Cancel it to ask for another time.' };
  if (!myTurn) return { ok: false, error: 'You’re waiting for their answer.' };
  if (action === 'accept') return { ok: true, status: 'accepted', proposedBy: row.proposed_by };
  if (action === 'decline') return { ok: true, status: 'declined', proposedBy: row.proposed_by };
  if (action === 'propose') return { ok: true, status: 'pending', proposedBy: actorId };
  return { ok: false, error: 'Choose what to do.' };
}

/** What the viewer may do right now, for drawing buttons. */
export function actionsFor(row: RequestRow, viewerId: string, now: number): RequestAction[] {
  const can = (['accept', 'decline', 'propose', 'cancel'] as const).filter((a) => nextRequest(row, viewerId, a, now).ok);
  // The one answering already has Decline; Cancel beside it would be the same button twice. (The rule still allows it.)
  return can.includes('decline') ? can.filter((a) => a !== 'cancel') : can;
}

export type RowState = 'needs_you' | 'waiting' | 'confirmed' | 'closed';
export function stateFor(row: RequestRow, viewerId: string, now: number): RowState {
  if (row.status === 'accepted') return row.start_at > now ? 'confirmed' : 'closed';
  if (row.status === 'pending' && !isLapsed(row, now)) return row.proposed_by === viewerId ? 'waiting' : 'needs_you';
  return 'closed';
}

/** The words for a row's status, from the viewer's side. */
export function statusLabel(row: RequestRow, viewerId: string, now: number): string {
  if (row.status === 'pending' && isLapsed(row, now)) return 'Expired';
  switch (row.status) {
    case 'accepted': return row.start_at > now ? 'Confirmed' : 'Done';
    case 'declined': return 'Declined';
    case 'canceled': return 'Canceled';
    case 'expired': return 'Expired';
    default: {
      const mine = row.proposed_by === viewerId;
      const original = row.proposed_by === row.from_user_id;
      if (mine) return original ? 'Requested' : 'New time proposed';
      return original ? 'Waiting for you' : 'New time proposed';
    }
  }
}
