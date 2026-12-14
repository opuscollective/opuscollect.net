# Onboarding and private access readiness (2026-12-14, stream `onboarding`)

The founder: "Account creation is now a critical launch dependency." This page says, scenario by scenario, what was
proved on a local server, what is built but cannot run here, what was broken and is fixed, and what is still open.

**Where this was proved**: a local `wrangler dev` (SITE_ENV=preview, `EARLY_ACCESS=1`, `DEV_CODES=1`), Chromium only
(desktop 1440 and phone emulation 390 / 320 / 375 / 430, `isMobile`, `hasTouch`). No real iPhone, no WebKit, no email
service, no Discord, no Spotify. "Locally verified" means a re-runnable script asserts it.

**Re-run** (server on `BASE`; `.dev.vars` must list `ADMIN_EMAILS=qa-admin@test.local,qa-door@test.local`, the second
is the address the walks use for the team door, deleted and re-made each run):

```bash
BASE=http://localhost:8817 node scripts/qa-access/verify.mjs                      # private access proof
export BASE=http://localhost:8817 DEVLOG=<this server's wrangler log>             # reset links are read from it
for s in journey auth-edges misc profile works lifecycle; do node scripts/qa-onboarding/$s.mjs; done          # desktop
for s in journey auth-edges misc profile works lifecycle; do PHONE=1 node scripts/qa-onboarding/$s.mjs; done  # phone
DIR=/tmp/shots/ WIDTH=390 node scripts/qa-onboarding/shots.mjs                    # screenshots + word counts
```

Last run: access 283 passed, 0 failed; onboarding 147 passed, 0 failed on desktop and 147 / 0 on phone; `npm test` 281 / 0.

## Part A. The account lifecycle

| Scenario | State | Evidence / note |
|---|---|---|
| Invited staff through the admin door `/sign-up?team=1` (no invitation, address on `ADMIN_EMAILS`) | Locally verified | journey.mjs: door survives the choice, account, code, `/start`, live, becomes admin, makes an invitation |
| Admin-made invitation: create, single or many uses, days | Locally verified | lifecycle.mjs, journey.mjs |
| Invitation expiry | Defect fixed, verified | `claim` now also refuses an expired code inside the guarded UPDATE (was checked only before it); expired link page says it can't be used |
| Invitation revocation | Locally verified | revoked code makes no account and is not counted |
| Use counts | Locally verified | 1 after one account; a refused attempt is not counted |
| Race: two people, one single-use code | Locally verified | exactly one 200 and one 403; uses = 1 |
| Race: one email twice at once | Defect fixed, verified | the losing INSERT used to burn an invitation place (and answer 500); now 409 in plain words and the place is given back (`unclaim`) |
| Founding Creative via `/invite/<code>` | Locally verified | journey.mjs (desktop and phone): invite, Accept, account, code, photo, name, role, city, year, live, profile shows them |
| People without Discord | Locally verified | every walk is email and password; Discord/Spotify buttons are not drawn when not configured |
| Returning member (password, emailed code, deep link back) | Locally verified | auth-edges.mjs |
| Abandon after sign-up, before the code | Locally verified | invited accounts get in unconfirmed; `/start` resumes; confirm later from the code box |
| Abandon after the code, before `/start` | Locally verified | `/start` opens on the form |
| Abandon mid-`/start` (draft saved, no photo) | Locally verified | returning to `/start` resumes on the filled form |
| After publish, coming back to `/start` | Locally verified | the live screen; "What first?" only until answered or skipped |
| Uninvited, unconfirmed account (admin address before its code, or an account from before invitations) | Defect fixed, verified | was an endless redirect loop (`/sign-in` sent them into the app, the gate sent them back); `/sign-in` now shows the code box with "Use another account", `/sign-up` and `/invite` send them there |
| Existing member opens an invitation, signed in | Defect fixed, verified | goes to the member landing (Discover), not `/world`; nothing remembered or spent |
| Existing member opens an invitation, signed out, taps Accept | Locally verified | 409 "already exists, sign in"; invitation uses stay 0 |
| Email confirmation: wrong code, five wrong tries, code for another account, only the newest code, resend limit (8 an hour) | Locally verified | lifecycle.mjs, auth-edges.mjs |
| Expired code | Defect fixed (hardening) | codes now also check their own expiry time, not only the store's time-to-live |
| Password recovery end to end | Locally verified | link read from the local log; reset signs in, signs out other devices, used link refused plainly |
| Duplicate accounts: case, spaces | Locally verified | stored trimmed and lowercase; unique index is case-insensitive |
| Plus-addressing | Locally verified | treated as typed (a different address), by decision |
| Duplicate accounts via Discord / Spotify | Implemented (not runnable here) | by rule: Discord links by confirmed email or its own id (`completeLogin`); Spotify never by email, always a typed email confirmed by code |
| Handle rules: reserved, length, characters, case | Locally verified | 400 beside the field; mixed case and symbols are cleaned to a valid address |
| Handle race (same name, same moment) | Defect fixed, verified | the second save used to fail on the unique index (500); now it retries with a short tail; a typed address that is taken is 409 beside the field |
| Profile creation and editing | Locally verified | profile.mjs (every field saves, survives reload, shows to another member) |
| Photo: JPEG/WebP, 5 MB server limit, metadata | Locally verified | an injected GPS Exif block is stripped on the server; HEIC sent raw is 415 "Use a JPEG or WebP image."; 6 MB is 413 |
| Photo in the browser: HEIC Chrome can't decode, 26 MB | Locally verified | plain words beside the photo ("We couldn't read that image. Try a JPEG or PNG.", "too large") |
| HEIC from an iPhone | Implemented (not runnable here) | Safari normally converts to JPEG on pick; needs a real iPhone |
| Role selection | Locally verified | required, error beside the field |
| Type-to-search city box | Locally verified | from the bundled list |
| "When did you start creating?" | Locally verified | optional; shows on the profile |
| Optional connections (Discord, Spotify) | Implemented (not runnable here) | buttons only when configured; both need the page's single consent box |
| Session cookie flags | Locally verified | HttpOnly, SameSite=Lax, 30 days sliding; Secure on https (not testable on http localhost) |
| Sign out | Locally verified | ends the session |
| Sign out everywhere | Locally verified | password change and reset end every other session |
| Expired session returns to the page asked for | Locally verified | `/sign-in?next=%2Fdemos%2Fnew`, then back after sign-in |
| Revoked member signs in | Defect fixed, verified | was "signed in" then bounced silently; now "Your access to Opus has ended." (shown only after a correct password or code) |
| Completion: new member ends on their live page, then the app | Locally verified | never a dead end; Skip goes to the landing |
| "I don't have an invitation" (waitlist) | Defect fixed, verified | it was refused by the private gate (401) **and** crashed for everyone (read-only `request.cf`); now open, limited to 10 an hour per address, and never says whether an email was already listed |

## Part B. Private early access proof (`scripts/qa-access/verify.mjs`)

Six callers: signed out; signed in but neither invited nor confirmed; invited and confirmed without a profile; full
member; revoked member; admin. Addresses: every file under `src/pages` (205, with real and made-up ids for each
parameter) plus every route in `docs/route-status.md` and alternate spellings: 272 addresses, 244 protected.

Proved: the entrance shows exactly the three approved lines and links to no product page; on `opuscollect.net` only
`/` is indexable (checked with a real Host header), everything else including the entrance on other hosts is
`noindex`; robots.txt and the sitemap list the entrance only. For the three outsider callers every protected address
answers pages 302 to sign-in, APIs 401 with one fixed body, media 404, all `no-store` and `noindex`, and existing and
made-up addresses (profiles, `/m/<h>`, `/r/<id>`, `/demos/<id>?k=`, sessions, studios, media, APIs) answer identically
in status, body length, content type and redirect for GET, HEAD, POST and OPTIONS. Trailing slashes, `.json`, upper
case, percent-encoding, `//`, `%2F` and dot-segment tricks open nothing. The sign-in page reached from a profile link
is byte-identical for a real and a made-up handle. Calendar feeds: a made-up token 404s, anything not token-shaped is
refused. `PUBLIC_PROFILE_LINKS` is false and `PRIVATE_EARLY_ACCESS` true in source. Admin pages are not served to a
member; a member cannot end someone's access or export the waitlist. Revocation: the next page and API request are
refused, an open chat socket closes with 4003 on its next message, a fresh session for the ended account is refused,
and the socket cannot be reopened (401). **No leak was found.** Unit test added: the waitlist is the only new open
API, exactly that address (`tests/private-access.test.ts`).

Assumed, not proved: `/_astro/*`, `/fonts/*`, `/icons/*` are served by Cloudflare's asset layer without the Worker
(`run_worker_first` excludes them); they hold build output only, no member data. Production's Host and TLS behaviour.

## Part C. Phones

- Sign-up asks for 18+ and the terms **once** (one box, `ConsentRow.astro`), read by the email form, Continue with
  Spotify and Continue with Discord. The server still requires both `agree: true` and `adult: true`
  (`requireConsent` untouched); the form sends both from the one tick. The error lands beside the box.
- Copy cut on every screen (visible words at 390, before → after): forgot 34 → 21, reset 28 → 21, invitation gate
  41 → 26, invite 38 → 21, bad invite 28 → 21, sign-up form 82 → 30, code 60 → 29, `/start` 146 → 93, live 125 → 56.
- `/start` is a focused flow: the phone tab bar steps aside until the page is live, so the primary button is never
  under it. No horizontal overflow at 320 / 375 / 390 / 430. Fields are 16px (shared `.input`).
- "What first?" is asked once on the live screen with a visible Skip; Skip is remembered (KV `intent:<id>` = `skip`)
  and it is never asked again. Removing it from Home is another agent's work.
- The marketing footer is gone from sign-in, sign-up, reset and Spotify (focused flows, as the invitation already was).
- The timing-sensitive tests now wait on real conditions (`until`, `waitForFunction`, `resetLinkFor`), no sleeps in
  journey, auth-edges or misc.

Screenshots: `/mnt/project-files/mobile-2026-12-14/onboarding/before/` and `after/` (390, light).

## Only a preview with real email (Resend) and real Discord / Spotify can prove

1. A confirmation code, sign-in code and reset link actually arrive (inbox, spam, latency), and nothing shows a code on
   screen (`DEV_CODES` unset).
2. iOS Mail offering the code from `autocomplete="one-time-code"`.
3. Turnstile on sign-up with real keys.
4. Continue with Discord: new account with consent (`ok=1`), invitation cookie carried through Discord, existing member
   linked by confirmed email, no account without a confirmed Discord email.
5. Continue with Spotify: PKCE round trip, `/sign-up/spotify` email step, invitation and consent, held account released
   only after the code.
6. `Secure` on the session cookie over https, and the Host-based indexing rule on the real domain.
7. HEIC and Live Photos from a real iPhone's photo picker, the keyboard and safe areas in real Safari.

## Outstanding

- `SinceRow.astro` (not in this stream's files) still says "Optional. Leave it empty if you'd rather not say." under
  the year; with the label's "(optional)" removed it is said once, but it could be shorter.
- An account made before invitations that never confirmed its email now sees the code box on sign-in; with no email
  service in production it can't get a code until Resend is set up (same as every unconfirmed account).
