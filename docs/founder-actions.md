# Founder action list

Updated 2026-12-14. Everything here needs Bogo himself, because it is an account, a key, a payment or a legal fact. Enter keys in the provider's own dashboard or in Cloudflare; never paste one into a chat.

Where "Cloudflare variables" is written: Cloudflare dashboard, Workers & Pages, `opuscollect-net`, Settings, Variables and secrets. **Production** is the list for the live site. **Previews Base** is a separate list for preview links; a key saved only under Production is missing on previews. Save keys as type **Secret**.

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
