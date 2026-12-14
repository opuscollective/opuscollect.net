# Production release: private early access on opuscollect.net

Prepared 2026-12-13 on branch `claude/project-thread-4jkmpp`. Bogo approved **preparing** the release. Nothing here
has been deployed, merged into `main`, or applied to the production database. Each step below that changes
production waits for his go-ahead.

## 1. What ships

One branch holds everything: the maturation branch (`owbves`, PR 43), which already contains phone navigation
(PR 40), Discover (PR 41), Services (PR 42), early access and 18+ (PR 37), Demos (PR 38) and the whole chain back
to PR 2, plus this release's work:

- **Private early access** (`PRIVATE_EARLY_ACCESS` in `src/lib/features.ts`, the one switch). `/` is the entrance
  (Bogo's composition, `src/components/entrance/Entrance.astro`); the public homepage is kept for launch.
  Every other page, API, media file and socket needs a live member session, checked in the Worker before anything
  is served, static pages included (`src/server/private-gate.ts`, `assets.run_worker_first`). It holds on every
  hostname the Worker answers: opuscollect.net, the workers.dev address and previews.
- **Search engines**: only the entrance on opuscollect.net is indexable (title, description, link-preview image
  `/images/og/entrance.png`, Organization data). Everything else answers `X-Robots-Tag: noindex`. `robots.txt` and
  a one-page `sitemap.xml`. Nothing needs removing from Google: the new pages were never public, and the old site's
  homepage stays at the same address.
- **Ending a member's access**: `/account/access` → Members → End access / Restore (`src/server/revoke.ts`, KV,
  no migration). Signs them out everywhere, keeps them out on every route, closes their chat socket on its next
  message. Their profile stays until hidden through moderation.
- **Production settings** (`wrangler.jsonc`): `EARLY_ACCESS=1` (invitation only), `SERVICES_LIVE=1` (Services as
  listings and inquiries), `SHOW_SAMPLE_DATA=0`. Payments: `pay.ts` refuses every payment, test or live, on
  production until `LIVE_PAYMENTS_APPROVED`. Previews are invitation-only too now.
- **Left out on purpose**: the QA agent tools (PR 39) are development tools and stay off the release; the old
  side branches (PR 29 old Demos, PR 31 voice rooms, `k8v88k` portfolios) are superseded.

## 2. Verification (all on a local copy; the sandbox cannot reach workers.dev or opuscollect.net)

| Check | Result |
|---|---|
| Build (`astro check` + build) | 0 errors |
| Unit tests | 195 of 195 pass |
| Every migration on an empty database, in order | All apply cleanly (rehearsal of production) |
| Four roles (no account, uninvited, invited member, admin) | 93 of 93 checks pass: 24 pages, 18 APIs, media, forged cookie, hint cookie, other hostname, path tricks; entrance has no product words; registration refused without invitation, with a used invitation, without the 18+ tick; admin tools refused to members; ended access holds after signing in again; restore works |
| Fixes from the QA pilot | Discord return address open; unconfirmed admin-address account opens nothing (302 / 401 until confirmed); 5 parallel sign-ups on one single-use invitation make 1 account |
| Members' pages after the gate | World, Discover, Edit profile, Demos render styled with no errors (390 wide) |
| Production never shows sign-in codes | Confirmed (`SITE_ENV=production` returns no code) |
| QA API key | Works (free token-count call, 200); never printed |

**QA pilot** (approved at $4.50, run from this thread because the pilot thread is paused on a usage limit):
4 runs, about **$2.08** by token count (the Console shows the real figure). Reports in
`/mnt/project-files/qa-agents/reports/` (not committed: the repository is public).
- Security review (Opus): found 7 issues in the new gate and joining. Fixed: Discord sign-in was blocked by the
  gate; an unregistered admin address could make an account without an invitation; the member invitation limit
  could be bypassed; one invitation could make several accounts at once; an ended member's open chat socket kept
  working; previews showed sign-in codes to anyone (now only where `DEV_CODES=1`). Kept as is: a storage error
  when checking an ended member lets the request through (logged) rather than locking everyone out.
- Demos review (Opus): no way found to hear or download a file the access rule refuses. Fixed: two uploads at
  once could both be "v3". Open: re-uploading after deleting the newest version can reuse its number; moderators
  cannot listen to a reported Shared Demo; small storage and retry issues (low).
- Newcomer test (Sonnet): the invitation, sign-up and code steps were clear. Blank or unstyled pages it saw were
  caused by a rebuild during its run; re-checked afterwards, not reproduced. Real point: setup says "Then you're in
  World" but a profile goes live only with a photo (by design); worth clearer words.
- Phone check (Sonnet): visitor screens ready; footer links on the entrance raised to 44px.

## 3. Production database migrations (`opus-db`, empty today, checked 2026-12-13)

In number order, all of `migrations/`:
0001, 0002, 0003, 0004, 0005, 0007, 0008, 0009, 0010, 0011, 0012, 0014, 0015, 0016, 0017, 0018, 0019, 0020,
0021, 0022, 0030, 0031, 0045. (0006, 0013 and 0023 are not in this chain and must not be applied.)

One command, which records each in `d1_migrations`: `npx wrangler d1 migrations apply opus-db --remote`.
New migration in this release: none.

Preview database (`opus-db-preview`) is missing 0010, 0011, 0012, 0014, 0017, 0030, 0031: apply them there first.

## 4. Blockers before real people

| # | Blocker | Who |
|---|---|---|
| 1 | **Email**: no Resend key, so no confirmation code reaches anyone. Joining by email is impossible on production. Continue with Discord works without email only once the Discord keys are set. | Bogo: Resend account, DNS for opuscollect.net, key |
| 2 | **Cloudflare variables (Production)**: `RESEND_API_KEY`, `ADMIN_EMAILS` (his sign-in address; he must register it first, before anyone could guess it), `SPOTIFY_*`, `DISCORD_*` if Sessions and Discord sign-in launch. Never `PAY_MODE`. | Bogo |
| 3 | **Go-ahead** for: production migrations, merging into `main`, deploying, pointing the domain. | Bogo |
| 4 | **Legal**: Privacy and Terms are drafts with no company name, contact email or state. They are the only links on the entrance. | Bogo: the three facts; a lawyer before public launch |
| 5 | **Never tested on a preview or real phone**: the gate, the entrance globe, Discord, song search, map tiles. | One preview test after the preview migrations |

## 5. Release steps (after his go-ahead, in this order)

1. Preview: apply the missing migrations, open the PR's preview, Bogo joins with an invitation on his phone.
2. Production variables (section 4, row 2).
3. Production migrations (section 3). Note the Time Travel bookmark first: `npx wrangler d1 time-travel info opus-db`.
4. Merge this PR into `main` and deploy the Worker (Cloudflare's build from `main`, or `npx wrangler deploy`).
   The Worker is then live at its workers.dev address only, behind the gate.
5. Bogo registers at `/sign-up?team=1` with his `ADMIN_EMAILS` address, confirms, sets up his profile with the handle `bogo` (the About page's founder block links to `/bogo`).
6. Discord app: add `https://opuscollect.net/api/discord/linked` and `/api/discord/callback` to its redirects.
7. Point opuscollect.net at the Worker (Worker → Settings → Domains & Routes → Custom domain). Check `/`,
   `/world` (should go to sign-in), `/robots.txt`, then make the first invitations at `/account/access`.

## 6. Backup and rollback

- **Database**: D1 Time Travel is always on: any minute of the last 7 days on the Free plan (30 on Paid), no
  setup. Before every production migration note the bookmark; restore with
  `npx wrangler d1 time-travel restore opus-db --bookmark=<id>`. Restoring overwrites in place and prints a bookmark
  to undo. For copies kept longer, `npx wrangler d1 export opus-db --remote --output=backup.sql` before each release.
- **Code**: Workers keep every version. Roll back in the dashboard (Worker → Deployments → Rollback) or
  `npx wrangler rollback`. A rollback does not undo a migration, so migrations stay additive.
- **Domain**: if the release has to come off entirely, point opuscollect.net back at the old site. The old site and
  its waitlist storage are untouched.
- **Private mode**: if the gate itself misbehaves, a rollback to the previous Worker version is the fix; do not
  turn `PRIVATE_EARLY_ACCESS` off to work around it (that opens the product to everyone).

## 7. Cloudflare Access (evaluated)

- **Members on opuscollect.net: no.** A second sign-in in front of Opus would add friction for every Founding
  Creative and duplicate what the Worker already enforces.
- **workers.dev and previews: yes, recommended.** One click per Worker (Settings → Domains & Routes → Enable
  Cloudflare Access), allow Bogo's address. Free for small teams. Cloudflare already marks preview addresses
  noindex. Cost: a tester needs an allowed address, and the sandbox still can't reach previews either way.
- **Admin pages: optional later.** `/account/access` and `/account/moderation` already refuse non-admins on the
  server. An Access rule on those two paths would add a second factor for Bogo alone.

## 8. Going public later

Set `PRIVATE_EARLY_ACCESS = false`, deploy. The public homepage, header and footer return as they were. Keep
`EARLY_ACCESS=1` until registration should open, which is a separate decision. Update `robots.txt` and
`sitemap.xml` with the public pages at the same time.
