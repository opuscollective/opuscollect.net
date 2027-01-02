# Home, and mobile first

Bogo, 2027-01-01: Opus "needs to feel like an application somebody would download from the App Store and use every day."
The same evening he chose **D, Connection Driven, with refinements** and asked for it as "genuine working Opus components" in
an isolated preview. The earlier playgrounds (`/lab/home`, `/lab/connect`) are deleted: there is one direction.

## Home, in order
Connections, For You / Following, then under them whoever waits for an answer, Live now, and posts. On a computer a right
column holds quick creation, Continue, People to meet and the quiet doors. On phones creation is the plus alone (and the
pencil at the top left, for a post); Continue stands in the feed, and people, sounds and offers come after posts 3, 6 and 9.

| Part | Status | Where |
|---|---|---|
| Connections row | Existing; "You" says Hosting | `OnlineRow.astro`, `online.ts` |
| For You / Following | Existing; each keeps its own place | `feed.ts` |
| Live now | Existing data, new arrangement: one wide, a pair, a lead and a row; never an upload, never a count bar | `live-row.ts` |
| Posts, audio, player | Existing | `feed-html.ts`, `PlayerDock.astro` |
| Connection request on Home | New door to the existing request | `home-around.ts` |
| Continue | New. Sessions, shared and unfinished Sounds from the database; what was half heard, a draft, a held recording from this device only | `pickContinue`, `resume.ts` |
| Quick creation | Existing actions, new place | `quick-actions.ts` |
| People to meet, Looking for someone, Opportunities | Existing ranking (`discover()`), loaded after Home | `/api/home/around` |
| Person sheet and profile preview | New, replaces the Connections card everywhere a face carries `data-person` or `data-on-person` | `person-card.ts`, `person-sheet.ts` |
| Listening together, video posts | Future | `docs/social-phases-2-3.md` |

## Rules
- **Nothing below the first feed may hold Home up.** `/api/home/around` is asked for after the page; each part fails alone.
- **One person sheet.** A new place that shows a person gives the element `data-person` (handle) or `data-on-person`; never a
  second card. What it may say is decided in `src/server/person-card.ts`, never in the browser.
- One filled action, by what is true: `actsFor` and `sessionAct`. Following is never part of connecting, and accepting follows nobody.
- A connection is never recommended; somebody asked stays asked; nobody is offered twice in a visit.
- What this device remembers (`opus.last.`, `opus.cont.`) is never sent and is cleared at sign-out (`legal/privacy.astro`).
- `visibility` set from script over a stylesheet's `hidden` must be `visible`, not empty: empty gives it back to the sheet.

## Speed (local build, median of five, one member; phone = processor slowed four times)
| | Before | After |
|---|---|---|
| Page answered, computer / phone | 55 / 52 ms | 41 / 35 ms |
| Largest paint, computer / phone | 372 / 560 ms | 372 / 396 ms |
| Blocked time, phone | 154 ms | 66 ms |
| Layout shift, computer / phone | 0 / 0 | 0.003 / 0 |
| Requests, phone | 108 (431 KB) | 120 (458 KB) |

## Checks
`scripts/qa-home/journey.mjs` (24, two accounts; `PHONE=1` for the phone), `scripts/qa-journeys/create-together.mjs` (three
accounts, simulated Discord), `tests/person-card.test.ts`, `tests/home-around.test.ts`.
No migration. Before production: an independent privacy review of `person-card.ts` and `home-around.ts`.

## Audit, ranked (local Chromium, emulated phones)
47 screens at 390x844, 320x568 and 844x390: no sideways overflow, no script errors, layout shift 0 except World (0.044).

Small and worth doing for the first cohort:
1. Targets under 44px: World section links (28 high), Search's Connect (32), a comment's Reply (28), Your Opus tabs (36), Sounds types (36).
2. One World field and one on New sound are under 16px, which makes an iPhone zoom in when they are touched.
3. World to Sessions answers after about 475 ms on a slowed processor (other tabs: 40 to 56 ms).
4. A new member's Home puts the first post at about 585.

Later, with the chosen direction:
1. Home: header, people, quick actions and tabs stand before the first post; Create exists in up to four places.
2. Deep pages spend about 110px on an empty bar and then a title; the title can stand in the bar.
3. World: nine type sizes, 69 pieces of text under 12px, 2.3 MB of script.
4. Connected accounts, Invite, My Works, Discord and Services look abandoned when empty.
5. Connections mixes a text link, a button, tabs and boxed cards at the top.

Right already: Back returns to the same place, the lit tab goes to the top, pinch zoom is allowed, scrolling held 60 frames a second in this test, sign-in and the entrance fit one screen.

## Not verified
Safari, a real iPhone, the installed app, the keyboard on a device, sound with the screen locked, swipe back.
