# Opus Glass: the material system

Built 2026-12-25 for Bogo's brief ("Reintroduce liquid glass and frosted materials where they serve a meaningful purpose"; "expensive, mature, atmospheric, exclusive and effortless"; "Do not indiscriminately apply glass to everything"). Preview only until he approves. Compare the strengths at `/lab/glass` (preview and local only).

## Surfaces
| Surface | What it is | Where |
| --- | --- | --- |
| Ground | matte black (`#0b0b0d`) or near white, still | the page |
| Light | the page's own artwork, already soft | behind the first screen: profile, release, sound, Home, an audio post |
| Pane (`--pane`, `--pane-2`) | a thin sheet of light with a hairline at its top edge, no blur | groups, fields, quiet buttons, tab tracks. Replaces the flat grey fills |
| Liquid (`.glass--liquid`) | thinnest glass, icons and a line or two of words | tab bar, plus, top controls, player, Session in progress, desktop side bar |
| Frosted (`.glass`) | a menu, read in a glance | menus, popovers, Create |
| Deep frost (`.glass--dense`) | something is read or written on it | sheets, dialogs, side panels, toasts |

## Rules
- Glass floats. Never on content, a card, a row or a control that scrolls with the page.
- One blurred layer per floating object, never one inside another. The tab bar's glass is its own `::before`, because the Session bar stands on it and glass inside glass sees only its parent.
- What is behind is blurred, coloured up, then dimmed, so the pane stays thin and words stay readable. `tests/material.test.ts` proves every weight, strength and theme over pure white and pure black.
- A phone sheet is solid while it moves and frosted once it rests (`.is-rest`, `ui.ts`).
- Artwork light is a 32 pixel picture made once (`src/scripts/ambient.ts`), never a live `filter: blur`.
- Solid where asked or needed: reduced transparency, more contrast, forced colours, no blur in the browser. Safari before 18 gets a thicker pane.
- Colour still comes only from artwork, people and the few meaning colours. No glow, no thick border, no gradient drawn for its own sake.

## Strengths
`data-glass` on `<html>`: `clear`, `balanced` (worn, recommended), `deep`. Values are at the top of `src/styles/material.css`. "Wear it" on `/lab/glass` sets the cookie `opus_glass`, which production ignores.

## What was making an iPhone stutter (worked out from the code, not measured on one)
1. Safari's toolbars change the window's height as you scroll; the bar's lens was re-placed each time. It now changes only with the bar's own size.
2. Several live 44px blurs were in the page (audio posts, Home, the profile, the featured release). They are pictures now.
3. A page change took a picture of the whole page while glass stood over it, and slid the page. Phones now change page with a 150ms fade.

## Not verified
Safari on any device, a real iPhone, the installed app, older phones. Chromium emulation only.
