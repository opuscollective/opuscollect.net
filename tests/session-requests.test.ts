import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionsFor, expiryFor, isLapsed, nextRequest, stateFor, statusLabel, REQUEST_TTL_MS, type RequestRow } from '../src/lib/session-requests.ts';

const A = 'user-a', B = 'user-b', C = 'user-c';
const NOW = 1_800_000_000_000;
const row = (o: Partial<RequestRow> = {}): RequestRow => ({ status: 'pending', from_user_id: A, to_user_id: B, proposed_by: A, start_at: NOW + 7 * 86_400_000, expires_at: NOW + REQUEST_TTL_MS, ...o });
const ok = (r: ReturnType<typeof nextRequest>) => { assert.equal(r.ok, true); return r as Extract<typeof r, { ok: true }>; };

test('the recipient may accept, decline or propose; the requester may not answer their own request', () => {
  for (const a of ['accept', 'decline', 'propose'] as const) {
    assert.equal(nextRequest(row(), B, a, NOW).ok, true, a);
    assert.equal(nextRequest(row(), A, a, NOW).ok, false, a);
  }
});

test('proposing swaps the roles', () => {
  const o = ok(nextRequest(row(), B, 'propose', NOW));
  assert.equal(o.status, 'pending');
  assert.equal(o.proposedBy, B);
  const after = row({ proposed_by: o.proposedBy });
  assert.equal(nextRequest(after, B, 'accept', NOW).ok, false); // can't accept your own proposal
  assert.equal(nextRequest(after, A, 'accept', NOW).ok, true);
  assert.equal(ok(nextRequest(after, A, 'propose', NOW)).proposedBy, A);
});

test('accepting and declining give the right status', () => {
  assert.equal(ok(nextRequest(row(), B, 'accept', NOW)).status, 'accepted');
  assert.equal(ok(nextRequest(row(), B, 'decline', NOW)).status, 'declined');
});

test('either person may cancel a pending or accepted request', () => {
  for (const status of ['pending', 'accepted'] as const) for (const who of [A, B]) {
    const o = ok(nextRequest(row({ status }), who, 'cancel', NOW));
    assert.equal(o.status, 'canceled');
    assert.equal(o.canceledBy, who);
  }
});

test('an accepted request cannot be accepted, declined or re-proposed', () => {
  for (const a of ['accept', 'decline', 'propose'] as const) for (const who of [A, B]) assert.equal(nextRequest(row({ status: 'accepted' }), who, a, NOW).ok, false);
});

test('a confirmed session that has started cannot be canceled', () => {
  assert.equal(nextRequest(row({ status: 'accepted', start_at: NOW - 1000, expires_at: null }), A, 'cancel', NOW).ok, false);
});

test('closed requests allow nothing', () => {
  for (const status of ['declined', 'canceled', 'expired'] as const) for (const a of ['accept', 'decline', 'propose', 'cancel'] as const) assert.equal(nextRequest(row({ status }), B, a, NOW).ok, false);
});

test('a stranger can do nothing', () => {
  for (const a of ['accept', 'decline', 'propose', 'cancel'] as const) assert.equal(nextRequest(row(), C, a, NOW).ok, false);
});

test('a lapsed request (start passed, or unanswered for 72 hours) cannot be answered', () => {
  assert.equal(isLapsed(row({ start_at: NOW - 1 }), NOW), true);
  assert.equal(isLapsed(row({ expires_at: NOW - 1 }), NOW), true);
  assert.equal(nextRequest(row({ expires_at: NOW - 1 }), B, 'accept', NOW).ok, false);
  assert.equal(isLapsed(row({ status: 'accepted', expires_at: NOW - 1 }), NOW), false);
});

test('expiry is 72 hours, and never after the start', () => {
  assert.equal(expiryFor(NOW, NOW + 30 * 86_400_000), NOW + REQUEST_TTL_MS);
  assert.equal(expiryFor(NOW, NOW + 3_600_000), NOW + 3_600_000);
});

test('actions, state and words are drawn from the viewer’s side', () => {
  assert.deepEqual(actionsFor(row(), B, NOW).sort(), ['accept', 'decline', 'propose']);
  assert.deepEqual(actionsFor(row(), A, NOW), ['cancel']);
  assert.equal(stateFor(row(), B, NOW), 'needs_you');
  assert.equal(stateFor(row(), A, NOW), 'waiting');
  assert.equal(stateFor(row({ status: 'accepted' }), A, NOW), 'confirmed');
  assert.equal(stateFor(row({ status: 'declined' }), A, NOW), 'closed');
  assert.equal(statusLabel(row(), A, NOW), 'Requested');
  assert.equal(statusLabel(row(), B, NOW), 'Waiting for you');
  assert.equal(statusLabel(row({ proposed_by: B }), A, NOW), 'New time proposed');
  assert.equal(statusLabel(row({ proposed_by: B }), B, NOW), 'New time proposed');
  assert.equal(statusLabel(row({ status: 'accepted' }), A, NOW), 'Confirmed');
  assert.equal(statusLabel(row({ expires_at: NOW - 1 }), A, NOW), 'Expired');
});
