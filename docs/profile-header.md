# The profile header and the calmer shell

> The order of the header, its numbers and the tabs are replaced by `profile-blueprint.md` (2026-12-26). The banner, the picture and the shell below still stand.

Bogo, 2026-12-25 12:50 PM CT, with a mockup: study ChatGPT and Claude for principles, not to copy; "I want Opus to have the maturity of Claude, the interaction quality of ChatGPT, the material sophistication of Apple and the creative atmosphere of a world-class recording studio"; "Do not revert to the existing generic profile composition. Build an interactive preview for review before production deployment." PREVIEW ONLY until he approves.

## The header (`ProfileTop.astro`, `profile-top.css`, `src/scripts/profile-stage.ts`)
- The banner is the room the page stands in: edge to edge, under the bars, fading into the page. No solid strip above it, no line under it.
- Order: picture beside name, check and handle; Edit (or the visitor's actions) and "···" on the same line; roles; city; numbers with the availability control; biography; tabs. On phones a visitor's Connect, Message and Follow, and Cancel / Save while editing, are a row of their own.
- **Numbers**: Works, Connections, Mutuals. Follower counts stay private: they were in the mockup, and he said not to add statistics because of it.
- **Availability** is the member's own published status. The owner changes it in place; a visitor's opens Request session. It saves through the ordinary `/api/availability` and touches nothing else in it.
- **Readable on any picture**: how much of the picture shows behind the words is worked out from its measured brightness (`src/lib/profile-stage.ts`, `tests/profile-stage.test.ts`), so the name keeps 4.5:1 in both themes. More contrast or less transparency in the system settings lowers it further.
- **A tall photo on a wide screen** stands at the right at its own scale, with its own light carrying the rest, instead of being cut to a strip.
- **No banner**: a quiet light from the member's artwork or photo; with neither, the plain page.
- **Picture shape** (Bogo 2026-12-25, 2:53 PM CT, after comparing both: the rounded square "makes the profile picture resemble album artwork"): **circles for people, square or subtly rounded artwork for releases and creative assets, everywhere**. The portrait is a plain circle: "no rim" (Bogo 2026-12-25, 9:34 PM CT, after seeing the frosted one), and no border, shadow or glow. The online dot is small beside the picture at any size and sits on the circle's edge (`.st-dot`, global.css). In a Session it carries a thin red ring. A group's people are circles too.

## The shell (`look-calm.css`)
What was taken from the two references: from Claude, larger and lighter titles, space and hairlines in place of boxes, one strong thing on a screen; from ChatGPT, controls that float over content and surfaces that are felt more than seen. So: titles and headings at weight 500, grouped lists without a box, quieter quick-action tiles, lighter fields and audio card in the light theme, and the desktop side bar as glass while a picture is behind it. The glass, bars and menus are the ones in `material-system.md`.

## Trying it
`/lab/profile-top` (preview and local only): four example people and real screens; Dark or Light, Phone or Desktop, New or Before; "Use on this preview" keeps the app finish in a cookie that production ignores. Its numbers are examples.

## Checks
`scripts/qa-mobile/profile-top.mjs` (eight widths, both themes, six pages, the controls), `shell.mjs`, `d1-actions.mjs`. Chromium only. Safari, a real iPhone and the installed app are not verified.

## Open
- Facts, groups, links, sound and the people behind the numbers came from the Edit profile work: `ProfileLines.astro`, `PeopleSheet.astro`, `docs/profile-identity.md`.
