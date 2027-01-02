# Create and Quick Actions

## Create (+), 2026-12-31 (PREVIEW ONLY until Bogo approves)
His words: "when someone presses +, they are bringing something into existence"; "The Create menu should remain predictable regardless of personalization"; "we cannot allow every new feature to become another permanent button."

- **Five, the same for everyone, in this order**: Start session, Record idea, Upload sound, Create post, Add work (`CREATE` in `src/lib/quick-actions.ts`). Pins never change it. An action that cannot work on this build or device is left out; one step away, a row says which step.
- **One menu for every screen**: `#create-menu` (`QuickSheet.astro`), opened by `[data-create]` (the side bar's circle, the phone's plus). Behaviour `src/scripts/create-menu.ts`, look `src/styles/create.css`, glass `.glass`. It is only as wide as its longest word. No title, lines or descriptions.
- **Where it stands**: open side bar, in the empty part under the button, so the page stays uncovered; closed side bar, World, tablets and short windows, beside the bar; phones, above the plus on its edge. A bottom sheet was weighed for phones and not used: five rows need a quarter of the screen, they are nearer the thumb, and the page stays in view.
- **The button never leaves**: the plus turns into the close mark. It opens on the press; press, slide and let go also works. Opening is a spring of 340 ms (`--m-create`) that passes its place by about 2%; closing 170 ms (`--m-create-back`). Turning round midway starts from where it is.
- **A stagger was built and dropped**: compared frame by frame, names were still grey at 120 ms where without it they could be read.
- **Away**: Escape, Tab, a choice, the button, or a press outside, which does nothing else to the page (places in the bar stay live).

| Left Create | Its home |
|---|---|
| Find collaborators | Search (Explore), People |
| Request feedback | the post composer; the Sound's own menu; the profile's Library |
| Share music | the larger player (Share); Your library and the profile's Library (Share as a post, public Sounds only); the composer |
| Create opportunity | Opportunities, in Services |
| Edit profile | the profile, Settings |
| Book studio | Studios, World, Search |
| Customize | Settings, Quick actions; Edit on Home |

All of them can still be pinned on Home and found with Cmd+K. The wider navigation audit is a separate document for Bogo; nothing in it is applied.

# Quick Actions

Brief: Bogo, 2026-12-25 ("A user who already knows what they want to accomplish should be able to initiate that action within one or two interactions"). Preview only.

## One list
`src/lib/quick-actions.ts` is the only place an action is defined: name, one line on what it does, who may use it, when it is available, and the existing page or behaviour it opens. It is pure (no page, no database), so a later Discord command can read the same list and answer with the same address. Nothing about Discord is connected yet.

- `src/server/quick-actions.ts` decides what this member may see right now, and keeps their pins (KV `qa:v1:<userId>`, removed with the account; no migration).
- `src/lib/quick-actions-html.ts` draws a row, Home's section and Create's rows. `src/scripts/quick-actions.ts` is the one press handler. Every action is a real link, so it still works without the script.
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
- **Home, desktop**: top of the right column, above Creatives to follow. Two by two, monochrome (Bogo 2026-12-25, by card: "A, two by two"). The list and the coloured icons that were compared are gone.
- **Home, phones and tablets** (2026-12-31): one line of the same pins that swipes, ending in the way to change them.
- **Cmd+K / Ctrl+K**: actions stand above search results in the search that already existed. On a Mac, Ctrl+K stays with the text field.
- **Customize**: pin up to four, drag or arrow keys or Move up and down, Restore defaults. Saves by itself; a failed save says so. No pins hides the section on Home.

## Presses to begin, from Home
Measured on 2026-12-25 by `scripts/qa-actions/count.mjs` against the build before this work, when Create still held every action. Since 2026-12-31 the Create and Phone plus columns are true for its five only.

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
`scripts/qa-actions/verify.mjs` (109, half a minute), `tests/quick-actions.test.ts`. Local Chromium only, with a simulated microphone. Not verified: Safari, a real iPhone (the file picker, recording, the plus beside the bar), the deployed preview.

## Before production
- `Permissions-Policy` changes from no microphone to `microphone=(self)` (`middleware.ts`), for Record idea. It needs the independent review.
