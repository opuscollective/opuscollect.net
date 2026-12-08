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
