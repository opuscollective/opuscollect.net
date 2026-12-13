import type { APIRoute } from 'astro';
import { verifyStripeSignature } from '@/server/pay';
import { handleStripeEvent } from '@/server/services';

export const prerender = false;

/**
 * Stripe's messages (payment completed, refunded, chargeback, account updated). Nothing here trusts the body
 * until its signature is verified against STRIPE_WEBHOOK_SECRET on the raw bytes. Each event is handled once.
 * A failure answers 500 so Stripe sends it again; a bad signature answers 400 and says nothing more.
 */
export const POST: APIRoute = async ({ locals, request }) => {
  const env = locals.runtime.env;
  const secret = env.STRIPE_WEBHOOK_SECRET ?? '';
  // Listens whenever the signing secret is set, so a refund or chargeback on an earlier test project still arrives
  // after payments are switched off again.
  if (!secret) return new Response(null, { status: 404 });
  const len = Number(request.headers.get('content-length') ?? '0');
  if (len > 512_000) return new Response(null, { status: 413 });
  const raw = await request.text();
  if (raw.length > 512_000 || !(await verifyStripeSignature(raw, request.headers.get('stripe-signature'), secret))) return new Response(null, { status: 400 });
  try {
    const ev = JSON.parse(raw) as { id?: string; type?: string; livemode?: boolean };
    // Test mode only: a live event is acknowledged and dropped.
    if (ev.livemode === true) return new Response(JSON.stringify({ received: true, ignored: 'live' }), { status: 200, headers: { 'content-type': 'application/json' } });
    const outcome = await handleStripeEvent(env, ev);
    return new Response(JSON.stringify({ received: true, outcome }), { status: 200, headers: { 'content-type': 'application/json' } });
  } catch (e) {
    console.error('pay webhook failed', e instanceof Error ? e.message : e);
    return new Response(null, { status: 500 });
  }
};
