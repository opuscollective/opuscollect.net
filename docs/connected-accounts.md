# Connected accounts and music identity

Bogo's brief of 2026-12-14 ("OPUS — Connected Music Accounts & Authentication"). Research checked 2026-12-14. Platform rules change often (Spotify changed them in February, March, July and December 2026), so check the linked pages again before acting on them.

Status words: **Implemented** = the code is written and builds; **locally verified** = run on a local `wrangler dev` (Miniflare D1/KV, fake Spotify keys). **Nothing here has been run against Spotify, Apple or Discord.** The sandbox can't reach them.

## 1. What is built

| Piece | Where | Status |
|---|---|---|
| Provider registry and pure rules (sign in, connect or refuse; never merge by email; one account each way; leftover links don't block; plain messages) | `src/lib/connected.ts`, `tests/connected.test.ts` (22 tests) | Implemented, unit-tested |
| Storage in KV behind one module, `providerOn(env, id)` | `src/server/connected.ts` | Implemented, locally verified |
| Continue with Spotify and Connect Spotify (Authorization Code + PKCE, no scopes) | `src/server/spotify-connect.ts`, `/api/connect/spotify/login`, `/return`, `/finish` | Implemented. Locally verified up to Spotify's answer (redirect, state, cookie, denied, stale, replayed and failed returns). The code exchange is tested with a stand-in `fetch` only |
| A new person's email step (invitation and 18+ / terms like every sign-up; code confirmation) | `/sign-up/spotify` | Implemented, locally verified (account made, code confirmed, `/start` prefilled with the Spotify name) |
| Continue with Spotify button | `src/components/auth/SpotifyContinue.astro`, on `/sign-in` and `/sign-up` | Implemented, locally verified (drawn only with `SPOTIFY_LOGIN=1`) |
| Connected accounts settings | `/account/connected`, a row in Settings (`/account`) in place of the Discord row | Implemented, locally verified |
| Linked artist (self-reported Spotify artist page) | same page, `POST /api/connect { action: 'artist' }` | Implemented. Locally verified up to the Spotify lookup, which fails gracefully offline |
| Find my releases on `/works/add` | `GET /api/connect/releases`, `src/server/spotify-catalog.ts` | Implemented, not verified (needs Spotify) |
| Apple Music | registry entry only, never on | Defined and disabled (see section 5) |
| Account deletion removes connections | `forgetConnections` in `deleteAccount` | Implemented |
| Linked artist on the profile (2026-12-14): one quiet line in About (Spotify mark, artist name linking to Spotify with `rel="noopener nofollow"`, "Self-reported" or "Confirmed"); hidden when the member's social links already list the same artist page; no blue seal, no check | `artistLine` in `src/lib/connected.ts`, `[handle].astro` | Implemented, locally verified (seeded KV record, fake keys). World card not changed |
| Admin confirmation by hand: "Confirm artist" / "Undo" beside the member on `/account/access`; admins only (403 otherwise); audited as `artist.confirmed` / `artist.unconfirmed`; a member changing or removing the artist page resets it | `setArtistConfirmed`, `POST /api/access { action: 'artist-confirm' / 'artist-unconfirm' }` | Implemented, locally verified |
| Disconnect never strands a member: no own password and no other sign-in platform = refused (409) with "Set a password first"; applies to Spotify and Discord | `canDisconnect`, `assertCanDisconnect` | Implemented, unit-tested, Spotify path locally verified |

KV keys: `ca:v1:u:<userId>` = the member's connections document (`{ v, links: { spotify: { id, name, at, image } }, artist }`); `ca:v1:x:<provider>:<externalId>` = userId; `ca:v1:st:<state>` = a round trip in progress (10 min); `ca:v1:pend:<ticket>` = a new account waiting for its email (15 min). Discord keeps its existing `dc:u:` / `dc:d:` keys and flows, and the registry reads them as they are. No data is migrated and no migration was written. Moving this to a table later only touches `src/server/connected.ts`.

Tokens: Spotify's user token is used once to call Get Current User's Profile and then dropped. It is never stored or logged. Catalogue reads use the app's existing client-credentials token (`sp:tok`).

## 2. Spotify sign-in: requirements today

- **Access tiers** (renamed December 2026). New apps start on **Personal** (was "Development mode"). Only the app owner and **up to five other Spotify users** added under User Management can use the app, and the owner needs **Spotify Premium**. The tier is for "a personal, non-commercial project". **Business** (was "Extended Quota") opens the app to all Spotify users. It needs a **registered business, Know Your Business verification and approval of the integration**. The 250,000 monthly active users requirement was removed in December 2026. Sources: [Access tiers](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers.md), [December 2026 changelog](https://developer.spotify.com/personal/documentation/web-api/references/changes/december-2026), [Feb 2026 announcement](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security), [TechCrunch](https://techcrunch.com/2026/02/06/spotify-changes-developer-mode-api-to-require-premium-accounts-limits-test-users/).
- **What this means for Opus.** For the 18 December presentation, Continue with Spotify works only for the founder's account and five allow-listed staff Spotify accounts. Anyone else is refused by Spotify. Real members need the Business tier, which in turn needs the company registered and verified. The existing catalogue search uses the same app, and its "non-commercial" Personal terms are worth the founder's reading too.
- **Redirect URIs** must use HTTPS, must match a registered URI exactly, cannot use `localhost`, and may use loopback only as `http://127.0.0.1:<port>`. No wildcards are documented, so every preview host has to be registered separately. Source: [Redirect URIs](https://developer.spotify.com/personal/documentation/web-api/concepts/redirect_uri.md), [OAuth migration, 27 Nov 2025](https://developer.spotify.com/blog/2025-10-14-reminder-oauth-migration-27-nov-2025).
- **Flow**: Authorization Code with PKCE (S256). The verifier is kept in KV with the one-time state. The state is tied to a random cookie for the browser that started it, and to the member when connecting. No client secret travels in this flow.
- **Identity**: Get Current User's Profile returns `account_id`, "a public, immutable identifier for the user's account. Use this field rather than `id` for account linking." Opus keys on `account_id` and falls back to `id:<id>` only if it is missing. On the Personal tier the user object no longer has `email`, `country`, `product` or `followers`. On Business, `email` comes only with `user-read-email`, and Spotify warns: "This email address is unverified; there is no proof that it actually belongs to the user." Sources: [Personal profile reference](https://developer.spotify.com/personal/documentation/web-api/reference/get-current-users-profile), [Business profile reference](https://developer.spotify.com/business/documentation/web-api/reference/get-current-users-profile), [Feb 2026 migration guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide).
- **So Opus asks Spotify for no scopes and no email.** A new person types their email on Opus and confirms it by code, like every sign-up. **Emails are never matched to accounts.** If the email belongs to an Opus account, the answer is "An Opus account already uses this email. Sign in to it, then connect Spotify from Settings." Nothing is signed in and nothing is linked.
- **Policy points we follow** ([Developer Policy](https://developer.spotify.com/business/documentation/policy.md), [Design guidelines](https://developer.spotify.com/design/)):
  - Members need an easy way to disconnect, and Opus deletes their Spotify personal data within five days. Opus deletes the data immediately on Disconnect and on account deletion.
  - Request only the data needed.
  - Spotify content must be attributed and must link back to Spotify.
  - Do not analyse Spotify content or create "new or derived listenership metrics".
  - Artwork is shown uncropped, with no overlays.
  - The green logo goes on black or white backgrounds only. Our mark is green on black in Settings, and black on green on the button.
  - The app's name must not suggest a Spotify product.
  - Commercial use is restricted on non-Business apps.
- **Persistence, recovery and revocation**:
  - A Spotify-made account is a normal Opus account. Its Spotify is **held, not connected** (`ca:v1:hold:<userId>`, 7 days) until the email is confirmed by code in the session that joined; only then is it connected (`releaseHold`, called from `confirmWithCode`). Forgot password or an emailed sign-in code prove the email but not the Spotify, so they drop the held account and sign out other sessions of a never-confirmed account. Without this, someone could join with their own Spotify and another person's email and keep a way in after that person recovered the account. Connecting Spotify or Discord from Settings needs a confirmed email for the same reason.
  - It can always come back by emailed code or Forgot password. Losing Spotify never locks anyone out.
  - Opus holds no Spotify token, so removing Opus's access in Spotify does not break anything stored. The next Continue with Spotify simply asks again.
  - A "no" on Spotify's screen, an expired or replayed link, a different browser, or Spotify being unreachable each lands on sign-in or Settings with one plain sentence. No account is changed.
  - Known limit, the same as Discord: accounts made through Spotify or Discord have no password of their own. Deleting the account asks for a password, so such a member must first set one with Forgot password.

## 3. Three identity levels (never confused)

1. **Connected account**: the person proved through Spotify's own sign-in that they hold that personal Spotify account. Shown as "Connected as <name>" in Settings only. Nothing appears on the public profile.
2. **Linked artist**: the member pastes their Spotify artist page in Connected accounts. It is stored as `artist` in their document, labelled **"Self-reported"**, and becomes "Confirmed by Opus" only when staff set `confirmed: true` by hand (no admin tool yet). Anyone can paste any artist page, and connecting a Spotify account proves nothing about owning an artist page. Spotify for Artists access is not exposed to third parties.
3. **Verified**: unchanged. Granted by Opus by hand. Neither 1 nor 2 ever sets it.

Not built (proposal): showing the linked artist on the profile as a quiet "Listen on Spotify" line, and an admin "confirm artist link" action. The checks we'd use are Spotify for Artists access shown on a call, the artist's own socials linking to Opus, or the label or distributor's word.

## 4. Discography discovery and Works

With a linked artist id, **Find my releases** on `/works/add` asks Get Artist's Albums with the app token (albums and singles; up to 30; Spotify's own art and links). The results appear as the same cards as search. Each one is added only when the member taps it and then taps what they did on it, through the existing quick-add path. **No release is credited automatically.** Credits stay Self-reported, as today. If Spotify doesn't answer, the page says so and offers Try again or search. Get Artist and Get Artist's Albums are still on the Personal tier ([migration guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide)). Release details (©, ℗, UPC, label) keep coming from `release-meta.ts`.

**2026-12-15, bulk import** (`/works/spotify`, Bogo's ask): the member finds their artist page by name (`GET /api/connect/artists`, Search with type=artist, app token), confirms it, and adds every chosen release in one press as Primary Artist, self-reported. Offered right after setup. Not run against Spotify from the sandbox.

Next steps worth doing (not built): mark releases already on the profile; a "new release" note when the artist page gains one, checked only when the member opens Works (no timer); streaming links to the artist page on the profile.

## 5. Apple Music (MusicKit)

- Needs a paid **Apple Developer Program** membership: **99 USD a year** ([What's included](https://developer.apple.com/programs/whats-included/)). Then a MusicKit identifier and private key, the Team ID and Key ID. The Worker signs an ES256 developer token (at most 6 months, with an `origin` claim for the web) ([Generating developer tokens](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens.md), [Create a media identifier and private key](https://developer.apple.com/help/account/configure-app-capabilities/create-a-media-identifier-and-private-key/)). On the web, MusicKit JS `authorize()` gives a Music User Token. This is separate from Sign in with Apple.
- **No identity**: MusicKit gives no account id or name. Apple Music can therefore never be a sign-in or a one-to-one link. It can only be "this device authorized your Apple Music", used to read the member's library or recently played, which is personal and private ([Get Recently Played Tracks](https://developer.apple.com/documentation/applemusicapi/get-v1-me-recent-played-tracks)).
- Built as a defined, **disabled** provider (`built: false`). `providerOn` is always false, so nothing is drawn. Catalogue facts Opus already uses come free from the iTunes lookup.

## 6. Statistics feasibility

| Field | Source API | Available | Storable | Displayable | Recommendation |
|---|---|---|---|---|---|
| Artist followers | Spotify Get Artist `followers.total` | Business tier only (removed on Personal, Feb 2026) | Short cache only | Only with Spotify attribution | Don't show. Opus's rule is no follower counts; it ranks popularity |
| Artist popularity (0–100) | Get Artist `popularity` | Business only | No | Allowed, but not useful | Don't show |
| Monthly listeners | none (Spotify for Artists / the web player only) | **No** | No | No | Never. Scraping is forbidden and we won't |
| Streams / plays per track | none in the Web API (Spotify for Artists only) | **No** | No | No | Never invent. A member may type their own figure later, labelled self-reported (not built) |
| Releases, tracklists, dates, art, © / ℗, UPC, ISRC | Spotify Get Artist's Albums / Get Album / Get Track; iTunes lookup | Yes | Metadata with link-back | Yes, attributed with a link to Spotify | Used: Find my releases, release details |
| Label | Spotify album `label` | Restored on Personal (Dec 2026) | Yes | Yes | Already used when present |
| Genres | Spotify artist `genres` | Deprecated, often empty | n/a | n/a | Keep Opus's own genres |
| Top tracks | Get Artist's Top Tracks | Removed (Feb 2026) | n/a | n/a | Use releases instead |
| Personal listening (top artists, recently played) | Spotify `user-top-read`, `user-read-recently-played`; Apple Music recently played | Yes, with the person's consent and scopes | Avoid. Policy limits use, and "derived listenership metrics" are forbidden | **Private by default** | Not built. If ever, only for the person themselves ("what you've been playing"), never on the profile |
| Apple Music artist stats | none in Apple Music API (Apple Music for Artists has no API) | **No** | No | No | Never |

Summary: the official APIs give **catalogue facts**, not **professional analytics**. Opus should show what someone made (releases, credits, art, links) and no popularity numbers. Any public statistics need the founder's decision first; none were built.

## 7. Playlists (future roadmap only, nothing built)

Playlist creation, showcasing playlists on a profile, and playlist submissions are future opportunities. They should be open to every eligible member through their existing professional identity, not a separate curator role. Curator dashboards, automated placements, listener profiles and a standalone "Opus for Curators" are deferred, and the last needs founder approval. Note: on the Personal tier, Spotify's playlist and library endpoints were reshaped in February and corrected in December 2026. Any playlist work needs a fresh check and probably the Business tier.

## 8. Needed from the founder

1. **Spotify Developer Dashboard** (the app that already holds `SPOTIFY_CLIENT_ID`):
   - Add Redirect URIs for each host: `https://opuscollect.net/api/connect/spotify/return` and `https://<each preview host>/api/connect/spotify/return`. No wildcards, so each preview must be added. For local work, `http://127.0.0.1:8793/api/connect/spotify/return`.
   - Under User Management, add the Spotify accounts of up to five staff who will try it (Personal tier). The app owner needs Premium.
2. **Cloudflare**, under the Worker's Variables and secrets, **Previews Base** (and the preview itself if it already exists): `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` (secret), and `SPOTIFY_LOGIN=1`. Set `SPOTIFY_LOGIN=1` only after step 1. Without it nothing new is drawn. The linked artist and Find my releases need only the two keys.
3. **Decide**: whether to apply for Spotify's **Business** tier (registered company, KYB verification, integration review) before opening Continue with Spotify to real members. Until then it is staff-only by Spotify's rule.
4. **Decide**: the Apple Developer Program (99 USD a year) for Apple Music. Nothing is drawn until then.
5. **Decide**: whether a confirmed linked artist should appear on the profile, and who on staff confirms links.
6. No production deploy, migration or paid service was made.
