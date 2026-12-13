import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetLabel, can, netToOpus, nextStatus, parseMoney, platformFee, priceLabel, processorCost, turnaroundLabel, type Action, type ProjectFacts, type ProjectStatus } from '../src/lib/services.ts';
import { formEncode, safeEqual, verifyStripeSignature } from '../src/server/pay.ts';

const f = (status: ProjectStatus, o: Partial<ProjectFacts> = {}): ProjectFacts => ({ status, paymentsOn: false, paid: false, revisions: 1, revisionsUsed: 0, ...o });

test('money is parsed to whole cents or refused', () => {
  assert.equal(parseMoney('150'), 15000);
  assert.equal(parseMoney('$1,250.50'), 125050);
  assert.equal(parseMoney(80), 8000);
  for (const bad of ['', 'abc', '-5', '1.999', '1e3', '12345678', null, {}]) assert.equal(parseMoney(bad), null);
});

test('labels', () => {
  assert.equal(priceLabel('from', 15000), 'From $150');
  assert.equal(priceLabel('fixed', 12550), '$125.50');
  assert.equal(priceLabel('quote', null), 'Ask for a quote');
  assert.equal(budgetLabel(null, null), 'Budget open');
  assert.equal(budgetLabel(15000, 30000), 'Budget $150 to $300');
  assert.equal(budgetLabel(20000, null), 'Budget from $200');
  assert.equal(budgetLabel(null, 20000), 'Budget up to $200');
  assert.equal(budgetLabel(20000, 20000), 'Budget $200');
  assert.equal(turnaroundLabel(7), '1 week');
  assert.equal(turnaroundLabel(3), '3 days');
});

test('the happy path without payments', () => {
  assert.equal(nextStatus(f('inquiry'), 'provider', 'propose'), 'proposed');
  assert.equal(nextStatus(f('proposed'), 'client', 'accept'), 'active');
  assert.equal(nextStatus(f('active'), 'provider', 'deliver'), 'delivered');
  assert.equal(nextStatus(f('delivered'), 'client', 'complete'), 'completed');
});

test('with payments on, accepting waits for payment and only the payment provider can mark it paid', () => {
  assert.equal(nextStatus(f('proposed', { paymentsOn: true }), 'client', 'accept'), 'accepted');
  assert.equal(nextStatus(f('accepted', { paymentsOn: true }), 'client', 'paid'), null);
  assert.equal(nextStatus(f('accepted', { paymentsOn: true }), 'provider', 'paid'), null);
  assert.equal(nextStatus(f('accepted', { paymentsOn: true }), 'system', 'paid'), 'active');
  // Work cannot be delivered before it is paid.
  assert.equal(nextStatus(f('accepted', { paymentsOn: true }), 'provider', 'deliver'), null);
});

test('each step belongs to one side', () => {
  assert.equal(can(f('inquiry'), 'client', 'propose'), false);
  assert.equal(can(f('proposed'), 'provider', 'accept'), false);
  assert.equal(can(f('active'), 'client', 'deliver'), false);
  assert.equal(can(f('delivered'), 'provider', 'complete'), false);
  assert.equal(can(f('delivered'), 'provider', 'revise'), false);
  // Nobody but an admin settles a review, and only a review.
  assert.equal(nextStatus(f('disputed'), 'client', 'resolve_complete'), null);
  assert.equal(nextStatus(f('active'), 'admin', 'resolve_cancel'), null);
  assert.equal(nextStatus(f('disputed'), 'admin', 'resolve_cancel'), 'cancelled');
});

test('revisions stop at the agreed allowance', () => {
  assert.equal(can(f('delivered', { revisions: 1, revisionsUsed: 0 }), 'client', 'revise'), true);
  assert.equal(can(f('delivered', { revisions: 1, revisionsUsed: 1 }), 'client', 'revise'), false);
  assert.equal(can(f('delivered', { revisions: 0 }), 'client', 'revise'), false);
});

test('cancel and dispute', () => {
  assert.equal(can(f('active'), 'client', 'cancel'), true);
  assert.equal(can(f('active'), 'provider', 'cancel'), true);
  // After a paid delivery it is a review, not a cancel: the client cannot take the work and the refund.
  assert.equal(can(f('delivered', { paid: true }), 'client', 'cancel'), false);
  assert.equal(can(f('revision', { paid: true }), 'client', 'cancel'), false);
  assert.equal(can(f('revision', { paid: true }), 'client', 'dispute'), true);
  assert.equal(can(f('revision'), 'client', 'cancel'), true);
  assert.equal(can(f('delivered', { paid: true }), 'client', 'dispute'), true);
  // An unpaid project has nothing to review.
  assert.equal(can(f('active'), 'client', 'dispute'), false);
  assert.equal(can(f('inquiry'), 'client', 'cancel'), false);
});

test('finished projects cannot move', () => {
  const all: Action[] = ['propose', 'accept', 'decline', 'withdraw', 'paid', 'deliver', 'revise', 'complete', 'cancel', 'dispute', 'resolve_complete', 'resolve_cancel'];
  for (const s of ['completed', 'declined', 'withdrawn', 'cancelled'] as ProjectStatus[]) for (const who of ['client', 'provider', 'system', 'admin'] as const) for (const a of all) assert.equal(nextStatus(f(s, { paid: true }), who, a), null, s + ' ' + who + ' ' + a);
});

test('the platform fee', () => {
  assert.equal(platformFee(20000, 1000), 2000);
  assert.equal(platformFee(1999, 1000), 200);
  assert.equal(platformFee(1000, 1000, 300), 300);
  assert.equal(platformFee(100, 1000, 300), 100); // never more than the price
  assert.equal(platformFee(20000, 0), 0);
});

test('card fees against a 10% fee: small projects lose money', () => {
  assert.equal(processorCost(20000), 580 + 30 + 50 + 25);
  assert.ok(netToOpus(1000, 1000) < 100);      // $10 project: 10% is $1, processing is about 87 cents
  assert.ok(netToOpus(500, 1000) < 0);         // $5 project loses money
  assert.ok(netToOpus(20000, 1000) > 1200);    // $200 project keeps about $13
});

test('Stripe form encoding', () => {
  assert.equal(formEncode({ a: 1, b: { c: 'x y', d: { e: true } }, l: [{ q: 1 }], n: null }), 'a=1&b%5Bc%5D=x%20y&b%5Bd%5D%5Be%5D=true&l%5B0%5D%5Bq%5D=1');
});

async function sign(body: string, secret: string, t: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(t + '.' + body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

test('webhook signatures', async () => {
  const body = '{"id":"evt_1","type":"checkout.session.completed"}', secret = 'whsec_test', nowMs = 1_800_000_000_000, t = nowMs / 1000;
  const good = await sign(body, secret, t);
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${good}`, secret, nowMs), true);
  // Extra entries and a second signature (a rolled secret) are fine.
  assert.equal(await verifyStripeSignature(body, `t=${t},v0=abc,v1=${'0'.repeat(64)},v1=${good},payload=dead`, secret, nowMs), true);
  assert.equal(await verifyStripeSignature(body + ' ', `t=${t},v1=${good}`, secret, nowMs), false, 'changed body');
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${good}`, 'whsec_other', nowMs), false, 'wrong secret');
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${good}`, secret, nowMs + 301_000), false, 'too old');
  assert.equal(await verifyStripeSignature(body, `t=${t},v0=${good}`, secret, nowMs), false, 'v0 is never accepted');
  assert.equal(await verifyStripeSignature(body, null, secret, nowMs), false);
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${good}`, '', nowMs), false, 'no secret configured');
  assert.equal(safeEqual('abc', 'abd'), false);
});
