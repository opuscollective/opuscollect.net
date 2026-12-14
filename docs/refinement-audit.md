# Opus refinement audit (2026-12-08)

Read from the code at `claude/project-thread-v9xvye` and from the running app (dark and light, 1440 and 390, a new member with no works). Short on purpose.

## 1. Active sections and what works

| Area | Where | Works today |
|---|---|---|
| Visitor site | `/`, `/about`, `/works`, `/studios`, `/events`, `/legal` | Earth hero, Just joined strip, product pages |
| Joining | `/sign-up`, `/sign-in`, `/start`, forgot / reset, Continue with Discord | Email code (shown on screen on previews only; no email service yet), password, Discord when keys are set |
| World | `/world`, `/world/<city>`, `/musicians`, `/studios`, `/clans` | Rail + panel + map, search any city, shelves by specialty, filters, radius, slide-out card with previews, Live pins |
| Sessions | World panel, `/sessions/new`, `/sessions/<id>` | Remote now / later, in person from a studio, invites, requests, host approval, lock, In the call, end / cancel, session posts |
| Profiles | `/<handle>`, `/<handle>/links`, `/account/profile`, `/account/page`, `/account/photos` | The `op` profile, backed specialties, photos, share, view as visitor |
| Works | `/works/add`, `/works/mine`, `/r/<id>`, `/works/explore` | Search or paste, roles, claim a credit, 30-second previews |
| Network and Messages | `/network`, Messages panel | Requests, Wave, DMs, groups, Global, unread counts, block and report |
| Studios and Business | `/studios/<handle>`, `/business/*`, `/bookings/<id>`, `/account/bookings` | Listing, services, hours, request-to-book. No payments |
| Groups | `/c/<handle>`, `/clans/*` | Pages, invites, management |
| Music | `/music`, `/party/*` | Listening parties (synced playback) |
| Home and settings | `/account/world`, `/account`, `/account/discord`, `/world/cities` | Eight tiles, status note, theme, motion |
| Events, Future | `/events*`, `/future` | Working; status ambiguous, see 5 |

## 2. Intentionally off or deferred
Happening, Opus Score, paid hiring (flags in `src/lib/features.ts`); Feed and Feedback (pages only); Charts, Airplay, Venues (honest "coming soon" pages); levels and achievements (dormant code); native voice rooms and Demos (other branches, not in this chain); Community / Join / Summit (retired by Bogo, still present).

## 3. Design-system findings
- **Three button systems** (`.btn-app`, `.px-btn`, `.ds-btn`) plus `Button.astro`, with four heights (36 to 54), three hover behaviours (one turned the button blue) and per-page size overrides. One marketing variant was Apple blue.
- **Type**: 262 distinct `font-size` values; weight 300 on 54 rules, including app page titles, against "no thin type". Page kickers were monospace, which Bogo rejected with Geist.
- **Page titles**: `.app__title` on 30 pages but re-weighted per page (300, 500), plus ten one-off title classes.
- **Corners**: 30+ literal radii; `product.css` still said "sharp corners, 6px" after the soft-corner decision.
- **Colour**: light theme grays carried a cool cast; `product.css` kept a cream band and warm whites from before black and white; 140 distinct hex colours in the code.
- **Focus rings**: six different outlines (accent, white, two hard-coded blues), some offset 2px, some 4px.
- **Widths**: about 30 different max-widths for the same four or five jobs.
- **States**: one dashed-box empty state in `product.css`; most features draw their own; loading has no shared shape.
- **Sheets**: `world.css` is 110 KB with several "styles at the end" override layers; `[handle].astro` carries 56 KB of styles, a large part for superseded layouts (`.lp`, `.mp__head`); `legacy.css` is 70 KB for three retired pages.

## 4. Shell findings
- Phones stacked three bars for members in World (top bar, World sub-bar, tab bar).
- The phone menu for members showed the visitor navigation plus three account links, while the desktop More had a different, fuller list.
- Rail lit nothing on Network, Works, Studio tools or Cities, so a member there had no "you are here".
- Footer and Network linked to Feedback, and Network had a Feed button, although Feed is off the bar.

## 5. Found, not changed (for the next milestones or Bogo)
- **M2 World / Sessions**: quiet-city state shows one line and a lone circle; the city card covers the map's centre on small laptops; `world.css` override layers need folding into their rules; session start row uses an accent-blue selected border.
- **M3 Profiles / Works**: remove the superseded `.lp` / `.mp` rules; a profile with an unknown specialty id returns a 500 (`[handle].astro` reads `.label` of undefined); "Your page is live" card keeps a colour glow; My Works empty state shows three blank boxes.
- **M4 Network**: sample people are square tiles with initials (people are circles, never initials); Network has its own tab and pill styles.
- **M5**: Events links to the retired Summit and Community pages; `/legal` is a placeholder and Privacy and Terms both go to it; sign-up's large tile buttons; Business forms are denser than the rest; remove `legacy.css` with its three pages.
- **M6**: literal radii, sizes and colours across feature sheets to move onto tokens; Ask Opus is not reachable from the phone menu.
- **Decisions for Bogo**: are Events and Future active (they are Home tiles) or deferred (the 12-08 brief lists Future)? Should About and Works keep their colour wash now that Opus is black and white? Headline weight on visitor pages: thin on the hero, bold on About / Works / Studios.

## 6. Milestone 2, World and Sessions (2026-12-08)
Found on a local build with six members (active city, quiet city, host, invited, asked, accepted), dark and light, 1440 and 390:
- A quiet city was one circle and "See everyone as a list". Nothing to do next.
- Sessions were large picture cards with an empty picture; live and upcoming looked the same apart from a pill; "My sessions" left out invitations and pending requests; Connect Discord was a blurple button the same size as Start a session.
- The session page: initials for people, request rows that overlapped on phones, "0 / 6 in" as the only word on who is there, no line telling someone who asked what happens next, "Also on my feed" although Feed is off, no way back to Sessions.
- The map: remote sessions pinned at invented spots, stacked on the city card and the Live pin; the city card's title clipped when the numbers wrapped.
- Type and colour: thin hello and card titles, a tinted blank face, a colour per city on drawn banners, three hard-coded Live reds.

Changed: all of the above (see CLAUDE.md Part 1 and "Refinement milestone 2"). Build clean, 134 tests pass.

Not changed, for later:
- `world.css` override layers (about 100 KB). Fold on the preview, where the map can be judged.
- Light theme map colours (`--map-*`) and the entrance sheet could not be judged locally: the sandbox cannot load map tiles.
- Nothing in Discord was exercised (no keys locally): Join the call, Lock, In the call, the Lobby.
- **M3 handoff (Profiles and Works)**: the World slide-out card (`world-preview.ts`, `.pv__*`) still has its own buttons (`.pv__btn`, `.wp__btn`) and should move to `.btn-app` with the profile; `imageHtml` in `src/lib/world.ts` still takes initials as a label; the session page's people circles and the song page's credit circles should become one shared "person circle" with the profile's Works with; remove `.lp` / `.mp` rules; the unknown-specialty 500; "Your page is live" glow; My Works' three blank boxes. Local QA recipe: `/tmp` scripts are gone, but the steps are in project memory (`opus-refinement-phase`).

## 7. Milestone 3, Profiles and Works (2026-12-09)
Found on a local build with six members (an artist with five releases and credits, a producer with sixteen credits, a photographer, an engineer with no photo and one credit, a multi-specialty creative with a long name, a brand-new member), visitor, signed-in visitor and owner, dark and light, 1440 and 390:
- The portrait was small beside a very large name and did not line up with it; a member with no photo lost the left column, so the name and the sections started on different edges. On phones the portrait was a small box at the left.
- Collection had no lead unless a Featured work was picked, so most pages opened on an even grid with titles in tracked caps. A missing cover was a blue or green gradient chosen from the handle (invented colour).
- "Works with" listed names that were not links, with no word on what the person did. "Made with 1 person" showed a letter for a face.
- Five different drawings of a person: profile, song page, session page, the made-with faces, mutual connections; two of them used initials.
- The same song appeared twice under Credited on when a member had both added it from search and added themselves on the artist's page.
- Visitors got a second navigation bar (World, Connections, Messages) on the profile that duplicated the header and covered the foot of the page on phones.
- A profile whose specialty key is not in the catalogue returned a 500 (confirmed: 500 before, 200 after).
- 290 style rules in `[handle].astro` matched nothing.
- World's card and filters had their own two button styles; initials on listing images; a blue glow on the two "Your page is live" cards; three blank boxes on an empty My Works.

Changed: see CLAUDE.md Part 1 (Profiles, Works, Person) and "Refinement milestone 3". Build clean, 138 tests pass.

Not changed, for later:
- **M4 Network and Messages**: initials are still drawn in Messages and group chat (`messages.ts`, `group-chat.ts`); move them to `facePic` from `src/lib/person.ts`. Network's sample tiles. Session notifications (invites, requests to join, approvals) belong here.
- **M5**: the blue and peach glow on sign-in and sign-up (`signin.css`, `sign-up.astro`); the work editor (`/works/<id>`) and Customize page (`/account/page`) were not redesigned, only checked; `/works/add` could not be exercised against the song catalogues locally.
- World's person tile (`.wt--person`) keeps its own markup because the map and list scripts depend on it; it follows the same rules (circle, photo, else artwork, else the mark).
- World stylesheet consolidation and map-specific visual QA are still open (Bogo 2026-12-09: not to be considered resolved). The Discord-dependent session lifecycle must be tested on a preview with keys before launch.
