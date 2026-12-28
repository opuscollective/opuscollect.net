# Highlights as media (2026-12-16, preview only)

Thread "Elevate profiles with media Highlights". Nothing here is in production.

## What a highlight is
A row in `profiles.portfolio` (JSON): `{ title, url }`, now with optional `caption` and `pinned`. Additive, no migration; rows saved before today read unchanged, and the link is kept exactly as pasted. What a link *is* (provider, kind, video id, start time) is recognised from the URL each time it is drawn (`recognise` in `src/lib/highlights.ts`) and never stored, so a provider can be switched on later without touching data.

Permanent by design: a highlight stays until its owner removes it. Temporary stories would be a separate thing with its own storage and expiry; not built.

## Rules
- **Never member HTML.** Cards are built by Opus from escaped text. A player is an iframe Opus builds itself from a checked id (`youtubeEmbed`), never an embed snippet from a member or from a provider's oEmbed.
- **On demand.** No third-party request until a member presses play: the still comes through the Worker (`/api/highlights/thumb?id=`), the title lookup runs on the server (`/api/highlights/lookup?url=`), and the iframe is created on the press.
- **Privacy-enhanced player**: `youtube-nocookie.com/embed/<id>` with `enablejsapi=1`, `origin`, and `referrerpolicy="strict-origin-when-cross-origin"` (YouTube answers error 153 to a player with no referrer).
- **One sound at a time**: a video that starts pauses the signature player's `engine` and any audio or video element; either of those starting pauses the video (`src/scripts/highlights.ts`).
- **Fallback**: YouTube's error 101 / 150 / 153 (owner doesn't allow embedding) and 100 (gone or private) replace the player with one line and "Watch on YouTube". A still that fails to load becomes a neutral plate.
- **Empty = not drawn** for visitors; the owner gets one quiet prompt.

## Providers (investigated 2026-12-16)
| Provider | Official embed | State in Opus |
| --- | --- | --- |
| YouTube (watch, youtu.be, Shorts, /live/, /embed/, music., m., `t=` / `start=`) | iframe player, IFrame API over postMessage | **On** |
| Vimeo | `player.vimeo.com/video/<id>` iframe, postMessage | **On** since 2026-12-26 (checked with simulated answers) |
| TikTok | keyless Embed Player `tiktok.com/player/v1/<id>` with postMessage control (developers.tiktok.com/doc/embed-player) | Recognised, link card ("ready") |
| Spotify episodes, Apple Podcasts | official iframes | Recognised, link card ("ready") |
| Instagram (posts, Reels) | Meta oEmbed, tokenless since 2026-06-15, returns the provider's HTML plus a script | Link card only: Opus does not render provider HTML |
| SoundCloud | widget iframe | Link card; audio belongs in Sounds |
| Press, anything else | none | Link card with the host name; the page is never fetched |

Each provider keeps its own name on the card and its own player chrome and branding. Switching a "ready" provider on means adding its embed builder and its messages to `src/scripts/highlights.ts`, plus a check of its terms.

## Where it is drawn
- `/lab/profile` (preview and local builds only; production answers 404): the two explorations, Editorial and Signature Opus, with the manager (add by link, title, caption, pin, reorder, remove). Edits there are kept in the browser only.
- The real profile (`src/pages/[handle].astro`): the Highlights section draws the same cards in place of text links and opens the viewer. The existing editor (`/account/profile`) still edits title and link only; the manager is not wired to a real save yet.

## Not verified
The sandbox cannot reach youtube.com or i.ytimg.com. Real playback, the real still, the oEmbed title and whether "Morning Aux" (`/live/29JN6ZOXIrw`) allows embedding were never exercised: `scripts/qa-highlights/verify.mjs` (28 checks) runs against a simulated YouTube. First job on the preview: press play on Morning Aux on a real phone. Also unverified: Safari, a real iPhone, autoplay with sound after the press on iOS.
