# The Opus motion system

Bogo's brief, 2026-12-25: Opus should feel "intentional, responsive, continuous and creatively alive", with motion that explains and never makes anybody wait. This is the record of how that is built. Companions: `perceived-performance.md`, `interaction-standards.md`, `motion-playground.md`.

## Principles (enduring)
1. **Motion must say something.** Where a thing came from, what changed, that a press was taken. If removing it loses nothing, remove it.
2. **Frequency decides restraint.** What is pressed fifty times a day gets a surface change and about 140 ms. What happens once a year may take a second.
3. **Nobody waits for an animation.** The result is on the page first; the animation plays into it. Every one can be interrupted, reversed or ignored.
4. **Motion begins at its cause.** A menu grows from its button's corner; a page arrives from the side you moved towards.
5. **Continuity over decoration.** Scroll place, playback, unsent words, filters and open conversations survive.
6. About 80% functional, 15% expressive, 5% signature.

## Where it lives
| What | File |
|---|---|
| Timings and curves, with the range each may be tuned within | `src/lib/motion-system.ts` |
| The same as custom properties, which components read | `src/styles/tokens.css` (a test keeps both equal) |
| Rules without a page: optimistic wishes, retry pauses, digits | `src/lib/interact.ts` |
| Menus, leaving rows, pictures, drafts, busy guard, connection | `src/scripts/interact/` |
| Their styles | `src/styles/interact.css` |
| Completion moments (catalogue, profile, Session) | `src/lib/motion-language.ts`, `src/scripts/motion/` |
| The member's Motion setting | `src/lib/motion.ts`, `html[data-motion]` |

## Timings
| Token | ms | Range | For |
|---|---|---|---|
| `--m-feedback` | 80 | 60 to 100 | a press taken |
| `--m-hover`, `--m-focus` | 140 | 120 to 160 | hover, focus, release |
| `--m-icon` | 160 | 140 to 180 | an icon changing |
| `--m-toggle`, `--m-menu` | 180 | 160 to 220 | switches, menus |
| `--m-select`, `--m-fan` | 200 | 180 to 220 | the selected surface, faces |
| `--m-fold` | 220 | 200 to 240 | accordions, a row leaving |
| `--m-rail` | 240 | 200 to 250 | side bar |
| `--m-create` | 340 | 280 to 380 | Create growing out of its button, on a spring |
| `--m-create-back` | 170 | 140 to 200 | Create going back into it |
| `--m-reflow` | 250 | 220 to 280 | filtered results |
| `--m-resolve` | 260 | 200 to 350 | a picture arriving |
| `--m-sheet`, `--m-share` | 300 | 220 to 350 | sheets, one object becoming another |
| `--m-count` | 450 | 350 to 550 | digits |
| `--m-ambient` | 750 | 600 to 900 | light behind a page |

Curves: `--m-ease` standard, `--m-out` arriving, `--m-ease-in` leaving, `--m-spatial` travelling, `--m-pop` the navigation mark only, `--m-drift` ambient. Press depth: `--m-tap` .97, `--m-tap-sm` .94 for small controls.

## Rules for new work
- Use a token. A literal duration or press scale needs a reason beside it.
- Move `transform`, `opacity` and `clip-path`. Never a live blur on something that moves, never a size on a long list.
- Put the finished state in plain CSS and animate into it, so stopping at any frame is correct.
- A list that changes: `leave([rows])`, or `flip(items, change)`. The focus goes to a neighbour.
- A menu is a `<details>` with `.menu`; origin, side, arrow keys and closing are done for you (`menus.ts`).
- Something that repeats by itself stops when the page is hidden and is not used behind content.
- Reduced motion: same information, no travel. Off: simply there. `dur()` gives the right number for script.

## Avoided on purpose
Underlines that draw, cursor followers, magnetic or scrambled text, animation on every scrolled row, floating cards, bounce, forced introductions, moving gradients, invented progress, confetti, anything that blocks.

## Selection
Every row of choices has one surface that stretches to what is chosen (`src/scripts/tab-lens.ts`, `src/lib/stretch.ts`): the leading edge takes 170 ms, the other up to 90 ms longer, less over long distances. The words never move, there is no overshoot, and a second choice turns it round from where it is. A new row joins with `data-seg`. Compared with plain sliding and a glass surface in the playground: sliding loses the direction, glass costs contrast on a plain page, so glass stays for rows that stand on a picture.

## Material
Glass is for what floats and goes away, never for content and never inside itself (`src/styles/material.css`). Three weights by what a person does there: thin 86% (menus), regular 88% (bars over the page), dense 94% (panels and dialogs). Blur 24px, one highlight on the top edge, one hairline, one shadow per distance; an inner corner is the outer one less the padding. `tests/material.test.ts` works out the contrast over white and over black. No blur in the browser, reduced transparency or more contrast: the same surface, solid. Phone sheets are solid because they move with the finger.

## Objects that stay themselves
`src/scripts/interact/object.ts` and `person.ts`: a picture opens out of its thumbnail and goes back to it; the player's cover travels between the bar and the larger player; a face becomes the profile's portrait and returns on Back; the composer grows out of what was pressed. Each measures where things are at that moment, moves only transform and clip-path, can be turned round halfway, and falls back to a plain fade when either end is off the screen. Nothing is carried across a page that needs a full load (a Session's own page).

## Working, done, failed
| State | What is drawn |
|---|---|
| Pressed | at once, `:active` |
| Working | `data-busy`: the label gives way to a ring after 140 ms, so a quick answer never flashes one. The size holds. |
| Done | `inline(btn, 'Saved')` after the server has said yes: the check draws, the words return after 1.5 s |
| Failed | words beside the button; a dropped connection turns it into "Try again" |
| Uploading | `ring(host)`: a fraction only when the browser reports one, otherwise it turns and names the stage |

## The member's setting
Settings, Accessibility, Motion: System default, Full, Reduced, No motion. Kept on the device, applied before the first paint and at once when changed. Everything new follows it by using the tokens, `dur()` or `motion()`.

## The decision on each interaction (2026-12-25; Bogo gave the discretion)
**In the app:** picture to full screen, larger player, person to profile and back, drag to reorder (highlights, page links and sections, tracks), swipe to archive, faces that open, "N Mutuals" as a list, stretching selection, filter reflow on profiles, like and count, copy in place, button states, progress rings, composer growing from Create, a participant arriving in a Session.

**Refined on the way in**
- Selection: the stretch went from both edges springing to one late edge and no overshoot.
- Faces: they spread a little in place instead of opening a plate over the row.
- Reordering: a press on the grip shows Up and Down, so nobody has to drag.
- Glass: the first values looked better and failed contrast over bright artwork, so all three are more solid.
- The busy ring waits 140 ms.

**Left out, and why**
| | |
|---|---|
| Bar that bends | Charming twice. On something pressed twenty times a day it pulls the eye to the bar and away from the page. In the playground beside the sliding one; the app's bar already follows the finger and stretches. |
| Digits rolling on badges and counts that change by themselves | Movement nobody caused. A count turns only when you changed it. |
| Compacting header | It hides who you are looking at to save 50 pixels. |
| Theme opening as a circle | Decoration for a setting changed once. |
| Split flap, border light, carousel depth, before and after, dither | Remove them and nothing is less clear. |
| Glass selection on plain pages | Less contrast for no information. |
| Radial Create | Superseded by the menu. |

## Component audit
One of each, and what was folded into it: dialogs and phone sheets `dialog.sheet`; menus `.menu` in `<details>`; rows of choices `.tabs` / `data-seg` with one surface; switches `.sw`; messages `opusToast`; confirmations `confirmSheet`; progress `ring.ts` (photo, portrait and banner uploads had three versions); copy `copyWith` (nine places had their own); full-screen pictures `viewer` (two versions); order `reorder` (three versions); badges `setBadge`; people `Person`. Still separate: World's phone card, which has its own drag, and range sliders outside the player. Date and time use the device's own pickers on purpose.

## Larger work, for later
1. **Offline shell** (a service worker): the frame opens with no connection and shows what was last read. Needs care with private pages and sign-out.
2. **One player for the platform, with a queue.** Sounds pages and Apple previews still have their own.
3. **Session invitation to Session page** as one movement: needs the Session page inside the continuous app; today it is a full load, to protect the call.
4. **iPhone start-up pictures**, one per screen size.
5. **Live push** for notifications and presence instead of asking every few minutes.
