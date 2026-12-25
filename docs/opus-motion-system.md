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
| `--m-rail` | 240 | 200 to 250 | side bar and Create |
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
