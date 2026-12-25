# Opus visual identity (C chosen 2026-12-25)

Status: **preview only. Bogo chose C, Atmospheric Black, in his own version (Geist, his values), on 2026-12-25; the side bar is being settled before the global system.** The rest of this record is from before the choice. Bogo's brief asked for a visual refinement of the app that exists, four directions compared on real screens, a fifth that combines what works, and a playground to judge them in. Nothing here is locked until he picks. Architecture and features are unchanged.

- Playground: `/lab/identity` (preview and local builds; production answers 404 or the sign-in page).
- Wear a look across the real app on a preview: playground, More, "Use across the preview" (cookie `opus_look`).
- Recommendation at the time: E, Opus Synthesis (not chosen).

## The side bar pass (2026-12-25)

`/lab/sidebar`: three bars on the same page look, on Home, Messages, Profile and Sessions, open and collapsed, dark and light. "Full size" opens one alone with no controls (keys 1, 2, 3 change the bar and B collapses it). The look comes from `?c=`, else the newest C saved in that browser, else `PICK`.

| | A Integrated | B Soft Graphite | C Opus Signature |
|---|---|---|---|
| Bar against the page | 1.02 : 1 | 1.06 : 1 | 1.04 : 1 |
| Icons | 24 | 24.5 | 26 |
| Row, width | 42, 244 | 44, 256 | 44, 252 |
| Names, current | 430, 550 | 440, 550 | 450, 560 |
| Names on the bar | 10.2 : 1 | 10.5 : 1 | 11.5 : 1 |
| Mark | 32 | 32 | 36 |
| Create | a row with a raised disc | centred pill | raised, on the icon and name axes |

Shared: icons are sized and placed one by one so they look equal; the collapse control is a drawing of the bar; the account row and More are one surface and the menu lines up with it; counts are quiet. Collapsed, B and C keep the control under the mark and A shows it on hover. Recommendation: C.

Checked in local Chromium only: 48 combinations (three bars, four screens, open and collapsed, two themes) for contrast, weights, the lit place and overflow, also at 1100 wide and 620 tall. Not checked: Safari, a real iPhone, a screen reader.

## Principles (his words, permanent)

Content creates color. Hierarchy creates clarity. Depth creates atmosphere. Motion communicates continuity. Familiarity reduces friction. Simplicity is a feature. Consistency creates trust. Creative identity stays central. Restraint creates longevity. Comfort matters: the test is eight hours inside.

## What the audit found

| Found | Done |
| --- | --- |
| About 40 underline rules on hover, active tabs and controls | Removed from shared code; see "Underlines" |
| Tabs drawn five ways, some moving their neighbours when chosen | One tab surface (`tab-lens.ts`, `--tab-*`), 44px targets, stable labels |
| Boundaries made with lines first | Looks step in tone first, highlight second, shadow last, line only where needed |
| A Session shared in a message looked like any link card | One invitation with every state (`src/lib/session-invite.ts`) |
| Words over bright artwork could fall to about 3 to 1 | In looks, artwork is held to a depth words can stand on; measured below |
| Selected filters as loud as the main button | In looks, white is only for the one main action |
| Short post times sat under the "···" on phones; "Not now"-type actions looked like main ones | Fixed in shared code (`feed.css`, `.btn-app--quiet`) |

## Directions

| | Canvas (dark) | Idea | Tabs | Invitation | Artwork light |
| --- | --- | --- | --- | --- | --- |
| A Obsidian | `#0a0a0a` | Today's black, refined | soft | card | 30% |
| B Soft Graphite | `#191919` | Lighter, warmer, softest type | quiet | in the bubble | 24% |
| C Atmospheric Black | `#121214` | His hexes, a trace of cool | in a track | card | 30% |
| D Studio | `#0a0a0b` | Chrome disappears, artwork lights the room | quiet | atmospheric | 86% |
| **E Opus Synthesis** | `#111112` | Soft black without the blue, exact type, lit by the music | soft | atmospheric | 60% |

E takes B's comfort (softer weights, a quiet Create), C's depth, D's artwork light, and stays neutral. The visual review ranked it first, then D, C, B, A, today. The product review put E over C **narrowly**: on a phone the dark directions are close, and tone alone does not separate them. What does: how far artwork lights things, the tabs, the invitation, the weight of type.

Light is designed separately, not inverted: soft whites, white only on raised things, a deeper Live red (`#b92b30`).

## Tokens

`src/lib/look.ts` is the only list: groups Color, Type, Shape, Material, Motion, Treatment. `PRESETS` holds the five sets, `lookVars` turns one into `--lk-*`, `src/styles/look.css` gives those to the app's own tokens and components. The playground's "Copy tokens" exports any look, resolved, as JSON.

Material layers: 0 canvas, 1 side bar, 2 surface, 3 elevated (menus, cards, composer), 4 hover and selected, 5 floating (phone bar, player). Blur only on 5, with an opaque fallback.

Type in E: display name 38 / 590, page title 27 / 560, section 19 / 560, navigation 15.5 / 420 (current 520), body and messages 15.5 to 16 / 400, buttons 15 / 520. System, Inter, Geist and native stacks can be compared; **the system font is recommended** (sharpest on Apple devices, nothing to download, his earlier pick).

## Motion

Press 90ms, hover 140, selection 200, menus 180, dialogs 230, sheets 260, side bar 250, change of screen 240, artwork light 700 (D 850). One curve, `cubic-bezier(.2,.8,.2,1)`; it never overshoots. Nothing pulses for as long as it is on screen. Every length follows the Motion setting and the system's reduced motion.

## Session invitation

States: Live (Join), open to requests (Ask to join), Joining, already in (Open Session), asked (Waiting for <host>), Not this time, Room is locked, Full, coming up, Private, connection failure (Try again), Ended, Invitation expired, and not open to you (no title, host, people or count). Rules: the action is one the server would accept; something with nothing to press is not drawn as a button; the card is built per viewer on every read (`dm-refs.ts`), so sharing opens nothing. "Joining" and "failed" exist as states but **are shown only in the playground**: the real card is still a link to the Session.

## Underlines

A control, name or navigation item is never underlined. What replaced them: colour, a surface, weight, or a chevron on "See all". A link inside a sentence keeps its underline. `tests/no-underlines.test.ts` lists the allowed selectors and fails on a new one. Left for the profile thread, which owns those files: `[handle].astro` and `account/profile.astro`.

## Checks (2026-12-24, local Chromium only)

- **Contrast measured on rendered pixels**: Home with music playing and every visible invitation, C, D, E, dark and light at 390: nothing under 4.5 to 1. Token pairs for all five directions are tested in `tests/look.test.ts`.
- **Sizes**: E on eight screens at 14 sizes (320 to 1920): no sideways scroll, no script error. Playground also at 320, 375 and phone landscape.
- **Real app wearing E**: 13 signed-in routes at 390 and 1440.
- **Rules**: `qa-messages` 63, `qa-online` 41, unit tests 464, all pass.
- **Production mode**: playground, frame, stylesheet and example pictures all send a visitor to sign-in; the cookie does nothing.
- **Performance**, phone size, 4x slowed processor, scrolling Home with music: every direction, and today's app, held 60 frames a second (95th percentile 16.7 to 16.8ms). Style work in two seconds of scrolling: today 177ms, A to E 103 to 124ms. Three blurred surfaces in each. A look is 18.8 KB uncompressed. One run, headless, no real GPU: good for comparing directions, not for promising a phone.
- **Reduced transparency, more contrast, forced colours, reduced motion** have rules; forced colours was read, not seen on Windows.

**Not verified:** Safari or any WebKit, a real iPhone (blur, touch, keyboard), a screen reader, the deployed preview, World's street map.

Six independent reviews (visual, interaction, mobile, accessibility, engineering, product) inspected without editing; about 30 findings, fixed in one pass. Known and left: example data and comparison fonts are in the build's static files, reachable by hashed name, not secret and never loaded by a product page.

## What reaches production if this is merged without choosing a look

Shared fixes only: underlines, one tab surface, "See all" chevrons, larger touch targets, the invitation's states and wording, the quiet button, switches in high contrast. Colour, type, materials and motion stay as today.

## When a direction is chosen

1. Move the preset's values into `tokens.css` (both themes) and the surviving rules of `look.css` beside their components.
2. Delete `look.css`, `look-preview.ts`, `/lab/identity`, `src/components/lab/identity`, the lab fonts and the cookie branch in `worker.ts`.
3. Run the checks above, then on a real iPhone (`docs/mobile-device-checklist.md`), then ask for production.
