# Route status (2026-12-14, branch demo/surfaces)

Checked against a local `wrangler dev` (SITE_ENV=preview, private early access ON). Signed out means a visitor with no session; signed in is a member with a published profile; admin where it differs.
While Opus is private every address except the open list (`src/lib/private-access.ts`) answers a visitor with `302 /sign-in?next=...`, so only the entrance, sign-in, sign-up, password pages, verify-email, invitations and legal answer `200` signed out.

"Nav" is whether a member reaches it from the rail, More, the drawer, Home or a page link (crawl of 135 internal links from 32 pages, desktop and phone: no target other than 200 or a redirect that ends in 200; the one 404 is `/bogo`, a founder profile that exists only in production, linked from About).

## Summary

| State | Count | Routes |
|---|---|---|
| Complete | 72 | everything not listed below (103 files under src/pages minus 3 non-page endpoints: /media, calendar feed, /business/switch) |
| Redirect | 19 | `/world/happening`,  `/home`, `/me`, `/m/<h>`, `/music`, `/music/<id>`, `/works`, `/projects`, `/account/connections` (to /network), `/collective`, `/community`, `/summit`, `/join`, `/releases`, `/directory`, `/organizations`, `/future`, `/feedback`, `/feedback/<id>` |
| Deferred, one calm state | 4 | `/charts`, `/airplay`, `/venues`, `/verified` (`NotOpen.astro`: what it is, Not open yet, one real next step; noindex; not in any navigation) |
| Reachable and working, needs a decision | 5 files | `/party` family (listening parties are linked from release pages and World), `/musicians` (a World category address World itself pushes) |
| Broken | 0 | |
| Inconsistent | 3 | `/works` keeps a product sub-bar for members (stacked bars rule), `/party` index is on the old kicker layout, About links `/bogo` |

## Table

| Route | Nav | State | Signed out | Signed in | Notes |
|---|---|---|---|---|---|
| `/` | yes | complete | 200 (entrance) | 302 /discover | public homepage kept behind `PRIVATE_EARLY_ACCESS` |
| `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/verify-email` | yes | complete | 200 | 302 /account (sign-in/up) | |
| `/invite/<code>` | link | complete | 200 | 302 /world | |
| `/legal`, `/legal/privacy`, `/legal/terms`, `/legal/content` | footer, More | complete | 200 | 200 | |
| `/about` | More, footer | complete | 302 sign-in | 200 | |
| `/404` page | n/a | complete | 302 sign-in | 404 | on the design system (AuthFrame); no canonical |
| `/account` (Settings) | More, drawer | complete | 302 | 200 | all rows lead somewhere; mail, presence, theme switches persist |
| `/account/world` (Home) | rail | complete | 302 | 200 | |
| `/account/profile`, `/account/photos`, `/account/page`, `/account/availability` | Settings, profile | complete | 302 | 200 (photos, page: 302 /start without a profile) | |
| `/account/bookings` | Settings, More | complete | 302 | 200 | stacked product bar removed for members |
| `/account/discord`, `/account/invite`, `/account/help` | Settings | complete | 302 | 200 | invite: admin 302 /account/access |
| `/account/access`, `/account/moderation` | Settings, admins only | complete | 302 | non-admin 302 /account; admin 200 | |
| `/account/connections` | none | redirect | 302 | 301 /network | another agent is replacing it |
| `/home`, `/me`, `/m/<h>` | none | redirect | 302 | 302/301 | |
| `/world`, `/world/cities`, `/world/<city>` | rail | complete | 302 | 200 | |
| `/world/happening` | none | deferred, redirect | 302 | 302 /world | |
| `/discover`, `/sounds`, `/sounds/new`, `/sounds/<id>` (`/demos*` redirect after the access check) | rail | complete | 302 | 200 | |
| `/network` | tab | complete | 302 | 200 | |
| `/sessions/new`, `/sessions/requests`, `/sessions/<id>` | World | complete | 302 | 200 / 200 / 404 unknown | |
| `/works`, `/works/mine`, `/works/explore`, `/works/add`, `/works/<id>` | More, Home | complete | 302 | `/works` 302 /works/mine | |
| `/r/<id>`, `/[handle]`, `/[handle]/links` | links | complete | 302 | 200 | unknown handle 404 |
| `/studios`, `/studios/<handle>` | World, Home | complete | 302 | 200 | draft studio 404 for everyone but its owner |
| `/business` and `/business/{studio,services,hours,bookings,customers}` | More, Home | complete | 302 | 200; a member with no studio is sent to /business | `/business/switch` 302 |
| `/bookings/<id>` | notification, email | complete | 302 | owner of the booking 200; others 404 | the studio's owner manages from /business/bookings and sees 404 here |
| `/events`, `/events/new`, `/events/mine`, `/events/<id>`, `/events/<id>/edit` | Home tile | complete | 302 | 200; edit by a non-organizer redirects to the event; unknown 404 | |
| `/clans`, `/clans/mine`, `/clans/new`, `/clans/invite/<t>`, `/clans/join/<t>`, `/c/<handle>` | Home tile | complete | 302 | 200; unknown group 404 | joining is by invite link only |
| `/services`, `/services/mine`, `/services/new`, `/services/payouts`, `/services/<id>`, `/opportunities/*`, `/projects/*` | drawer when live | complete | 302 | 200 / 302 / 404 | payments are off |
| `/start` | onboarding | complete | 302 | 200 | |
| `/charts`, `/airplay`, `/venues`, `/verified` | none | deferred | 302 | 200 (Not open yet) | was a long "coming soon" page |
| `/collective`, `/community`, `/summit`, `/join`, `/releases`, `/directory`, `/organizations`, `/music`, `/music/<id>`, `/projects` | none | redirect | 302 | 301 (About, About, Events, Sign up, Explore Works, World people, Groups, Works, Work, Services) | |
| `/future`, `/feedback`, `/feedback/<id>` | none | redirect | 302 | 302 (Events, or My Events; Discover) | data and code kept in git history |
| `/musicians` | World's address | complete | 302 | 200 | World pushes it for the people filter; left as is |
| `/party`, `/party/new`, `/party/<id>`, `/party/<id>/manage` | release pages, World | working | 302 | 200 / 200 / 404 | brief lists it as deferred; see report |

## Metadata
Every page goes through `BaseLayout`: one `<title>`, description, canonical, `og:title/description/image/url`, `twitter:card/title/description/image`, `robots` only when noindex. Checked 19 page types: no duplicate or missing tags. Canonical had a trailing slash on prerendered pages (`/world/` while `/world` is served); it is now the path without one. The 404 page has no canonical. Indexing rules are unchanged.
