/**
 * Payments for Services, behind one small interface so the rest of Opus never talks to a payment company directly.
 *
 * NOTHING HERE TAKES REAL MONEY. Two adapters exist:
 *   mock    no network, no money: a labelled test page stands in for the card form. Never on production.
 *   stripe  Stripe Connect in TEST MODE only: the key must start with `sk_test_`. A live key is refused in code
 *           (`LIVE_PAYMENTS_APPROVED`), whatever is configured, until Bogo approves live payments.
 * With no adapter (the default everywhere) projects run without payment and say so.
 *
 * The Stripe model (docs/services-and-payments.md has the reasoning and the official pages it comes from):
 * - Each provider has their own Stripe connected account. Stripe hosts onboarding and identity checks; Opus stores
 *   the account id and whether it is ready, never bank or identity details.
 * - A project is paid with a **destination charge** made through Stripe Checkout: the money goes to the provider's
 *   own Stripe balance at once, less the platform fee. Opus never holds funds, and nothing here is escrow.
 * - Payouts from that balance to the provider's bank are on a manual schedule: Opus triggers the payout when the
 *   client approves the delivery (`release`). Stripe's rules cap how long a balance may wait.
 * - A cancellation before delivery is a full refund with the transfer reversed and the fee returned.
 * - Stripe's messages arrive at /api/pay/webhook, are checked by signature (`verifyStripeSignature`) and handled
 *   once each (`pay_events`).
 * The Stripe adapter has never run against Stripe: there are no keys yet. It follows the v1 API as documented;
 * the first job once test keys exist is to run every call on the preview and fix what differs.
 */

/** Flip only with Bogo's written approval of live payments, terms, refund policy and legal review. */
export const LIVE_PAYMENTS_APPROVED = false;

export interface CheckoutInput { projectId: string; title: string; amountCents: number; currency: string; feeCents: number; destination: string; origin: string; email: string }
export interface PayAdapter {
  name: 'stripe' | 'mock';
  /** Always true today: no adapter can move real money. */
  test: boolean;
  createAccount(user: { id: string; email: string }): Promise<string>;
  onboardingUrl(accountId: string, origin: string): Promise<string>;
  accountReady(accountId: string): Promise<{ ready: boolean; detail: string }>;
  checkout(input: CheckoutInput): Promise<{ ref: string; url: string }>;
  refund(intent: string): Promise<void>;
  /** Close a payment page that was opened and not used. Best effort. */
  expire(ref: string): Promise<void>;
  release(accountId: string, amountCents: number, currency: string, projectId: string): Promise<void>;
}

export class PayError extends Error {}

/** Which adapter this deployment uses, or null when payments are off (the default). */
export function payAdapter(env: Env): PayAdapter | null {
  const mode = env.PAY_MODE ?? '';
  // Production takes no payment of any kind, test or live, until Bogo approves integrated payments in writing
  // (2026-12-13: "Keep integrated payments disabled until approved"). A stray PAY_MODE there changes nothing.
  if (env.SITE_ENV === 'production' && !LIVE_PAYMENTS_APPROVED) return null;
  if (mode === 'mock') return env.SITE_ENV === 'production' ? null : mockAdapter(env.MOCK_PAY_FAIL ?? '');
  if (mode === 'stripe') {
    const key = env.STRIPE_SECRET_KEY ?? '';
    if (key.startsWith('sk_test_') || (LIVE_PAYMENTS_APPROVED && key.startsWith('sk_live_'))) return stripeAdapter(key);
  }
  return null;
}

/** The platform fee rate in basis points. A proposal (Bogo 2026-12-12: 10%, not final, never advertised). */
export function feeBps(env: Env): number {
  const n = Number(env.PLATFORM_FEE_BPS ?? '1000');
  return Number.isFinite(n) && n >= 0 && n <= 3000 ? Math.round(n) : 1000;
}

/** The smallest platform fee on a project, in cents. A proposal like the rate (Bogo 2026-12-13: consider $3). */
export function feeMinCents(env: Env): number {
  const n = Number(env.PLATFORM_MIN_FEE_CENTS ?? '300');
  return Number.isFinite(n) && n >= 0 && n <= 5000 ? Math.round(n) : 300;
}

/* ------------------------------------------------------------------ mock */

/** `failing` (MOCK_PAY_FAIL, local testing only) names the steps that should fail: "release", "refund". */
function mockAdapter(failing = ''): PayAdapter {
  const fail = (step: string) => { if (failing.split(',').includes(step)) throw new PayError('The test payment service refused the ' + step + '.'); };
  return {
    name: 'mock', test: true,
    createAccount: async (u) => 'mock_acct_' + u.id,
    onboardingUrl: async (_id, origin) => origin + '/services/payouts?mock=done',
    accountReady: async () => ({ ready: true, detail: '' }),
    checkout: async (i) => { const ref = 'mock_cs_' + i.projectId + '_' + Date.now().toString(36); return { ref, url: i.origin + '/projects/' + i.projectId + '?testpay=' + encodeURIComponent(ref) }; },
    refund: async () => { fail('refund'); },
    expire: async () => {},
    release: async () => { fail('release'); },
  };
}

/* ------------------------------------------------------------------ Stripe (test mode) */

const API = 'https://api.stripe.com/v1';

/** Stripe's form encoding: nested keys as a[b][c]. */
export function formEncode(obj: Record<string, unknown>, prefix = ''): string {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? prefix + '[' + k + ']' : k;
    if (Array.isArray(v)) v.forEach((x, i) => out.push(typeof x === 'object' ? formEncode(x as Record<string, unknown>, key + '[' + i + ']') : encodeURIComponent(key + '[' + i + ']') + '=' + encodeURIComponent(String(x))));
    else if (typeof v === 'object') out.push(formEncode(v as Record<string, unknown>, key));
    else out.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(v)));
  }
  return out.filter(Boolean).join('&');
}

function stripeAdapter(key: string): PayAdapter {
  const call = async <T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, body?: Record<string, unknown>, opts: { account?: string; idem?: string } = {}): Promise<T> => {
    const headers: Record<string, string> = { authorization: 'Bearer ' + key };
    if (body) headers['content-type'] = 'application/x-www-form-urlencoded';
    if (opts.account) headers['stripe-account'] = opts.account;
    // The same request sent twice (a retry, a double tap) must not charge, refund or pay out twice.
    if (opts.idem) headers['idempotency-key'] = opts.idem;
    const r = await fetch(API + path, { method, headers, body: body ? formEncode(body) : undefined });
    const j = (await r.json().catch(() => ({}))) as { error?: { message?: string } } & T;
    if (!r.ok) throw new PayError(j.error?.message ?? 'The payment service refused the request.');
    return j;
  };
  return {
    name: 'stripe', test: key.startsWith('sk_test_'),
    async createAccount(u) {
      // The member's address is not sent: Stripe asks for it itself, and the request stays identical on a retry.
      // Opus is the platform that pays Stripe's fees and carries losses; the provider gets Stripe's Express dashboard.
      const a = await call<{ id: string }>('POST', '/accounts', {
        controller: { fees: { payer: 'application' }, losses: { payments: 'application' }, stripe_dashboard: { type: 'express' } },
        capabilities: { transfers: { requested: true } },
        settings: { payouts: { schedule: { interval: 'manual' } } },
        metadata: { opus_user: u.id },
      }, { idem: 'acct_' + u.id });
      return a.id;
    },
    async onboardingUrl(accountId, origin) {
      const l = await call<{ url: string }>('POST', '/account_links', { account: accountId, type: 'account_onboarding', refresh_url: origin + '/services/payouts?again=1', return_url: origin + '/services/payouts?back=1' });
      return l.url;
    },
    async accountReady(accountId) {
      const a = await call<{ payouts_enabled?: boolean; capabilities?: { transfers?: string }; requirements?: { disabled_reason?: string | null; currently_due?: string[] } }>('GET', '/accounts/' + encodeURIComponent(accountId));
      const ready = a.capabilities?.transfers === 'active' && !!a.payouts_enabled;
      return { ready, detail: ready ? '' : a.requirements?.disabled_reason || ((a.requirements?.currently_due?.length ?? 0) > 0 ? 'Stripe needs more information.' : 'Not finished yet.') };
    },
    async checkout(i) {
      const s = await call<{ id: string; url: string }>('POST', '/checkout/sessions', {
        mode: 'payment',
        client_reference_id: i.projectId,
        line_items: [{ quantity: 1, price_data: { currency: i.currency.toLowerCase(), unit_amount: i.amountCents, product_data: { name: i.title.slice(0, 120) } } }],
        payment_intent_data: { application_fee_amount: i.feeCents, transfer_data: { destination: i.destination }, metadata: { opus_project: i.projectId } },
        metadata: { opus_project: i.projectId },
        success_url: i.origin + '/projects/' + i.projectId + '?paid=1',
        cancel_url: i.origin + '/projects/' + i.projectId,
      }, { idem: 'cs_' + i.projectId + '_' + i.amountCents + '_' + i.feeCents + '_' + i.destination });
      return { ref: s.id, url: s.url };
    },
    async expire(ref) {
      await call('POST', '/checkout/sessions/' + encodeURIComponent(ref) + '/expire');
    },
    async refund(intent) {
      await call('POST', '/refunds', { payment_intent: intent, reverse_transfer: true, refund_application_fee: true }, { idem: 'rf_' + intent });
    },
    async release(accountId, amountCents, currency, projectId) {
      await call('POST', '/payouts', { amount: amountCents, currency: currency.toLowerCase(), metadata: { opus_project: projectId } }, { account: accountId, idem: 'po_' + projectId });
    },
  };
}

/* ------------------------------------------------------------------ webhook signature */

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
/** Compare without leaking where two strings differ. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/**
 * Stripe's documented check: the header carries `t=<seconds>` and one or more `v1=<hex>`; the signature is
 * HMAC-SHA256 of "<t>.<raw body>" with the endpoint's secret. Only `t` and `v1` are read; anything else in the
 * header is ignored. A message older than `toleranceSec` (Stripe's default, five minutes) is refused.
 */
export async function verifyStripeSignature(rawBody: string, header: string | null, secret: string, nowMs = Date.now(), toleranceSec = 300): Promise<boolean> {
  if (!header || !secret) return false;
  let t = '';
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v; else if (k === 'v1') sigs.push(v);
  }
  if (!/^\d{1,12}$/.test(t) || !sigs.length) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > toleranceSec) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const want = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(t + '.' + rawBody)));
  return sigs.some((s) => safeEqual(s, want));
}
