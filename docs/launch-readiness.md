# Launch readiness: early access, week of 2026-12-14

**2026-12-13: the production release plan, blockers, migrations and rollback are in `docs/production-release.md`. Where the two differ, that file wins.**

Written 2026-12-12, blockers updated 2026-12-13, on branch `claude/project-thread-jysov3`. Keep it current: when something here changes state, change the line.

## The integrated product (2026-12-13)

What the first people would get once the branches below are joined: invitation-only joining with email code or Discord and an 18+ confirmation; setup in one screen; **Discover** as the signed-in landing page (finite, curated); World; Demos (private by default); Sessions; Network and Messages; profiles with Works; **Services** as listings and inquiries only (no payments, "integrated payments coming soon", nothing marked paid); studios with request-to-book; Report, Help and feedback; draft legal pages. Phone tabs: Discover, World, Demos, Sessions, Network. Home (`/account/world`) keeps "For you" notifications, next steps and the tiles, reached from the bell and the drawer.

Hidden or off: payments (test mode only, off without keys), Charts, Airplay, Venues, Happening, Opus Score, Future, Feed, native voice.

**Not built: automatic bulk Works import.** A member adds work one search at a time (a song, or a whole album / EP / mixtape as one work) or by pasted link. Nothing pulls an artist's full catalogue in one step, on any branch. If it is wanted for launch it is new work: Spotify's artist-albums listing through the existing app token, a review screen, then one tap per release. Untested from the sandbox either way (Spotify is unreachable here).

**Integration order** (no branch holds everything yet): Services (PR 42) merges Discover (PR 41) and adds its two sources to Discover; the maturation branch merges that; the QA tools (PR 39) and this branch's latest commits merge last. One conflict expected, in CLAUDE.md. A local trial of 41 + 42 built and passed its tests on 2026-12-13; a second local trial with maturation passed 182 tests the same day. Nothing of this is pushed.

## Current blockers (updated 2026-12-13)

The one short list. Everything else in this document is detail.

| # | Blocks launch | Waiting on | State today |
|---|---|---|---|
| 1 | Email cannot be sent (no Resend key), so nobody can confirm, reset a password or sign in by code in production | Bogo: Resend account, DNS, key | Locally tested with on-screen codes only. Never sent a real email. |
| 2 | Preview database is behind (needs 0010 to 0012, 0014, 0017, 0030, 0031, 0045), so nothing since PR 36 has run on a preview | Bogo approved 0030, 0031 and 0045 for the preview; applying them needs the Cloudflare connection signed in again | Not applied. No preview testing of invitations, notifications, Demos, Discover data or Services. |
| 3 | Production: empty database, nothing merged, nothing deployed, domain on the old site | Bogo's go-ahead for each step | Not started, by his instruction. |
| 4 | Legal pages are unreviewed drafts with no company name, contact email or state | Bogo: the three facts; a lawyer | Drafts only. |
| 5 | Discord sessions never run against real Discord; Spotify / Apple song search and map tiles only ever seen on older previews | Discord and Spotify keys under Previews Base, then a real test | Built, untested on the current code. |
| 6 | No single branch holds everything: Discover (PR 41) and Services (PR 42) are side by side, QA tools (PR 39) and the maturation work are separate | Engineering: one integration branch before the merge to main | 2026-12-13: merging 41 and 42 locally conflicts only in CLAUDE.md; the combined code builds, 173 tests pass, and sign-up, invitation, confirmation, sign-in, reset and every main page were walked on it locally. Services still has to be added to Discover's sources after the merge. |

State by area, in Bogo's three words:

| Area | Locally tested | Preview-tested | Production-verified |
|---|---|---|---|
| Sign-up, invitation, code, sign-in, reset | Yes (combined code, 2026-12-13) | No (needs migration 0030 and a real email) | No |
| 18+ and terms confirmation | Yes, email path: 12 bypass attempts refused, record stored. Discord path: rule unit-tested, not run against Discord | No | No |
| Continue with Discord | Code only | No (needs Discord keys) | No |
| Onboarding (setup, intention, next steps) | Yes | No | No |
| Notifications | Yes | No | No |
| Email delivery | No real send | No | No |
| Live Sessions on Discord | No (sandbox cannot reach Discord) | No | No |
| World (lists, cards, quiet cities) | Yes | Older builds only; map tiles never on current code | No |
| Demos, including private audio rules | Yes (77 checks, Demos thread) | No (needs migration 0031) | No |
| Works song search and imports | Parsers only | Spotify and Apple search seen by Bogo on 2026-12-07 | No |
| Discover | Yes (Discover thread) | Page only, no data | No |
| Services (listings and inquiries, no payments) | Yes (82 checks, Services thread) | No (needs migration 0045) | No |

Words used below, and they are not interchangeable:
- **Tested on a preview**: run on a Cloudflare preview build with real services.
- **Tested locally**: run in the sandbox against a local database. No real email, Discord, Apple, Spotify or map tiles.
- **Built, untested**: the code exists and type checks; nobody has run it against the real service.
- **Not built**.

Nothing in this document is "production ready". Production has never been deployed from this chain.

## 1. What blocks real people next week (in order)

| # | Blocker | Who | State |
|---|---|---|---|
| 1 | **Email cannot be sent.** No provider is connected, so confirmation codes, password resets and notification emails never arrive in production. Nobody can finish joining. | Bogo: create a Resend account, verify `opuscollect.net` (DNS records), give the key | Not done |
| 2 | **Production database is empty.** Every migration must be applied (see section 4). | Bogo's OK, then Claude or Bogo runs them | Not done |
| 3 | **Nothing is deployed.** 37 stacked pull requests, none merged; `main` is the old site; the domain serves the old site. | Bogo's OK to merge the chain and deploy | Not done |
| 4 | **Legal pages are drafts** written without a lawyer, with no company name, contact address or governing state. | Bogo: the three facts; a lawyer before public launch | Drafts built |
| 5 | **Discord sessions have never run against real Discord.** Start, join, Lobby, lock, end, sweep. | Needs the Discord keys on a preview, then a real test with two people | Built, untested |

Without 1 to 3 there is no early access at all. 4 can launch as a clearly marked draft for an invited group if Bogo accepts that. 5: if the test cannot happen in time, Sessions should launch with "use my own link" as the default, or stay hidden.

## 2. Assessment by area

| Area | State | Notes |
|---|---|---|
| Sign-up, email code, sign-in, reset | Tested locally | Real email untested (blocker 1). Turnstile bot check wired, keys not set. |
| Invitation-only access | Tested locally | `EARLY_ACCESS=1` in production config. Create, use, exhaust, expire, end; members get 3. Group invite links do **not** bypass it. |
| First minutes (setup, intention, next steps) | Tested locally | Photo, name, role, city, then one tap "What do you want to do first?", then Home's Next. No tutorial. |
| Home and notifications | Tested locally | One list, "For you". Connection, session, credit, booking kinds wired; Demo kinds worded and waiting for Demos. Email for the kinds that need an answer: built, untested. |
| World | Tested locally (earlier milestones) | Street map tiles and labels never seen in the sandbox; stylesheet consolidation still owed. |
| Sessions | Built, untested against Discord | See blocker 5. |
| Profiles and Works | Tested locally (milestone 3) | Song search against Spotify and Apple only verified on a preview by Bogo; Spotify keys must be set for Production too. |
| Messages, Network | Tested locally | Initials still appear in Messages and group chat (design debt, not a blocker). |
| Studios and Business | Tested locally | Request-to-book, no payments. Owner screens are the furthest from the design standard. |
| Groups | Built | Migrations 0010 to 0012 and 0014 were never applied to the preview database, so Groups has not been used on a preview. |
| Demos | In progress in its own thread | Hidden until it lands. |
| Reporting and moderation | Tested locally | Report a person, studio, work, session, post (and Demo). Admin queue with Keep / Hide. Nothing is removed automatically. |
| Help and feedback | Tested locally | "Help and feedback" in More; notes and browser errors land on the admin page. |
| Numbers | Tested locally | Counts of first actions per member per day. No third-party analytics, no IP or device stored. |
| Account deletion | Tested locally (earlier) | Removes the account, profile, media. A member who joined with Discord has no password and must set one with Forgot password first (needs email). Post pictures in storage are not removed on deletion: fix before public launch. |
| Phone | Partly reviewed | New screens checked at 390 wide. A full phone pass on the older journeys is still owed. |
| Accessibility | Not audited | One focus ring and 44px targets are in the system; no screen-reader pass has been done. |
| Performance | Not measured | World's stylesheet is about 100 KB. No measurement on a real phone. |

## 3. Security and privacy notes

- Admin pages (`/account/access`, `/account/moderation`) and the resolve / close actions refuse non-admins (tested locally: 302 and 403).
- Admins are named by the Cloudflare variable `ADMIN_EMAILS` (comma separated). An address only becomes an admin after its email is confirmed. Never put it in the repository.
- Invitation codes are 8 random characters, checked at most 20 times per 15 minutes per address.
- Reports: one per member per thing, 20 a day, the reported person is never told who reported.
- Product events store an event name, a member id and a time. Deleting the account deletes them.
- The legal drafts promise: members own their music; Opus takes only the permission needed to store and show it; no selling of content; no training AI on it. **These are commitments. Bogo must confirm them** before real members agree to them.
- A copyright complaint route exists (Report, "Uses my music or images without permission", and the Content Policy). In the US the safe-harbour protection also needs a **designated agent registered with the Copyright Office** (a small fee, done online). Not done. Lawyer question.
- **18 and older** (Bogo 2026-12-13): enforced on the server at both places an account can be made (email sign-up and Continue with Discord). It is the person's own confirmation, a separate tick from the terms; only the literal `true` is accepted; a record is kept (`account_consents`, migration 0030, plus the audit log). Opus does not collect a birth date and Discord does not share one, so this is not age verification. A new person arriving from the sign-in page's Discord button is sent to sign-up to confirm first. Lawyer question: whether self-confirmation is enough for the Services marketplace.

## 4. Launch checklist (exact order)

Nothing here is done without Bogo's go-ahead.

1. **Email**: Resend account, add the DNS records Resend gives for `opuscollect.net`, wait for "verified", create an API key.
2. **Cloudflare, Worker `opuscollect-net`, Settings, Variables and secrets, Production** (and again under **Previews Base** for testing):
   - `RESEND_API_KEY` (secret)
   - `ADMIN_EMAILS` (variable): Bogo's sign-in email
   - `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` (secret)
   - `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN` (secrets), if Sessions launches
   - `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (optional while invitation only)
   - `EARLY_ACCESS` is already "1" in `wrangler.jsonc` for production. Previews are open so testing needs no invitation; set `EARLY_ACCESS=1` under Previews Base to try the invitation flow there.
3. **Preview database** (`opus-db-preview`): apply what is missing: 0010, 0011, 0012, 0014, 0017, 0030, 0031 (Demos; first check no old `demos` tables exist there), 0045 (Services). Test there first.
4. **Real tests on the preview**: join with a real email and the emailed code; an invitation link on a phone; song search; a Discord session with two people; the street map.
5. **Merge** the stacked chain into `main` (one pull request from the tip is simplest; the old site's files are replaced).
6. **Production database** (`opus-db`), in number order: 0001 to 0005, 0007 to 0012, 0014 to 0022, 0030, 0031, 0045. 0013 (old paid hiring) was deleted by the Services work and must not come back; 0006 and 0023 are not in this chain.
7. **Deploy** the Worker to production. Check the Durable Object and the five-minute timer came up.
8. **Discord app**: add `https://opuscollect.net/api/discord/linked` and `/api/discord/callback` to its redirects.
9. **Domain**: point `opuscollect.net` at the Worker (Bogo 2026-12-12: early access happens on opuscollect.net). The old waitlist page goes away; its sign-ups stay in storage.
10. **Bogo joins first** at `/sign-up?team=1` with the `ADMIN_EMAILS` address, confirms, sets up his profile, then makes invitations at `/account/access`.
11. Send the first invitations. Watch `/account/access` (numbers, notes) and `/account/moderation`.

Rollback: the domain can be pointed back at the old site; the database is new, so nothing existing is at risk.

## 5. Cost

| Item | Cost now | When it changes |
|---|---|---|
| Cloudflare Workers, D1, R2, KV | Free plan | Durable Objects and the timer run on the free plan today; heavy use moves to the $5 a month plan. |
| Resend | Free tier (has been 3,000 emails a month, 100 a day: check their pricing page when signing up) | A busy launch day could pass 100 a day; the first paid tier has been about $20 a month. |
| Turnstile, Spotify, Discord, Apple search, map tiles | Free | |
| Lawyer review, copyright agent registration | Not free | Before public launch. |

## 6. Later, on purpose

Discover, available for hire, payments, Demos audio security review (owned by the Demos thread), always-on Discord connection, native voice, Charts, Airplay, Venues, Happening, Opus Score, Future, the app-store apps, Messages as a two-column inbox, World stylesheet consolidation, the accessibility audit.
