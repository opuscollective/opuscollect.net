# The side bar: proportions and feel (2027-01-01)

Desktop (961px and up). PREVIEW ONLY: nothing here is in production until Bogo says so.

## Decided (Bogo 2027-01-01)
"Proceed with Direction D as the foundation, incorporating some of the confidence and spaciousness of Direction C." Width, selected state and badges from D; icons, type and Create from C; spacing between the two.

| | Value | Why |
|---|---|---|
| Width | 240 | D. The larger names still fit with a count beside "Notifications" |
| Row, and the gap between | 50, 6 | Between D (48, 3) and C (54, 7) |
| Name | 16.5 at 520, 620 where you are | C |
| Icon, stroke, distance to the name | 24, 1.65, 14.5 | C |
| Create | 56, one step brighter | C |
| Places to Messages | 22 wider than a row gap | C's distance, no line and no heading |
| Member's row | 58, picture 36 | Grows with the rows |

- Material: a faint light at the top of the bar and a one pixel edge. No blur: nothing passes behind the bar, so blur would cost and show nothing.
- Names beside the closed bar stand on a raised surface and arrive 4px from their icon; the next one is there at once.
- Short windows: rows give way first. Nothing scrolls from 600px tall, with or without a Session running, or at 520 without one.

## The top of the bar: the monogram alone
**Now, Bogo 2027-01-01, 5:18 PM PT:** "Let's just go to just a logo. No more like words, just a logo up there." The same mark in the same place, open and closed (`RAIL_BRAND = 'mark'`), so turning the bar leaves it still. What follows is how it got there.

**Before that, 5:04 PM PT:** "Update the expanded sidebar branding to display OPUS alone. Remove the OC monogram beside the expanded wordmark for now." The long-term symbol is being reconsidered; the closed bar keeps the monogram until there is a new one. The name starts on the icons' left edge, and opening or closing fades one into the other. What follows is how it got there.

Bogo 2027-01-01: "Proceed with the official OC monogram alongside “Opus” as the proposed expanded sidebar branding" (private preview; production waits for the release). Since 3:58 PM PT the same day it reads OPUS in capitals, his pick "A" (Signature: 19.5px, 600, .1em), through `RAIL_BRAND = 'opus'` in `site.ts`. Closed, the bar shows the monogram alone. Nothing else changed name: the entrance, sign-in, emails and legal pages keep OPUS COLLECTIVE.

## The Messages list
Rows 80 (were 76), pictures 54 (were 52), names 16 at 560 and 640 when unread, previews 14.5, the time on the name's line and the dot on the message's line. Selected is the bar's own surface (8% of the text colour), hover is half of it. Pictures stop at 54 because every pixel comes out of the preview text. The Online row and the red live marks are unchanged.

The rest of this file is the comparison he chose from.

## What was wrong
Measured at 1440 by 900. Seven 42px rows with 1px between them, 14.5px names at weight 400 beside 1.5px icons: the bar read one size smaller and a weight lighter than the page next to it. Create ended about 445px down a 900px window, so the cluster looked pinned to the top.

The empty space under Create is not the fault. It separates what you use from who you are, and filling it would make the bar compete with the page. Right-sized rows take back about 70px of it; the rest stays.

## The four
| | A before | B refined | C spacious | D recommended |
|---|---|---|---|---|
| Width | 220 | 228 | 264 | 240 |
| Row, and the gap between | 42, 1 | 44, 2 | 54, 7 | 48, 3 |
| Name | 14.5 at 400 / 520 | 15 at 450 / 560 | 16.5 at 520 / 620 | 15.5 at 500 / 600 |
| Icon, stroke | 20, 1.5 | 21, 1.55 | 24, 1.65 | 22, 1.6 |
| Create | 44 | 46 | 56 | 52 |
| Space between the two groups | 13 | 16 | 24 | 18 |
| Create ends, at 900 tall (read off the screenshots) | about 445 | about 470 | about 590 | about 515 |

- **B** is correct and timid: next to A it is hard to say what changed.
- **C** is the brief's own starting numbers. It is confident alone and too loud beside Messages and World: 44px less page, rows louder than conversation names, and the closed bar already scrolls a few pixels at 1366 by 650.
- **D** takes the presence from weight and row height, not from size. The whole bar costs 20px, and it fits down to 520px tall (560 with a Session running, tested at 1100 wide).
- No section names, dividers or boxes: the one wider gap between places and Messages does that work. Create is larger and a step brighter but stays charcoal, as decided 2026-12-25.
- Short windows: `--rail-row` gives way first; at 640px and under the quiet space closes up and the member's row is pinned to the bottom, so it is always reachable.

Numbers are `bSize`, `bStroke`, `bFs`, `bW`, `bWOn`, `bRow`, `bGap`, `bWidth`, `bSel` in `PICK` (`src/lib/look.ts`) and the `--bar-*` variables at the top of the desktop block in `look-rail.css`.

## Motion
- **Turning** (`turnNow` in `AppRail.astro`): everything is laid out once; the bar is held open and covered from its right edge with `clip-path`, the page glides with `transform`. A second press starts from what is on screen. It used to animate `width`.
- **Going somewhere**: the press is painted before the new page is put in (`soft-nav.ts`, one frame). The page arrives in 200ms and its parts within 245ms (`global.css`); it was 420 and 620.
- A press shows in the frame it lands; the next tooltip is there at once while names are being read.

## Measured
Headless Chromium on a shared machine with no GPU, same fixtures, A against D. Work and durations compare well; frame rates here say nothing about a real display.

| | A | D |
|---|---|---|
| Click to next paint, moving between places | 24 to 32 ms | 24 to 32 ms |
| Same, processor slowed four times | 72 to 88 ms at worst | 72 to 88 ms at worst |
| Click to everything at rest | 650 to 690 ms | 305 to 315 ms |
| Layouts while turning, after the first frames (Home / profile) | 8.5 / 23 | 2.3 / 0.5 |
| Paints while turning, after the first frames (Home / profile) | 18 / 50 | 3.3 / 2.5 |
| First frame of a turn: style (Home / profile) | about 32 / 18 ms | about 32 / 18 ms |

The last row is the remaining cost: changing the bar's width on `<html>` restyles the page once. It is over one 60 Hz frame on this machine and was not improved.

**Judged by eye, not measured:** which of the four feels right, hover softness. **Not verified:** Safari, a real high refresh display, a trackpad, low power mode.

Checked: twelve window sizes from 2560 by 1440 down to 1000 wide and 440 tall (zoom levels are the same thing to the page), open and closed, with and without a Session running; keyboard; repeated and interrupted presses; resizing and leaving in the middle of a turn; motion off.
