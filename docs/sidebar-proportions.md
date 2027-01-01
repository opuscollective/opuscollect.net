# The side bar: proportions and feel (2027-01-01)

Preview only until Bogo picks. Desktop (961px and up); phones were reviewed and not changed.

## What was wrong
Measured at 1440 by 900. Seven 42px rows with 1px between them, 14.5px names at weight 400 beside 1.5px icons: the bar read one size smaller and a weight lighter than the page next to it (Home's names and actions are 15 to 16px at 500). Places ended at 382px of 900, so the cluster looked pinned to the top.

The empty space under Create is not the fault. It separates what you use from who you are, and filling it would make the bar compete with the page. Right-sized rows take back about 65px of it; the rest stays.

## The four
| | A today | B refined | C spacious | D recommended |
|---|---|---|---|---|
| Width | 220 | 228 | 264 | 240 |
| Row, and the gap between | 42, 1 | 44, 2 | 54, 7 | 48, 3 |
| Name | 14.5 at 400 / 520 | 15 at 450 / 560 | 16.5 at 520 / 620 | 15.5 at 500 / 600 |
| Icon, stroke | 20, 1.5 | 21, 1.55 | 24, 1.65 | 22, 1.6 |
| Create | 44 | 46 | 56 | 52 |
| Space between the two groups | 13 | 16 | 24 | 18 |
| Places end, at 900 tall | 382 | 404 | 506 | 439 |

- **B** is correct and timid: next to A it is hard to say what changed.
- **C** is the brief's own starting numbers. It is confident alone and too loud beside Messages and World: 44px less page, rows louder than conversation names, and at 1366 by 650 with a Session running it no longer fits without scrolling.
- **D** takes the presence from weight and row height, not from size. Names match the page's own, the whole bar costs 20px, and it fits down to 520px tall.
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
| Same, processor slowed four times | 56 to 88 ms | 56 to 88 ms |
| Click to everything at rest | 650 to 690 ms | 305 to 315 ms |
| Layouts while turning, after the first frames (profile) | 23 | 0.5 |
| Paints while turning, after the first frames (profile) | 50 | 2.5 |
| First frame of a turn: style and layout (Home / profile) | 34 / 19 ms | 34 / 19 ms |

The last row is the remaining cost: changing the bar's width on `<html>` restyles the page once. It is over one 60 Hz frame on this machine and was not improved.

**Judged by eye, not measured:** which of the four feels right, hover softness. **Not verified:** Safari, a real high refresh display, a trackpad, low power mode.

Checked: twelve window sizes from 1000 by 700 to 2560 by 1440 (zoom levels are the same thing to the page), open and closed, with and without a Session running; keyboard; repeated and interrupted presses; resizing and leaving in the middle of a turn; motion off.

## The comparison
On previews a switch stands at the bottom right (`src/server/bar-compare.ts`, `src/styles/lab/bar-compare.css`, cookie `opus_bar`). When one is chosen: delete both files, their lines in `wear-look.ts`, and the older turn in `AppRail.astro`.
