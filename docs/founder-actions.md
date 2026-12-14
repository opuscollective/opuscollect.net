# Founder action list

Updated 2026-12-14. Everything here needs Bogo himself, because it is an account, a key, a payment or a legal fact. Enter keys in the provider's own dashboard or in Cloudflare; never paste one into a chat.

Where "Cloudflare variables" is written: Cloudflare dashboard, Workers & Pages, `opuscollect-net`, Settings, Variables and secrets. **Production** is the list for the live site. **Previews Base** is a separate list for preview links; a key saved only under Production is missing on previews. Save keys as type **Secret**.

## Cloudflare configuration checklist (derived from the code, 2026-12-14)

Every setting the Worker reads, found by searching the code for each `env.<NAME>` and from `wrangler.jsonc`. No value appears here and none should be pasted into a chat: enter each in Cloudflare, Workers & Pages, `opuscollect-net`, Settings, Variables and secrets. **Production** is the live list; **Previews Base** is the separate list preview links start from (a key saved only under Production is missing on previews). "Configured?" is "cannot be verified from here" unless the repository itself sets it.

| Name | Type | Where it is needed | Where you get it | What depends on it | Configured? | Priority |
|---|---|---|---|---|---|---|
| `RESEND_API_KEY` | Secret | Production and Previews Base | resend.com, API Keys, Create, "Sending access" (after verifying the opuscollect.net domain there) | Sign-up confirmation codes, password reset, notification email. Without it nobody can join by email | cannot be verified from here | **Mandatory before Friday** |
| `ADMIN_EMAILS` | Plain variable | Production and Previews Base | Your own address(es), comma separated | Admin role, invitations at `/account/access`, reports, ending access. Never in the repository | cannot be verified from here | **Mandatory before Friday** |
| `EARLY_ACCESS` | Plain variable | Production and previews | Set to `1` | Accounts need an invitation | set in the repository (`wrangler.jsonc`, both) | Already set |
| `SITE_ENV` | Plain variable | Production and previews | `production` / `preview` | Hides sample data, disables on-screen codes and payments on production | set in the repository | Already set |
| `SHOW_SAMPLE_DATA` | Plain variable | Production and previews | `0` production, `1` previews | Labelled sample listings never reach production | set in the repository | Already set |
| `EMAIL_FROM` | Plain variable | Production and previews | The sender line, `Opus Collective <hello@opuscollect.net>`; the domain must be verified in Resend | The From address on every email | set in the repository | Already set |
| `SERVICES_LIVE` | Plain variable | Production | Set to `1` | Services listings and inquiries (no payment) | set in the repository (production only) | Already set |
| `DISCORD_CLIENT_ID` | Plain variable | Production and Previews Base | discord.com/developers, your application, General Information | Continue with Discord, connecting Discord, session voice rooms. All Discord buttons stay hidden until all three Discord settings exist | cannot be verified from here | Recommended |
| `DISCORD_CLIENT_SECRET` | Secret | Production and Previews Base | Same page, OAuth2, Client Secret | Same | cannot be verified from here | Recommended |
| `DISCORD_BOT_TOKEN` | Secret | Production and Previews Base | Same application, Bot, Reset Token | Voice rooms, lobby, in-call tools, server events | cannot be verified from here | Recommended |
| `DISCORD_VOICE_GUILD_ID` | Plain variable | Production | Discord, Server Settings, Widget, server id (Developer Mode on). The server id is also built in as the default, so this only overrides it | Live voice rooms shown as sessions | cannot be verified from here | Optional |
| `DISCORD_SESSIONS_CATEGORY_ID` | Plain variable | Production | Right-click the "Sessions" category in Discord, Copy ID | Pins session channels under one category (otherwise one is found or made) | cannot be verified from here | Optional |
| `DISCORD_LOBBY_CHANNEL_ID` | Plain variable | Production | Right-click the Lobby voice channel, Copy ID | Uses an existing Lobby (otherwise one is found or made) | cannot be verified from here | Optional |
| `SPOTIFY_CLIENT_ID` | Plain variable | Production and Previews Base | developer.spotify.com, your app | Song search by Spotify, release details, Continue with Spotify | cannot be verified from here | Optional |
| `SPOTIFY_CLIENT_SECRET` | Secret | Production and Previews Base | Same app, Settings | Same | cannot be verified from here | Optional |
| `SPOTIFY_LOGIN` | Plain variable | Production (and a preview host you test on) | Set to `1` only after `<site>/api/connect/spotify/return` is a Redirect URI in the Spotify app | Continue with Spotify and linking an artist | cannot be verified from here | Optional |
| `TURNSTILE_SITE_KEY` | Plain variable | Production | Cloudflare, Turnstile, add a widget for opuscollect.net | Bot check on sign-up; on only when both Turnstile settings exist | cannot be verified from here | Optional |
| `TURNSTILE_SECRET_KEY` | Secret | Production | Same widget | Same | cannot be verified from here | Optional |
| `PAY_MODE` | Plain variable | **Not on production. Never set it there.** Previews only if you want the labelled test payment page (`mock`) or Stripe test mode (`stripe`) | Your choice | Payments for Services. Unset means no payment: the two people arrange it themselves. Code also refuses any payment on production until you approve live payments in writing | Do not set on production | Leave unset |
| `STRIPE_SECRET_KEY` | Secret | Previews only, and only a test key (`sk_test_...`) | dashboard.stripe.com in Test mode, Developers, API keys | Stripe test payments. A live key is refused in code | cannot be verified from here | Leave unset for now |
| `STRIPE_WEBHOOK_SECRET` | Secret | Previews only | Stripe test mode, Developers, Webhooks, endpoint `<preview>/api/pay/webhook`, Signing secret | Stripe test messages | cannot be verified from here | Leave unset for now |
| `PLATFORM_FEE_BPS`, `PLATFORM_MIN_FEE_CENTS` | Plain variable | Previews only | Proposal numbers (1000 = 10%, 300 = $3) | Test fee shown only to the provider inside a project | cannot be verified from here | Leave unset |
| `DEV_CODES` | Plain variable | **Never on production**; local `.dev.vars` only | Set to `1` locally | Shows sign-in codes on screen | cannot be verified from here | Leave unset |
| `MOCK_PAY_FAIL` | Plain variable | Local testing only | n/a | Makes the mock payment fail a step | cannot be verified from here | Leave unset |
| `EXPORT_KEY` | Secret | Production, if you want the old waitlist export | Any long random string you make | `/api/waitlist-export?key=...` (old waitlist; 404 without it) | cannot be verified from here | Optional |
| `EMAIL` (binding) | Cloudflare Email Service binding | Production | Cloudflare, Email Service, once the domain is onboarded | An alternative to Resend; either one is enough | cannot be verified from here | Optional (Resend is the plan) |

Bindings that are in the repository and need nothing from you: D1 `DB` (`opus-db`, previews `opus-db-preview`), R2 `MEDIA` (`opus-media`, previews `opus-media-preview`), KV `WAITLIST`, the `CHAT` Durable Object, the asset binding, and the five-minute timer (production only).

Also outside the Worker's variables: the custom domain (item 1 below), the Resend domain's DNS records, the Discord application's two OAuth2 redirect addresses, and the Spotify redirect address.

## Mandatory before Friday (staff make real accounts)

### 1. Point opuscollect.net at the Worker
- **Why:** the release is merged to `main` and the production database is ready, but the domain may still show the old site.
- **Where:** Cloudflare, `opuscollect-net`, Settings, Domains & Routes, Add, Custom domain, `opuscollect.net` (and `www.opuscollect.net` if wanted).
- **Cost:** none.
- **Blocks:** everyone reaching the new Opus at opuscollect.net.
- **Check after:** `opuscollect.net` shows "The future is in the making."; `opuscollect.net/world` goes to sign-in.
- **Undo:** remove the custom domain; the old site returns.

### 2. Email sending (Resend)
- **Why:** sign-up confirms the email with a six-digit code, and password reset sends a link. With no email service no code can arrive, so nobody can join by email, Bogo included.
- **Where:** resend.com. Create an account, Domains, Add domain `opuscollect.net`, copy the DNS records it shows into Cloudflare (opuscollect.net, DNS, Records; Resend offers a "Sign in to Cloudflare" button that adds them for you), wait for Verified. Then API Keys, Create, permission "Sending access".
- **Then:** Cloudflare variables, Production: add Secret `RESEND_API_KEY`. Add the same under Previews Base so previews send too.
- **Cost:** free tier (3,000 emails a month, 100 a day) is enough for early access.
- **Blocks:** all email sign-up, password reset, notification emails.
- **Needed before Friday:** yes. The only way around it is Continue with Discord (item 5), which needs no code.

### 3. Administrator address
- **Why:** the admin makes invitations, ends access and sees reports. The admin role follows the `ADMIN_EMAILS` variable.
- **Where:** Cloudflare variables, Production: add `ADMIN_EMAILS` = the address you will sign in with (several addresses separated by commas). Same under Previews Base.
- **Then:** open `opuscollect.net/sign-up?team=1`, register with that address, confirm the code, set up your profile with the handle `bogo` (the About page's founder section links to `/bogo`). Invitations: `/account/access`.
- **Cost:** none.
- **Blocks:** every invitation. Do this immediately after item 2, before sharing the site, so nobody else can register that address first.

### 4. Legal facts
- **Why:** Privacy and Terms are the only links on the entrance and they are drafts with blanks.
- **What I need from you (reply in the thread):** the legal name of the company or your name as owner, a public contact email, and the US state whose law applies.
- **Cost:** none now. A lawyer's review is recommended before public launch, not required for staff on Friday.
- **Blocks:** removing the "draft" notice.

## Strongly recommended before Friday

### 5. Discord keys (Sessions in the Opus Discord, Continue with Discord)
- **Why:** without them Sessions still work with a pasted call link, and all Discord buttons stay hidden. With them: one-tap sign-up for Discord members and voice rooms made per session.
- **Where:** discord.com/developers, your Opus application. OAuth2, Redirects: add `https://opuscollect.net/api/discord/linked` and `https://opuscollect.net/api/discord/callback` (and the same two for any preview host you test on). Bot: the bot must be in the Opus server with Manage Channels, Create Invite, Move Members, Manage Roles.
- **Then:** Cloudflare variables, Production and Previews Base: `DISCORD_CLIENT_ID`, Secrets `DISCORD_CLIENT_SECRET` and `DISCORD_BOT_TOKEN`.
- **Cost:** none.
- **Blocks:** Discord sign-in, session voice rooms, live rooms from the server. Never tested against real Discord: the first job after the keys is a two-person session test.

### 6. A five-minute iPhone check
- **Why:** everything was tested in desktop Chromium imitating a phone. Safari's toolbar, the iOS keyboard and swipe behaviour cannot be imitated.
- **Where:** `docs/mobile-device-checklist.md`, on the preview or the live site.

## Optional integrations (not needed for Friday)

### 7. Spotify
- **Why:** song search already uses the Spotify keys if set. Continue with Spotify and "linked artist" need a redirect registered and a switch.
- **Where:** developer.spotify.com, your app, Redirect URIs: `https://opuscollect.net/api/connect/spotify/return`. Users and Access: add up to five staff emails (the free tier allows the owner plus five; the owner's Spotify account needs Premium).
- **Then:** Cloudflare variables: `SPOTIFY_CLIENT_ID`, Secret `SPOTIFY_CLIENT_SECRET`, and `SPOTIFY_LOGIN` = `1` only after the redirect is saved.
- **Cost:** none on the free tier. Real members beyond five need Spotify's extended access, which asks for a registered business; that is a decision, not a purchase.
- **Blocks:** Continue with Spotify and the linked artist line on profiles.

### 8. Apple Music
- **Why:** MusicKit and the record-label field need the Apple Developer Program.
- **Cost:** 99 USD a year. Not purchased; stays off until you decide.

### 9. Bot check on sign-up (Cloudflare Turnstile)
- **Where:** Cloudflare, Turnstile, Add widget for opuscollect.net; then variables `TURNSTILE_SITE_KEY` and Secret `TURNSTILE_SECRET_KEY`.
- **Cost:** free. Invitation-only sign-up makes it non-urgent.

### 10. Cloudflare Access on preview links
- **Why:** a second lock on workers.dev preview addresses. Previews are already invitation-only.
- **Where:** Worker, Settings, Domains & Routes, Enable Cloudflare Access. **Cost:** free.

## Approvals on record
- 2026-12-14 11:17 AM Central: the release (PRs 44, 51, 52) and the production database were approved and done. 2:26 PM the same day: each further production merge needs your explicit approval again.
- Still require your explicit word: live payments, any purchase, a destructive migration, public profile links (`PUBLIC_PROFILE_LINKS`), opening registration, announcements.
- Database: production `opus-db` has migrations 0001 to 0046 (24 files, applied 2026-12-14, no member data existed). The next migration is 0047 (old profile addresses forwarding after a handle change): written only when you approve it.
