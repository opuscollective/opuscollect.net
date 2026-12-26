# Sessions, a place of its own

Bogo's brief, 2026-12-26: Sessions becomes "a dedicated destination within Opus with its own identity, atmosphere and functionality"; "opening an Xbox party menu and seeing what your friends are doing, elevated through Opus's own premium creative identity"; "without manufacturing activity". Preview only until he approves. No migration.

## Where things are
| What | File |
| --- | --- |
| The page (`/sessions`, `?tab=upcoming`, `?tab=past`) | `src/pages/sessions/index.astro`, `src/styles/sessions-home.css` |
| Order, sections, filters, actions (pure, `tests/sessions-home.test.ts`) | `src/lib/sessions-home.ts` |
| Markup, shared by page, script and playground | `src/lib/sessions-home-html.ts` |
| What one member may be sent | `src/server/sessions-home.ts`, `GET /api/sessions/home` |
| Behaviour | `src/scripts/sessions-home.ts` |
| Playground, example people only | `/lab/sessions-home?d=rooms\|party\|rows&s=<state>&t=dark\|light` |

`/world?show=sessions` leads to `/sessions` (Worker, and World itself for a page already open). World keeps its Live pins, the live bar and the pop-up. `/sessions` loads no map.

## Live
One room stands in front, lit by its host's picture: the one you are in, else an invitation, else the first live one. The rest follow in this order, each Session once: Invitations, Your connections, People you may know, Across Opus. An empty section is not drawn. Filters appear from five rooms up, and only those that would change the list. Free seats are drawn in the front room only, two at most, and never on a locked one. With nobody live the page shows the member's own place, who is online, what they have next, and Start Session.

An action is always one the server accepts: Return, Join, Ask to join, Asked, or none on a full or locked room.

## Upcoming
Invitations, then the member's days, then public ones. A place in another zone shows its own time first and "your time" beside it. A day in the strip narrows the list; an empty day opens the start screen on that day. "Add to your calendar" is the private feed, which now carries Sessions hosted or joined, with their end and never the address. Half an hour before, the host and everyone in it get one notification, unless the Session was made less than an hour ahead.

## Past
Only Sessions the member hosted or was in: people, day, about how long, place, a Sound they may still hear. Never spots or a way in. **Start again** opens the ordinary start screen with the name and its people standing first, none chosen; nobody hears anything until the member picks them and starts. Someone who wasn't in it gets the ordinary start screen.

## Who is told what
- A private Session reaches its host, the people in it and the people invited, and nobody else in any form.
- A listing names its host. Anyone else is named only as their own setting allows (`activityFor`); the count stays true.
- Blocked either way, ended access or unconfirmed: not listed. Still in a Session together: the person is not named.
- The block list can't be read: nothing is sent. The settings can't be read: nobody else is named.
- Mutual counts follow the host's own audience for Connections. This was fixed at the source (`mutualCounts`), so Search and suggestions follow it too; before, they read an older switch.

## Chosen here, for Bogo to confirm
Rooms as the direction; the front room; the section names; filters from five rooms; two free seats; the reminder and its half hour; "Made with" on Past.

## Checks
`scripts/qa-sessions/verify-home.mjs` (who is sent what, old address, calendar, reminder), `scripts/qa-soft/pages.mjs`. Local Chromium and a simulated Discord only. Not verified: Safari, a real iPhone, real Discord.
Known: with many Sessions, a member's own list stops at 20 ahead.
