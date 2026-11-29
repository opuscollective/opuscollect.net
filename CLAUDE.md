# CLAUDE.md — Opus Collective (opuscollect.net)

Read this first instead of re-exploring the repo. Keep Claude usage low: batch small fixes into one pass, avoid rebuild/re-screenshot loops, keep reports short.

## Stack
- Astro 5 + TypeScript, `@astrojs/cloudflare` adapter (static pages + server routes in the Worker).
- Hosted as the Cloudflare **Worker** project `opuscollect-net` (config: `wrangler.jsonc`). Not Pages, not Supabase.
- Backend is Cloudflare only: **D1** (`DB`, migrations in `migrations/`), **R2** (`MEDIA`, never public by URL, served through the Worker), **KV** (`WAITLIST`), a Durable Object (`CHAT`, Global Chat). Auth lives in the Worker.
- Listening parties (`/party`, `src/server/parties.ts`, `party-room.ts`, `src/lib/party.ts`): synced playback, not streaming. Each party's room is an instance of the existing `GlobalChat` Durable Object class named `party:<id>`, so no new class or Durable Object migration is needed (a new class can't ship through preview uploads). Audio is private in R2 under `party/`, served only by `/api/parties/:id/media/:track`.
- Preview builds use separate throwaway D1/R2/KV (`previews` block in `wrangler.jsonc`), `SITE_ENV=preview`, `SHOW_SAMPLE_DATA=1`. Production has `SHOW_SAMPLE_DATA=0`.
- Map/globe: `maplibre-gl`, `globe.gl`, `three`. Email sender: Resend (not yet set up by Bogo).
- The README's Cloudflare Pages notes are outdated; this file and `wrangler.jsonc` win.

## Commands
```bash
npm install
npm run dev       # http://localhost:4321
npm run build     # astro check && astro build -> dist/
npm test          # node --test tests/*.test.ts
```
- Build before pushing; type errors fail it.
- When a test fails, re-run only the failing test(s).
- New D1 migration = new numbered file in `migrations/`. Apply to the **preview** D1 only unless Bogo approves production.

## Branches, previews, deploys
- `main` is the old v23 site and is stale. Work is a stacked PR chain; the active line is `claude/project-thread-imb3a0` (PR #6, base `claude/opus-world-views`). Check the open PRs/latest commit before choosing a base, and say which one you used.
- Previews are Cloudflare Workers preview URLs, e.g. `https://claude-project-thread-imb3a0-opuscollect-net.mbogoleny.workers.dev` (pattern: `<branch-slug>-opuscollect-net.mbogoleny.workers.dev`).
- Push to the session's assigned `claude/...` branch and open a PR. **Do not deploy to production, switch the domain, make structural changes or add paid services without Bogo's approval.**

## Key directories
```
src/pages/        routes (index, world, music, charts, network, collective, future, account, [handle].astro portfolios, api/)
src/layouts/      BaseLayout, PortfolioLayout
src/components/   UI by area (layout, ui, directory, home, world, ...)
src/server/       Worker-side logic: auth, profiles, directory, cities, connections, messages, chat, releases, bookings, business, events, future, email
src/lib/          shared client/server helpers
src/data/         site nav, cities, placeholder data (labeled)
src/styles/       tokens.css (design tokens), global.css, product.css (shared product system), world.css, music.css, events.css, business.css, app.css
src/worker.ts, src/middleware.ts   Worker entry and request middleware
migrations/       D1 SQL migrations
tests/            node --test suites (e.g. reserved usernames)
public/           static assets and legacy pages
out/, scripts/    build outputs and helper scripts
```
Use design tokens (`tokens.css`, `--m-*` motion tokens) and the shared product system; don't invent one-off styles.

## Product and naming
- Brand: **Opus Collective**. Motto: "The Future. The Legacy. The Sound." Ask Bogo before brand changes.
- Opus = the tech platform; Opus Collective = people/community/culture; **World** = geographic discovery (user-facing name is just "World", routes unchanged); **Charts** = public location-based rankings.
- Every product is one word: World, Music, Charts, Network, Collective, Future. Studios live under World, Releases under Music. Verified is a trust feature, not a top-level nav item.
- Header and rail top left: the OC mark beside the name spelled out in caps, "OPUS COLLECTIVE", in Space Grotesk (Bogo 2026-11-29, he found the thin mixed-case name uneven). One class, `.wordmark` in `global.css`; the font is self-hosted (`public/fonts/space-grotesk-500.woff2`, OFL) and used for the wordmark only. Bogo may change the logo later; don't redesign it unasked.
- Desktop nav is centered (logo left, controls right) on a translucent header at the very top.
- The assistant is named "Opus": V1 = structured intents and real navigation, **no generative AI**. Shown as one dark glass "Opus" chip everywhere. Not AI-first.
- Terminology: **Specialty**, never "Discipline"; multiple specialties with one **Primary Specialty**. Profile headers and World cards show the Primary Specialty only; the others sit in About (Bogo 2026-11-24).

## Profiles: look, founder, progress
- Profile = `src/pages/[handle].astro`; link-in-bio = `[handle]/links.astro`; editor = `/account/page`. Page settings live in KV `page:<profileId>` (`src/server/page-config.ts`), no migration.
- Layout (Bogo's sketch, 2026-11-26, "feel like a social app"): banner, round photo on the left over its edge, name with "Based in <city>" beside it, specialty, bio; then **Feed** and **Works** as rows of four tiles; level/achievements below. Feed = `src/server/profile-feed.ts`, read from existing rows (works, confirmed credits, groups, parties, events), nothing stored; member-written posts would need a new table (ask Bogo). App bar `src/components/profile/SideBar.astro`: World, Connections, Messages on the right edge on desktop, a bottom tab bar on phones; badges reuse the header's real counts. The site header stays.
- Look: accent + backdrop keys from the fixed palette in `src/lib/page-style.ts`, drawn in `src/styles/profile.css` (`.pf`, `.pf-bd[data-backdrop]`). Add options there; never free-form colours.
- Founder: `profiles.distinction = 'founder'` (migration 0016), set by hand with the SQL in that migration's header. It implies verified and the Founder mark (gold lettering on a hairline) plus a 1px gold ring on the photo. Bogo 2026-11-24: keep it subtle, no gold banner or themed page; the founder customizes the banner like any member. Gold is only an optional accent for the founder. Never hardcode a handle.
- Travel: home city = the profile city. `away` (where the member says they are now) and `cities` (marked by the member) live in the KV page settings; `/api/travel` reads and changes them. World shows a "New territory" card only after Use My Location puts a signed-in member in a non-home city; only the city id is used, nothing is saved without a tap. Marked cities earn nothing; travel achievements read real connections and parties.
- Greeting: `src/lib/greeting.ts` (time of day at home, "Welcome to <city>" when away; lines are working copy). Shown above the homepage hero title for signed-in members and as the Happening headline. Time comes from the viewer's clock, city from saved home/away only.
- Happening (working name): `/world/happening`, in World's sub-nav. `src/server/happening.ts` gathers real parties, events, studios and members for one metro; quiet cities get the designed empty state. `?city=<slug or metro id>` switches city.
- Social links: one list in `src/data/socials.ts` (hosts, placeholder, Opus-drawn line icon; no icon package). Stored in the profile's existing `links`; a bare @handle is expanded on save. Shown by `SocialRow.astro` on the profile and link page. Add a service there only. Members add them by username (Bogo 2026-11-24): type the name once, tap each place, and the link is built from the service's address (`handleShape`, `handleOf`). Apple Music is found by artist name (`/api/socials/apple`); Spotify is a pasted link.
- Signatures (was "Essentials"; Bogo's name, 2026-11-24): the showcase of up to six works with the member's line on each, for Verified members only, no works minimum. Everyone else leads with one Featured work. Name and gate live in `src/lib/showcase.ts`; storage keys still say `essentials`, and `/api/page` keeps an unverified member's saved picks. Each work shows "Made with N people" (`madeWith` in `src/server/releases.ts`, `MadeWith.astro`): other members with a confirmed credit, nothing when there are none. No scores or ratings.
- Levels, achievements, titles: `src/lib/progress.ts` (rules, names) + `src/server/progress.ts` (counts from existing tables, nothing stored). Real activity only; connections are capped so they can't carry a level. Names are proposed copy until Bogo confirms.

## Member shell and home (Bogo 2026-11-29)
- Signed-in members navigate with **one rail** (`src/components/layout/AppRail.astro`, in `BaseLayout`): icons on the left edge with their labels beside them from 1280px wide (icons alone from 961 to 1279); a bottom tab bar on phones. **The rail never slides over the page** (Bogo 2026-11-29: the hover overlay cut into World and felt messy); the page sits beside it. World's own top bar (`.pnav[data-product='world']`) is hidden for members on desktop: its links are World's tabs, the greeting's Happening link, and My Cities / List your studio in More. Items: World, Search (World's search box), Feed, Messages, You, and More (Connections, My World, Settings, Ask Opus, theme, Sign out). It shows on `html.is-signed-in`; on desktop it hides the top header (`--hdr-h: 0`) and the floating Messages / Ask Opus chips. Phones keep the top bar (name + menu). Visitors keep the marketing header. Keep the item count small; ask Bogo before adding one. Product sub-navs (`ProductNav`) still exist and sit at the very top for members.
- **A member has no marketing home** (Bogo 2026-11-29: someone being welcomed back shouldn't get the Opus World hero and Explore World again). `/` is server-rendered: visitors get the hero, members are sent to `/world`, which opens on their city. The greeting (`src/lib/greeting.ts`) is one line at the top of World's directory panel (`data-w-greet` in `WorldApp.astro`), filled from the viewer's clock. Beside the greeting, "See what's happening in <city>" opens **Happening as a pop-up** in the middle of the screen (`src/components/home/HappeningPop.astro`, in `BaseLayout`; rows from `/api/happening`, `happeningFeed` in `src/server/happening.ts`): Tonight / This week / This month cut by the viewer's clock, real rows only (events, listening parties, the member's own accepted sessions, songs posted, members who joined), a quiet city filled with real rows under "Global". Any `[data-open-happening]` or plain link to `/world/happening` opens it. Bogo did not like Happening as a fixed panel on a home screen; don't bring that back.
- **The hello lives in World's middle panel, centred in it** (Bogo 2026-11-29, final after four passes: three columns always, rail, panel, map; "don't touch the map side at all"; "centered" means the hello is centre-aligned within the panel's own width, never a full-screen or map-less page): on `/world` a member's panel opens with the mark, the hello with their name and "See what's happening in <city>" (`src/components/world/WorldHome.astro`, opens the Happening pop-up), then World's own search bar, larger: **one search bar for everything**, never a second one; it alone sticks to the top of the panel while it scrolls. Under the filters: Happening cards for their city (`[data-wh-on]`; one wide card, two or four, never a half-empty row; Global when quiet; hidden while searching), People to meet, then the city and the directory. The whole panel scrolls as one (`.world[data-home]`); the view follows the member's usual World preference (Split by default). Members stay at the address `/world`. Not on `/world/<city>` or the kind pages.
- **Just joined** and **People to meet** (Bogo 2026-11-29), both in `src/server/people.ts`, real rows only, nothing stored: the visitor homepage shows a slim "Just joined" strip under the hero (`NewMembers.astro`; name, specialty, city; last 90 days; not drawn with fewer than three; the approved hero is untouched). Members get "People to meet" in World's panel (`/api/suggestions`): same city 3 points, each mutual connection 2, each shared genre 1, a different specialty 1; connected, asked and blocked people are left out; the pill on each card is the real reason. Never ranked by anything paid.
- **Public studio sessions** (Bogo 2026-11-29): a member opens a session (`/sessions/new`), it shows in Happening as a "Session" row, and other members ask to join on `/sessions/<id>`. **The host approves each person** (Bogo's choice); nobody joins by themselves. The public sees city + studio name only; the address goes to the host and accepted people. Hosting and asking need a published profile. Code: `src/server/open-sessions.ts`, `/api/sessions`, migration 0019 (`open_sessions`, `open_session_joins`); everything checks `sessionsReady`, so it is safe before the migration is applied. Not built: notifying the host or the asker (the host sees "N asking" in Happening), editing a session.
- **Happening is visual** (Bogo 2026-11-29: "a very visual platform", don't abandon World's cards): the pop-up is a grid of World-style listing cards (3:2 picture, details beneath, `--r-card` corners, 8px gaps; three across, two on phones). The picture is the event's or party's own graphic, else the person's photo, else a quiet initial. **Every card says what it is** in a pill on the picture: Session, Show, Open mic, Workshop, Listening party, Song, Joined (`HapRow.kind`, `eventKind` in `src/server/happening.ts`), and the kinds present are one-tap filters beside the time tabs. Session cards carry "Looking for <who>" and accepted / cap as "4 / 10"; the host sets the cap (not the studio), plus a Goal (`note`) and Looking for (`looking_for`).
- **People are circles, everything else is a card** (Bogo 2026-11-29, like artists on Spotify / Apple Music): wherever people are listed (World's directory and shelves, People to meet, Happening's "Joined", Just joined) a person is a round picture with the name under it, their Primary Specialty, and one line about their sound (their first two genres; the city when they chose none). Studios, groups, venues, events and sessions stay rectangular. `tileHtml` (`.wt--person`) in `src/lib/world.ts`, `personCard` (`.pc`) in `src/scripts/hap-card.ts`; the directory grid is six columns so people sit three to a row and cards two. Phones keep compact rows with a round thumbnail. The slide-out card still carries the depth.
- **New in <city> and the wave** (Bogo 2026-11-29): right under the search and filters, members who joined the member's city in the last 30 days as circles with their Primary Specialty (`newInCity` in `src/server/people.ts`, `[data-wh-new]`; hidden when there are none; People to meet never repeats them). Each has **Wave**: one tap sends a connection request with the fixed line "Welcome to Opus, let's connect." through `/api/connections`, so it is once per person, under the existing 20-a-day limit, and shows "Waved" after. Nothing is sent without the tap. A separate "New here" tab is not built.
- **People are one section** (Bogo 2026-11-29): a city's shelves are People (everyone, "See all"), Studios, Groups (`src/lib/world-guide.ts`); never split by specialty headings.
- **World's type** (Bogo 2026-11-29: no thin type, one calculated scale): the `--wt-*` sizes at the end of `src/styles/world.css` (hello, head 22, body 15, sub 13, meta 12), weight 500 for names and labels, 400 for descriptions, never 300. Rail labels are 14px/500. The wordmark is separate.
- **Rail badges are real counts**: Messages = unread DMs + groups; More = connection requests + people asking to join a session the member hosts (`/api/messages/unread`), with a row for each in More.
- **An image on everything, never a blank face**: a person's picture is their photo, else the cover of their latest published release (`art` on `MusicianListing`, `publicMusicians`), else the quiet Opus mark (`.st-blank`). No initials, no silhouette.
- **Live status** (`src/server/status.ts`, `GET/POST /api/status`, `src/scripts/live-status.ts`; real facts only, nothing shown when there is nothing true to say):
  - **Online**: a small sage dot on the circle when the member's session was used in the last 5 minutes (`sessions.last_seen_at`, refreshed at most every 2 minutes; open pages ask `/api/status` every 2 minutes while visible). Offline shows nothing. Members turn it off in Settings ("Show when I'm online").
  - **Note**: an optional line of up to 40 characters ("Looking for R&B vocalists"), set in Settings, shown as a small bubble over the picture, gone after 24 hours.
  - **Open now / Closed** on studio cards, from the studio's own weekly hours and closed days in its time zone (`openAt`, `tests/status.test.ts`). No hours set = nothing.
  - The opt-outs and notes are one KV document (`status:v1`), so no migration. If it gets busy, move it to a table (ask Bogo). Sage (`--c-live`) is the availability colour and carries Online and Open now only. Not yet on the profile page or the slide-out card.
- Messages is one list: **Global pinned on top** like a person, then requests, groups and conversations. Members open on the list, visitors on Global. No city chat.

## Feedback (Bogo 2026-11-27, simplified 2026-11-28)
- The Discord's Feedback Wednesdays inside Opus, open all week. Bogo: it must be one tap or it won't be used, so feedback = **thumbs up or thumbs down**, with an optional comment. Never require writing.
- `/feedback`: paste a link to post, then the feed with Listen, the two thumbs and a comment count on every row. `/feedback/<id>`: the same thumbs plus optional comments. Code: `src/server/feedback.ts`, `src/lib/feedback.ts`, `src/components/feedback/Thumbs.astro`, `src/scripts/feedback-vote.ts`, `/api/feedback`, `src/styles/feedback.css`, migration 0018 (tracks, votes, notes).
- The feed is **public, with two tabs: City and Global** (Bogo 2026-11-29: "everybody can see it", like seeing who posted from Tokyo, London or Birmingham). It opens on the viewer's home city, Global when no city is known; `?city=<World address>` shows another city. Every post shows the poster's metro (only when their profile shows their city) and leads to their profile. Posting, thumbs and comments need a member. Nothing for it goes in the top bar.
- **Few words** (Bogo 2026-11-29: "too many words in the design", it must feel like one app): the feed is a title, two tabs, one link box and the songs. No hero headline, helper sentences or explanations; a play icon, the thumbs and a comment count carry each row; times are "3h". Keep it that way when adding to these screens.
- A track is a link; nothing is hosted or played inside Opus. The link lookup reuses `/api/works/link`. Thumb counts are real taps, one per member per track, never on your own track.
- Levels: `feedbackGiven` in `src/lib/progress.ts` = other members' tracks the member gave a thumb, 5 points each, capped at 100 tracks. Achievement names are proposed copy.
- Profile (Bogo 2026-11-28, the MySpace / blog-era spirit: the profile is where songs get heard and talked about): a member's posted songs lead the Feed section on their profile (`tracksBy`), with the same Listen, thumbs and comment count. Visible to anyone who can see the profile; rating and comments need a member. A post is always a song. Songs are still links: uploading audio to Opus is not built (storage cost and rights, ask Bogo).
- No second bar under the header on Feedback pages (Bogo dislikes the "bar under the bar" look). It is reached from the Network header menu, a button on Network and the footer. The pages check the tables exist (`feedbackReady`), so they are safe before the migration is applied.

## No blank pages, glanceable profiles (Bogo 2026-11-29)
- An empty screen shows real content, not a sentence: a quiet city feed shows the Global songs under a "Global" label; My Network with no connections shows people in the member's city from World's directory (samples labeled, real members get Connect); empty Messages offers Global chat and Find people. Never invent members or activity.
- My Network has no second bar when signed in (it repeated the page's own buttons).
- The World person card and the profile must answer "would I want to work with them?" from existing data: tagline, other specialties and genres as chips, the latest posted song with its thumbs-up count, releases, "Worked with" (confirmed credits, `madeWith`), groups. Fields live on `ProfileDetail` (`src/server/world-detail.ts`), drawn in `src/lib/world-preview.ts`. Anything empty is hidden. The card header still names the Primary Specialty only; the others are chips beneath.

## Joining, email and real people (Bogo 2026-11-24)
- Opus is a directory of real people: **nobody is public, counted or able to connect until their email is confirmed.** One account per email. Gate: `EMAIL_CONFIRM_REQUIRED` in `src/lib/features.ts` (leave `true`). Public lists and counts read `status = 'published'`, and publishing needs a confirmed email.
- Sign-up (`/sign-up`) is email + password, then straight away the 6-digit code box (`src/components/auth/ConfirmCode.astro`, `/api/auth/confirm-code`, `sendConfirmCode` in `src/server/auth.ts`). The field is `autocomplete="one-time-code"` so phones offer the code from Mail. "I'll confirm later" stays a quiet text link: they can build a profile but don't appear in World.
- Setup (`/start`) is one screen: photo, name, role, city. Confirmed members go live on save; unconfirmed ones get the code box, then one tap. Adding a first work is optional, offered on the "Your page is live" screen.
- No email service is connected yet (Resend is a hard requirement before launch). Until then no code can arrive in production; previews show the code on screen ("Preview only"), never production. `EMAIL_SENDING` in `features.ts` only picks the sign-in form's default (password while false). Sign-in remembers the last method per device (`opus.signin.method`).
- Bot check: Cloudflare Turnstile on sign-up, on only when both `TURNSTILE_SITE_KEY` (variable) and `TURNSTILE_SECRET_KEY` (secret) are set (`src/server/turnstile.ts`).
- "Show me in World" (`profiles.in_world`, migration 0017): off keeps the page and link but leaves World's directory, map and counts. The code checks the column exists (`src/server/schema.ts`), so it is safe before the migration is applied.
- A member changes their artist name in Edit profile; never a second account.
- Social links and link buttons are edited in one place, Customize page (`/account/page#links`); a profile save that sends no `links` keeps them.

## Design rules
- "Apple-inspired presentation. Opus-original interaction." Cinematic technology meets editorial minimalism.
- Premium = **consistency**: World must look and behave identically from every entry point and stay sharp when zoomed. Differentiate from Apple (e.g. Opus OC location marker, not a blue dot).
- **Dark is the default theme** for visitors with no saved choice (Bogo 2026-11-20); saved Light/Dark/System choices win. The inline script in `BaseLayout.astro` applies it before paint (no flash). Light keeps its own warm palette.
- Homepage hero is approved, **do not redesign**: headline "Your world of music." (centered, one line on desktop), sub "Make connections around the world." Buttons: "Explore World →" (primary) and "Join" (straight to registration). Hero text in the lower half; Earth never cut off; globe auto-spins, not draggable. Product tiles: one name, one value line, one primary action, one real visual demo, no redundant secondary buttons.
- World: directory always on the left (~46% panel), listing-feed cards (Zillow-like): big 3:2 photos, details beneath. **Soft corners** (Bogo 2026-11-29, supersedes sharp corners and 3px gaps): every rectangular card takes `--r-card` (10px) with 8px gaps; change the token, never one card. Desktop profiles slide out as a card to the right of the directory with the map still visible. Homepage card grid capped at 1480px.
- **Verified** badge: saturated Opus blue seal with white check. Green is only for "Open to collaborate". Verification is earned, never bought. Credits use Confirmed / Self-reported / Awaiting confirmation / Not on Opus, never "verified".
- **No dropdowns for cities, anywhere** (Bogo 2026-11-23, repeated 2026-11-24). A city is always chosen with the type-to-search box `src/components/business/PlaceSelect.astro` (city, suburb or US ZIP; `src/scripts/city-field.ts`). Never a `<select>` of cities or countries, and don't build a second picker.
- A studio's time zone comes from its city (`src/lib/place-tz.ts`, `tests/place-tz.test.ts`). The only override is a list of zone names ("Central Time"), never cities.
- Accent: restrained icy blue (#a9c7ec); sage (#9fcaa9) only for availability.
- **Charts: no pay-to-rank and no fabricated metrics.** Until real data exists it is an honest "Coming soon" preview.
- **Placeholder/sample data must be visibly labeled**, never presented as real members.
- Privacy: location is stored as city name only; professionals are counted once, separately from studios/orgs.

## Screenshots and QA (usage limits, Bogo 2026-11-19)
- Send only **one desktop (1440) and one phone (390)** screenshot per change, **light mode only**, unless Bogo asks for more.
- Prefer Sonnet; use Opus only for big builds (3D globe, World map, major architecture).
- Keep PR descriptions and replies short. Read this file rather than rediscovering the stack.
