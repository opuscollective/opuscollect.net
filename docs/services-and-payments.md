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

## 11. Bogo's decisions, 2026-12-13, and what follows from them

**Decided.** Founding Creatives may list services, receive inquiries and agree projects with **payments off**. Every screen says payments through Opus are coming soon, that payment is arranged directly between the two people outside Opus, and that Opus does not handle, protect or guarantee it. A project is never shown as paid unless a supported payment mechanism verified it (`pay_state` stays `none`). 10% is the **working proposal**, not public pricing; a $3 minimum fee (`PLATFORM_MIN_FEE_CENTS`, default 300) and a **$30 minimum project** (`SERVICE_LIMITS.minCents`) are in the code as proposals. US-only for commercial transactions is to be explored (membership is not restricted). The 20% claim is gone from the Business page and nothing priced replaced it. Everything stays in test mode; no live payments, binding pricing, merge to main or production migration without his approval.

**Done.** Migration 0045 is on the **preview** database only (`opus-db-preview`, id `222a516b…`, applied 2026-12-13 after checking that `wrangler.jsonc` binds previews to it and production to a different database, `opus-db`, id `19bb8afa…`, which was not touched). The preview database still lacks migrations 0030 (notifications for every feature) and 0031 (Demos): until they are applied there, Services works on the preview but its activity raises no notification and files cannot be shared through a Demo. Services has a row in the phone drawer and in More, shown only where the server reports Services on.

### Unit economics with the proposed configuration
Configuration: destination charges, Opus pays Stripe's fees, 10% from the professional with a $3 minimum, $30 minimum project. Stripe's published US prices: 2.9% + 30¢ a card charge, 0.25% + 25¢ a payout, $2 for each connected account in a month it is paid out.

| Project | Opus fee | Card + payout | Left for Opus | If fully refunded |
|---|---|---|---|---|
| $30 | $3.00 | $1.50 | $1.50 | −$1.17 |
| $50 | $5.00 | $2.13 | $2.87 | −$1.75 |
| $100 | $10.00 | $3.70 | $6.30 | −$3.20 |
| $200 | $20.00 | $6.85 | $13.15 | −$6.10 |
| $500 | $50.00 | $16.30 | $33.70 | −$14.80 |

Other costs on top, per event and not per project:
- **$2 a month** per professional who is paid out that month. A professional whose only job that month is $30 costs Opus 50¢; break-even is one $45 job or two $30 jobs.
- **Refunds**: Stripe keeps its processing fee on a refunded charge, so each full refund costs Opus the card fee (last column), and the Opus fee is returned.
- **Chargebacks**: Stripe charges a dispute fee per chargeback (listed at $15 in the US; confirm the current figure in the dashboard), and the disputed amount is taken from Opus first. One lost $200 chargeback that cannot be recovered from the professional wipes out the margin of about sixteen $200 projects.
- **International cards and currency conversion** cost more (about 1.5% and 1% extra), which is one reason to start US-only.
- **Tax forms**: $2.99 per 1099 e-filed with the IRS, $1.49 per state, for professionals over the reporting threshold.
- Not Stripe: email, Cloudflare (free tier today), and the time a person at Opus spends on reviews.

### Payment configurations Stripe supports, and who carries what
| | A. Destination charges, Opus pays fees (built) | B. Direct charges, Stripe sets pricing | C. Separate charges and transfers |
|---|---|---|---|
| Merchant on the client's statement | Opus | The professional | Opus |
| Who pays Stripe's fees | Opus (from the 10%) | The professional | Opus |
| Refunds and chargebacks debit | Opus first, recovered from the professional by reversing the transfer | The professional's balance | Opus |
| If the professional's balance cannot cover a loss | Opus | Stripe, when Stripe carries negative-balance liability; Opus if Opus chose to carry it | Opus |
| Per-account, payout and tax-form fees to Opus | Yes | No | Yes |
| Control over release on approval | Yes (manual payouts) | Weak (the professional controls their own payouts) | Yes, but Opus holds the money |
| Opus's net on a $100 project at 10% | about $6.30 | about $10 | about $6.30 |

- **A** gives Opus the "pay now, released on approval" promise and the exposure: worst case per project is the full price plus the dispute fee when a professional has been paid out and cannot repay.
- **B** removes almost all of that exposure and all of Stripe's per-account costs, and Opus keeps the whole fee. It costs the product its hold: Opus cannot stop a professional being paid before the client approves. The professional also sees Stripe's processing fee on top of Opus's 10%.
- **C** is excluded: it is Opus holding client funds, which Bogo ruled out.
- **Correction (2026-12-13, checked against Stripe's risk page):** there is no middle path inside **A**. Stripe can take responsibility for a connected account's negative balance, but with destination charges a refund or chargeback debits **Opus's** balance, not the professional's, and Stripe says so directly: "If you use indirect charges, assign negative balance responsibility to your platform, not to Stripe." Stripe carrying the loss only means something with direct charges (**B**), and there Stripe also says the platform "can't pause payments or payouts", which is the hold Opus would give up.
- Whichever is chosen, exposure is limited in code by the $2,000 project ceiling, and can be limited further by not paying out until the review period ends and by keeping the first projects of a new professional small.

### Is it sustainable for small or infrequent professionals? (2026-12-13)
Prices checked 2026-12-13 on Stripe's Connect pricing page: with "you handle pricing" (configuration A) Opus pays $2 for each account in a month a payout is sent to it and 0.25% + 25¢ a payout; with "Stripe handles pricing" (configuration B) there is no platform fee, no account fee and no payout fee. Cards start at 2.9% + 30¢ either way.

What Opus keeps from one professional in one month, 10% with the $3 minimum:

| That month | A. Destination (built) | B. Direct, same 10% all-in to the professional | B. Direct, 10% plus Stripe's fee on the professional |
|---|---|---|---|
| One $30 project | $1.50 − $2.00 = **−$0.50** | $3.00 − $1.17 = **$1.83** | **$3.00** (professional keeps $25.83) |
| One $50 project | $2.87 − $2.00 = **$0.87** | $5.00 − $1.75 = **$3.25** | **$5.00** (keeps $43.25) |
| One $100 project | $6.30 − $2.00 = **$4.30** | $10.00 − $3.20 = **$6.80** | **$10.00** (keeps $86.80) |
| Three $100 projects | $18.90 − $2.00 = **$16.90** | **$20.40** | **$30.00** |
| One $500 project | $33.70 − $2.00 = **$31.70** | $50.00 − $14.80 = **$35.20** | **$50.00** (keeps $435.20) |

Reading it:
- **For the professional**, A is simple and fair at any size: they keep 90% (or the price minus $3), nothing else is taken, and a month with no work costs them nothing. That part is sustainable for small and infrequent work.
- **For Opus**, A loses money on a professional whose whole month is one project under about **$45** (the $2 account fee is larger than the margin), and earns under $1 at $50. Three $30 jobs spread over three months cost Opus $1.50; the same three in one month earn $2.50. The $30 minimum does not fix this; a **$50 minimum** or paying out small balances **once a month** (one $2 fee, one payout fee) does.
- **B is cheaper for Opus at every size** because Stripe bills the professional directly and charges Opus nothing. Opus can either keep the professional's total at 10% and take what is left after Stripe (second column), or charge 10% on top of Stripe's fee (third column), which costs a professional 13.9% on a $30 job and 13.2% on $100.
- **Fees are not the main risk in A; losses are.** One lost $200 chargeback that cannot be recovered is about sixteen $200 projects of margin, and a refund costs Opus the card fee every time.

### Destination against direct charges, side by side (2026-12-13)
| | A. Destination charges (built) | B. Direct charges |
|---|---|---|
| Processing cost (2.9% + 30¢) | Opus pays it out of the 10% | The professional pays it, billed by Stripe |
| Connected-account cost to Opus | $2 a month per account paid out, 0.25% + 25¢ a payout, $2.99 a 1099 | None |
| Opus keeps of a $100 project | about $6.30, before the $2 | $6.80 to $10, depending on who absorbs Stripe's fee |
| Payout control | Opus decides when money leaves (manual payouts): "released on approval" works | The professional's own Stripe account pays out on its own schedule; with Stripe carrying losses Opus cannot pause payouts |
| Refund | Debits Opus; Opus takes it back from the professional's balance; Opus loses the card fee | Debits the professional; Opus returns its fee |
| Chargeback amount and fee | Debit **Opus's** balance. Opus recovers by reversing the transfer, which only works while the professional still has the money | Debit the **professional's** balance; if it cannot cover, Stripe carries it (when Stripe is responsible for negative balances) |
| Worst case for Opus per project | The full price plus the dispute fee | Its own fee |
| Who answers a dispute | Opus | The professional |
| Name on the client's card statement | Opus | The professional |
| Stripe's risk monitoring of professionals | Opus's job | Stripe's (Managed Risk) |
| Fits "pay now, released when you approve" | Yes | No. The honest wording would be "paid directly to the professional; Opus records the agreement and the delivery" |

**Recommendation to decide, not a decision:** A is the better product and B is the safer business. If A: raise the minimum to $50 or batch small payouts monthly, keep the $2,000 ceiling, do not pay out before the review period ends, and build the transfer reversal for chargebacks (below) before anything live. If the hold is not worth carrying the losses at this size, B costs less at every project size and leaves Opus exposed only for its own fee.

### Verification run, 2026-12-13 (local, test services only; nothing touched Stripe)
Scripts are in `scripts/qa-services/` (`run-verify.sh` builds a fresh local database and runs everything). Four test accounts: a client, two professionals, one member with an unconfirmed email. Payments used the labelled mock service, and messages in Stripe's own format were signed locally with a test secret and sent to the real webhook route.

| Area | Checks | Result |
|---|---|---|
| Whole lifecycle: listing, inquiry, proposal, acceptance, payment, delivery, changes, approval, cancel, review, opportunities, privacy | 82 | 82 pass |
| Payments off (the early-access configuration) | 15 | 15 pass |
| Payment authorization: signed out, a stranger, an unconfirmed member, the professional, another site, a made-up or borrowed payment reference, admin-only actions | 21 | 21 pass |
| Simultaneous actions: 8 accepts, 8 payments, 6 deliveries, approve against review, 6 cancels, 6 approvals, cancel against deliver, two proposals accepted at once | 10 | 10 pass: one winner each time, one payment, one refund, one payout |
| Webhook: unsigned, wrong secret, replayed an hour later, altered after signing, live-mode, wrong amount, unpaid session | 8 | 8 pass: none marks a project paid |
| Webhook idempotency: one message delivered 6 times at once, again later, and under a new message id | 3 | 3 pass: paid once |
| Chargeback: freezes the project, blocks delivery, approval, payout and cancel; recorded once; recorded after a payout too | 5 | 5 pass |
| Refund made at the payment service: partial ignored, full recorded once, never pays out afterwards | 3 | 3 pass |
| Payout failure: approval stands, project not shown as paid out, goes out once when the service answers again | 3 | 3 pass |
| Refund failure: the cancel does not go through, nothing marked refunded, repeated attempts stay consistent, completes later | 3 | 3 pass |
| Services inside Discover: shown to other confirmed members, not to its owner or an unconfirmed member | 4 | 4 pass |

What this does **not** prove, and must be done before live payments:
1. **Nothing has run against Stripe itself.** The Stripe adapter (checkout, refund with transfer reversal, payout, account onboarding) has only been read, not exercised. It needs Bogo's test keys and a run on the preview with Stripe's test cards, including the cards that simulate a dispute and a failed payout.
2. **Chargeback recovery is not built.** A chargeback freezes the project and tells the professional, but Opus does not yet reverse the transfer to take the money back from the professional's balance. In configuration A that is how the loss is recovered, so it is required before live (Stripe also offers a ready-made workflow for it).
3. **A payout is requested before it is recorded.** Two approvals at the same instant are stopped by the database, and a repeated payout request to Stripe is stopped by its idempotency key (`po_<project>`), which the mock cannot prove. Verify on Stripe test mode.
4. **A wrong-amount or late payment is returned by refunding it**, which only works with Stripe configured; locally the route answers 500 so the message is sent again, and the project stays unpaid.
5. **No timer** releases a waiting payout or closes a review period; today a waiting payout is retried when the professional opens the project.
6. These checks were written and run by the same session that wrote the code. The independent pass belongs to the QA agents (PR 39) once their key works.

### Release, review period and silence (proposal, not policy)
- Delivery starts a **review period** (proposal: 5 days). The client approves, asks for changes within the agreed revisions, or asks Opus to review.
- Reminders to the client on day 2 and day 4. **Silence for the whole period counts as approval** and the payout is released, so a professional is never left unpaid by an unresponsive client. This needs a timer (not built; a production configuration change).
- A professional who goes silent after payment: the client can cancel for a full refund after the agreed delivery date plus a grace period (proposal: 7 days).
- Either person can ask Opus to review at any time once money has moved; money is frozen while a person at Opus reads the record.

### Cancellation and refunds for custom creative work (to decide; nothing here is final)
Custom work has value before the first formal delivery, so "full refund until delivery" is not automatically fair to the professional, and "no refund once started" is not fair to the client. Circumstances to settle:
1. Cancelled before the professional has started: full refund.
2. Cancelled by the client after work has started, before delivery: options are (a) full refund always, (b) a **kill fee** the two agree in the proposal (for example 25%), kept by the professional, (c) the professional proposes a partial amount and the client accepts or it goes to review.
3. Cancelled by the professional: full refund.
4. After delivery: no automatic refund; revisions first, then review by Opus, which can complete, refund in full or split.
5. Who bears Stripe's kept processing fee on a refund (Opus today in configuration A).
My suggestion to discuss: (b), an optional kill fee written into the proposal the client accepts, because it is agreed in advance and needs no judgment by Opus. It needs partial refunds, which are not built.

### Stripe test credentials, precisely
Section 6 has the steps. The rules: only keys that begin `sk_test_` and `whsec_`; entered by Bogo himself in Cloudflare, Worker `opuscollect-net`, Settings, Variables and secrets, with **Previews Base** switched on, type **Secret** for both keys and a plain variable `PAY_MODE` = `stripe`; never under Production, never in chat, the repository or a screenshot. The code refuses a live key even if one is entered.

## Sources

- Stripe, charge types: https://docs.stripe.com/connect/charges
- Stripe, build a marketplace: https://docs.stripe.com/connect/marketplace
- Stripe, onboarding: https://docs.stripe.com/connect/marketplace/tasks/onboard
- Stripe, accept a payment: https://docs.stripe.com/connect/marketplace/tasks/accept-payment
- Stripe, refunds and disputes: https://docs.stripe.com/connect/marketplace/tasks/refunds-disputes
- Stripe, manual payouts and the escrow note: https://docs.stripe.com/connect/manual-payouts
- Stripe, webhooks: https://docs.stripe.com/webhooks
- Stripe, Connect pricing: https://stripe.com/connect/pricing
- Stripe, risk and liability with Connect: https://docs.stripe.com/connect/risk-management
- Stripe, disputes on Connect platforms: https://docs.stripe.com/connect/disputes
- SoundBetter, payment terms: https://soundbetter.com/faq/20-how-do-the-two-payment-terms-work
- Fiverr and Upwork fees (third party, a competitor's summary): https://www.jobbers.io/the-freelance-platform-fee-encyclopedia-every-fee-on-every-platform-documented/
