# Services, paid opportunities and payments

Written 2026-12-12 for Bogo's brief of the same day (sections 5 to 10 and 13). What is built, how money would move, what it costs, and what needs his decision. Nothing here takes real money. Stripe facts are from Stripe's own pages read on 2026-12-12 (linked at the end); competitor numbers are marked where they come from a third party.

## 1. What is built

| Piece | Where | State |
|---|---|---|
| Services on a profile (create, edit, pause, remove) | `/services/mine`, `/services/new`, profile section "Services" | Built, tested locally |
| Browse professionals and paid opportunities | `/services` (tabs, kind-of-work filter) | Built, tested locally |
| Paid opportunities (post, proposals, close) | `/opportunities/new`, `/opportunities/<id>` | Built, tested locally |
| Project: inquiry, proposal, acceptance, delivery, revisions, completion, cancel, review | `/projects/<id>` | Built, tested locally |
| Workroom | Messages (existing) and a linked Demo (existing files, versions, downloads) | Built; the Demo link was not run end to end |
| Notifications | the one `notify()` list, kinds `service_*`, `opportunity_proposal` | Built |
| Discover interface | `src/server/services-discover.ts` (`serviceSource`, `opportunitySource`) | Built for the Discover thread to plug in |
| Payments adapter, mock | `src/server/pay.ts`, `PAY_MODE=mock` | Built, tested locally end to end |
| Payments adapter, Stripe test mode | same file, `PAY_MODE=stripe` | Written from the documentation, **never run** (no keys exist) |
| Webhook with signature check and once-only handling | `/api/pay/webhook` | Signature check unit-tested; never received a real Stripe message |

Switches: `SERVICES_ENABLED` (code, on) plus `SERVICES_LIVE=1` on production (not set). `PAY_MODE` unset means no payments anywhere. `LIVE_PAYMENTS_APPROVED = false` in `pay.ts` refuses a live Stripe key whatever is configured.

The first hiring build (`hire.ts`, `/account/hire`, `work_requests`, migration 0013, never applied anywhere) is removed. It had no scope, no lifecycle, no record and reused the studio booking table. Its ideas kept: confirmed email and published profile to take part, blocks respected, snapshot of terms, accepting connects the two people.

## 2. The model in one paragraph

One identity. A member lists up to 8 services on their own profile (a studio owner can list on the studio's profile too; studio bookings stay as they are). Anyone can also post what they need and what they will pay. Either way the two people end up in one **project**: the professional writes a proposal (what is delivered, price, days, revisions), the client accepts it, the work is delivered, the client approves or asks for changes within the agreed revisions. Every step is recorded. Files go through a Demo, conversation through Messages. Everything is labelled Paid and none of it is created by asking for a Session or contributing to a Demo.

## 3. How SoundBetter, Fiverr and Upwork work (business, not interface)

- **SoundBetter** (their FAQ): the provider sends a proposal; the client funds the whole job to SoundBetter, which activates it; the client releases the money by marking the job complete. Premium providers may use 50/50 (half on start, half on completion). Support and verified reviews only for jobs paid through the site. Their commission is not stated on the FAQ pages read; outside sources commonly say about 5% from the provider plus paid Premium membership. Treat that number as unverified.
- **Fiverr** (third-party summary, check before quoting): fixed packages bought up front; 20% from the seller, 5.5% from the buyer plus a small-order fee under $200; earnings clear 14 days after completion; an order auto-completes 3 days after delivery if the buyer says nothing.
- **Upwork** (third-party summary): proposals on posted jobs; a freelancer fee that varies by contract up to 15%, a client fee up to about 8%; fixed-price milestones funded up front, 14 days to review before automatic release, then a 5-day hold.

What Opus takes from them: proposal before money, money committed before work starts, release on approval, a review window so silence does not block the provider. What Opus does differently: no separate seller account, credibility from Works and credits instead of marketplace reviews, files and conversation in the tools members already use, and one fee instead of two.

## 4. How money would move (Stripe Connect)

Recommended: **destination charges with Stripe-hosted onboarding and manual payouts.**

1. The professional sets up payouts once. Stripe hosts the form and checks identity; Opus stores only the account id and "ready or not".
2. The client accepts a proposal and pays on Stripe Checkout. The charge is made on Opus's platform account and Stripe moves the money straight to the professional's own Stripe balance, less the Opus fee (`application_fee_amount`, `transfer_data.destination`).
3. The professional's payouts are on a manual schedule. When the client approves the delivery, Opus triggers the payout to their bank.
4. Cancelled before delivery: full refund, the transfer reversed, the fee returned (`reverse_transfer`, `refund_application_fee`).

Why this one: Stripe names destination charges as the fit for a marketplace where one customer pays one provider. The money never sits in an Opus balance, so Opus does not hold funds. Stripe says plainly that it does not provide escrow and that manual payouts are the way to delay a payout; a US balance may wait up to 2 years, most other countries 90 days. So the interface says "paid" and "released", never "escrow".

What Opus is responsible for under this model (Stripe's words: "Your platform is ultimately liable for chargebacks and related costs"):
- **Stripe's fees** come out of Opus's balance, not the provider's.
- **Refunds and chargebacks** are debited from Opus first. Opus recovers them by reversing the transfer; if the provider's balance is short, Opus carries the loss until it is recovered.
- **Dispute rates** are counted against Opus as merchant of record.
- **Webhooks**: Stripe retries for up to 3 days live (a few hours in test), does not guarantee order, and can send an event twice. The handler verifies the signature on the raw body, records each event id and handles it once, and never assumes order.
- **Reconciliation**: `projects.pay_ref` (Checkout Session), `pay_intent`, `fee_cents`, `project_events` and `pay_events` are the ledger to match against Stripe's balance reports. A monthly export is not built.
- **Tax forms**: with Opus paying Stripe's fees, 1099 e-filing is charged per form ($2.99 IRS, $1.49 state). Whether Opus or Stripe is the filer, and sales tax on services, need an accountant.

The alternative worth knowing: **direct charges with Stripe setting the pricing.** The professional is the merchant, pays Stripe's fees themselves, and refunds and chargebacks hit their balance, not Opus's. No per-account, payout or tax-form fees for Opus. Cost: professionals need a fuller Stripe account, the client's statement shows the professional, and Opus has much less control over when money is released. Lower risk and cost for Opus, weaker "pay now, released on approval" promise.

Not built on purpose: holding client money in Opus's own balance (separate charges and transfers), which is the model Stripe suggests for "hold until delivered" but is Opus holding funds.

## 5. Is 10% enough?

Stripe's published US prices with Opus paying: 2.9% + 30¢ per card charge, 0.25% + 25¢ per payout, and $2 for each account in any month it is paid out. International cards and currency conversion cost more. A chargeback also carries Stripe's dispute fee.

| Project | 10% fee | Card + payout cost | Left for Opus |
|---|---|---|---|
| $10 | $1.00 | $0.87 | $0.13 |
| $25 | $2.50 | $1.34 | $1.16 |
| $50 | $5.00 | $2.13 | $2.87 |
| $100 | $10.00 | $3.70 | $6.30 |
| $200 | $20.00 | $6.85 | $13.15 |
| $500 | $50.00 | $16.30 | $33.70 |

Then subtract $2 once per professional per month. A professional whose only job that month is under about $41 costs Opus money. Same function as the tests: `processorCost`, `netToOpus` in `src/lib/services.ts`.

Reading: 10% from the professional only is well under Fiverr (about 25% across both sides) and Upwork, near the top of what SoundBetter is said to take. It works from about $50 up. To make small jobs safe, pick one: a minimum fee (for example $3), a higher minimum project (the code's floor is $10 today, `SERVICE_LIMITS.minCents`), or pass processing to the client as a visible line. My recommendation: 10% with a $3 minimum fee and a $25 minimum project, revisit after 50 real projects. The rate is configuration (`PLATFORM_FEE_BPS`), shown only to the professional inside a project and labelled "test rate, not final".

## 6. What Bogo needs to do for test-mode payments

Nothing here costs money. Never paste a key in chat.
1. Create a Stripe account for the business at stripe.com (the legal entity and bank details can wait until live; test mode works at once).
2. In the Stripe dashboard switch to **test mode** (or a sandbox), open Connect and complete the platform profile choosing a marketplace.
3. Developers, API keys: copy the **secret key that starts with `sk_test_`**.
4. Developers, Webhooks: add an endpoint `https://<preview address>/api/pay/webhook` for your account with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `account.updated`. Copy its signing secret (`whsec_...`).
5. In Cloudflare, Worker `opuscollect-net`, Settings, Variables and secrets, **Previews Base**: add secrets `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, and a variable `PAY_MODE` = `stripe`. They reach previews created after saving.
6. Say so in the thread. The first job is to run every Stripe call on the preview with Stripe's test cards and fix whatever differs from the documentation, including moving to Stripe's newer Accounts v2 API if the dashboard requires it for a new platform.

## 7. What can ship when

- **Safe for early access (week of December 14), with his OK**: service listings on profiles and paid opportunities, inquiries and proposals, the project record, with payments off. Each project then says plainly that Opus did not process payment and the two people arrange it themselves. This is the liability Bogo paused hiring for on 2026-11-23 (no refund path), now with written scope, a record and reporting. His call whether that is enough. Needs migration 0045 on the preview, then production, and `SERVICES_LIVE=1`.
- **Not for that week**: payments. Before the first real transaction: test-mode run-through on the preview, written service terms, refund and review policy, a decision on who carries chargebacks, country list, payout timing, an accountant on tax forms, and a lawyer's read.

## 8. Decisions for Bogo

1. Commission: 10% from the professional, and how small jobs are handled (minimum fee, minimum project, or client pays processing).
2. Charge model: destination charges (Opus carries fees and chargebacks, controls release) or direct charges (the professional carries them, less control).
3. Release timing: on the client's approval only, or also automatically some days after delivery if the client is silent (the others use 3 to 14 days). Automatic release needs a timer; not built.
4. Cancellation and refunds: built as full refund when either side cancels before delivery, nothing automatic after delivery (a person at Opus reviews). Partial refunds are not built.
5. Reviews of disputes: who at Opus settles them, and how fast.
6. Countries: start with US professionals and US dollars only (the code is USD only), or more.
7. Service terms: none are written. The acceptance box links the draft Terms. A lawyer should write the marketplace terms before real money.
8. Whether services show to visitors on public profiles (today members only) and in World as a "For hire" filter (still off).
9. Listings and inquiries without payment for early access: yes or no.

## 9. Not built

Automatic release after silence, partial refunds, milestones, tips, hourly work, reviews and ratings, a monthly earnings export, an earnings page beyond the project list, services in World's filters, studio booking payments, invoices or receipts beyond Stripe's own, tax handling, currency other than USD.

## 10. Independent reviews (2026-12-12)
The QA agents' API key is not set in this environment, so the reviews were run by separate reviewer agents on the Opus model that had not seen the build: one engineering and security review of the authorization and payment code, one newcomer check on a phone-sized screen with goals and no steps.

Fixed from the security review: a client could ask for changes on paid, delivered work and then cancel for a full refund (now a review by Opus once paid work has been delivered); a payment arriving for a project that was cancelled meanwhile is sent straight back, and the open payment page is closed; the client accepts exactly the proposal their screen showed (a proposal edited since is refused); a paid cancel claims the project before refunding, so a refund and a payout can never both happen; accepting one proposal closes the others on that post; a failed payout is asked again whenever the project is opened; filled posts are hidden from everyone but their owner and proposers; smaller items (limits on re-proposing, blocked viewers, Stripe retry keys, the webhook staying open after payments are switched off).

Fixed from the newcomer check: every payment line says "Test payment" or "Test payout"; the provider sees the test fee before sending a proposal; the client is told nothing is added on top; the agreement is shown above the Accept button; Approve comes before the box for asking for changes; clearer file hand-over wording; placeholders no longer look like filled-in values.

Left open, for Bogo or other threads: Services has no place in the navigation yet; `/business` still says "Opus takes 20%" on studio bookings, which sits beside a 10% proposal here; the service terms page says nothing about paid work yet; Stripe may let a provider on an Express account pay themselves out from their own dashboard, which would weaken "released on approval" (to check on the first run with test keys); payout retry has no timer (`sweepReleases` is ready for one, a production config change); a connection made by accepting a project stays after a cancel.

## Sources

- Stripe, charge types: https://docs.stripe.com/connect/charges
- Stripe, build a marketplace: https://docs.stripe.com/connect/marketplace
- Stripe, onboarding: https://docs.stripe.com/connect/marketplace/tasks/onboard
- Stripe, accept a payment: https://docs.stripe.com/connect/marketplace/tasks/accept-payment
- Stripe, refunds and disputes: https://docs.stripe.com/connect/marketplace/tasks/refunds-disputes
- Stripe, manual payouts and the escrow note: https://docs.stripe.com/connect/manual-payouts
- Stripe, webhooks: https://docs.stripe.com/webhooks
- Stripe, Connect pricing: https://stripe.com/connect/pricing
- SoundBetter, payment terms: https://soundbetter.com/faq/20-how-do-the-two-payment-terms-work
- Fiverr and Upwork fees (third party, a competitor's summary): https://www.jobbers.io/the-freelance-platform-fee-encyclopedia-every-fee-on-every-platform-documented/
