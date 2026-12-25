# Quick Actions

Brief: Bogo, 2026-12-25 ("A user who already knows what they want to accomplish should be able to initiate that action within one or two interactions"). Preview only.

## One list
`src/lib/quick-actions.ts` is the only place an action is defined: name, one line on what it does, who may use it, when it is available, and the existing page or behaviour it opens. It is pure (no page, no database), so a later Discord command can read the same list and answer with the same address. Nothing about Discord is connected yet.

- `src/server/quick-actions.ts` decides what this member may see right now, and keeps their pins (KV `qa:v1:<userId>`, removed with the account; no migration).
- `src/lib/quick-actions-html.ts` draws a row, a tile, Home's section and the Create menu. `src/scripts/quick-actions.ts` is the one press handler. Every action is a real link, so it still works without the script.
- An action that cannot work for this member is left out, never greyed out or announced.

| Action | Opens | Never skipped |
|---|---|---|
| Start session | `/sessions/new?private=1`, Invite only already chosen | Start is still a press |
| Upload sound | the file picker, then `/sounds/new` with the file in place | rights, audience, preview |
| Create post | the composer, open and focused | Post |
| Request feedback | your Sounds; the chosen one's settings with Feedback ticked | Save, and who can hear |
| Add work | `/works/add` | the role |
| Record idea | the recorder (sixteen-bit WAV, ten minutes at most), then `/sounds/new` | rights, audience, preview |
| Find collaborators | Search, People | |
| Book studio | `/studios`, when one is listed | the request itself |
| Share music | your Sounds and releases, into a post | Post |
| Edit profile | your profile in editing mode | Save |
| Create opportunity | `/opportunities/new`, when Services is on | the whole form |

A chosen or recorded file waits on the device only (`hand-off.ts`, 30 minutes), is never uploaded until the member publishes, and is dropped at sign-out.

## Where they are
- **Home, desktop**: top of the right column, above Creatives to follow. Three looks: `?actions=a` (2 by 2, the default and the recommendation), `b` (list), `c` (coloured icons). `/lab/actions` compares them for each discipline. Neither exists on production.
- **Create**: the circle grows into the menu with every action, pinned first.
- **Phones**: a round plus beside the tab bar (foot of the side bar on tablets) opens one bottom sheet, two across.
- **Cmd+K / Ctrl+K**: actions stand above search results in the search that already existed. On a Mac, Ctrl+K stays with the text field.
- **Customize**: pin up to four, drag or arrow keys or Move up and down, Restore defaults. Saves by itself; a failed save says so. No pins hides the section on Home.

## Presses to begin, from Home
Measured by `scripts/qa-actions/count.mjs` against the build before this work.

| Task | Desktop before | Pinned | Create | Phone before | Phone plus |
|---|---|---|---|---|---|
| Start a private session | 4 | 1 | 2 | 4 | 2 |
| Upload a sound (file picker open) | 4 | 1 | 2 | 4 | 2 |
| Create post | 1 | 1 | 2 | 1 | 2 (the pencil on Home is still 1) |
| Request feedback | 5 | 2 | 3 | 5 | 3 |
| Add work | 2 | 1 | 2 | 3 | 2 |
| Record idea | not possible | 1 | 2 | not possible | 2 |
| Find collaborators | 2 | 1 | 2 | 2 | 2 |
| Book studio | 2 | 1 | 2 | 2 | 2 |
| Share music | 2 | 1 | 2 | 2 | 2 |
| Edit profile | 3 | 1 | 2 | 2 | 2 |

"Pinned" was measured for the four pinned by default; for the others it is one press fewer than Create. Request feedback includes choosing which Sound.

## Checks
`scripts/qa-actions/verify.mjs` (67, half a minute), `tests/quick-actions.test.ts`. Local Chromium only, with a simulated microphone. Not verified: Safari, a real iPhone (the file picker, recording, the plus beside the bar), the deployed preview.

## Before production
- `Permissions-Policy` changes from no microphone to `microphone=(self)` (`middleware.ts`), for Record idea. It needs the independent review.
- Create's look comes from the identity preview (`nav-lab.ts`); it moves with PR 120.
