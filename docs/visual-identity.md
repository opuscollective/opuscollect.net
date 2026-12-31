# Opus visual identity (C chosen 2026-12-25)

Status: **preview only. Bogo chose C, Atmospheric Black, in his own version (Geist, his values), on 2026-12-25; the side bar is being settled before the global system.** The rest of this record is from before the choice. Bogo's brief asked for a visual refinement of the app that exists, four directions compared on real screens, a fifth that combines what works, and a playground to judge them in. Nothing here is locked until he picks. Architecture and features are unchanged.

- Playground: `/lab/identity` (preview and local builds; production answers 404 or the sign-in page).
- Wear a look across the real app on a preview: playground, More, "Use across the preview" (cookie `opus_look`).
- Recommendation at the time: E, Opus Synthesis (not chosen).

## The side bar pass (2026-12-25, superseded by the last section: B was chosen)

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

## On production since the release of 2026-12-25

Every page wears the chosen look (`LOOK_ENABLED` in `features.ts`; sheet at `/look.css`). The section below describes the site with that switch off.

## What is left with the look switched off

Shared fixes only: underlines, one tab surface, "See all" chevrons, larger touch targets, the invitation's states and wording, the quiet button, switches in high contrast. Colour, type, materials and motion stay as today.

## When a direction is chosen

1. Move the preset's values into `tokens.css` (both themes) and the surviving rules of `look.css` beside their components.
2. Delete `look.css`, `wear-look.ts`, `look-sheet.ts`, `pages/look.css.ts`, `/lab/identity`, `src/components/lab/identity`, the lab fonts and the cookie branch in `worker.ts`.
3. Run the checks above, then on a real iPhone (`docs/mobile-device-checklist.md`), then ask for production.

## Side bar: icons, type and Create (2026-12-25)

Bogo chose **Atmospheric Black for the app and Soft Graphite for the side bar**, with the centred Create. `/lab/sidebar` now compares the details; every other bar is gone. Preview and local only.

**Audit of the old icons**: 23px boxes with 1.75px lines beside 15.5px names (icons louder than words); Sounds and Sessions close to one idea; mixed corners (square note, round bubble); a globe with too many crossings at that size.

**Four families** (`src/data/lab/nav-icons.ts`; same box, colour and on-screen line, each glyph fitted by eye): Native (drawn for this), Phosphor, Iconoir (both MIT, licences in `src/data/lab/licenses`), Opus (drawn from the mark: soft shoulders, its narrow counter as World's meridian and Home's door, Sessions as a room around a sound).

**Defaults**: Opus icons, 20px, 1.5px; the app's typeface (Geist), 14.5px at 430, the current place 530; rows 42px, 13px between icon and name; bar 240px, 72px closed; counts are plain numbers, a dot when closed (white for Messages, grey for the rest); the account row has no surface until used. Instrument Sans (OFL) is the fourth typeface.

**Create**: `Smart` opens a menu under the button when the bar is open and the fan when it is closed. Measured from the button to the nearest edge of each action (first version): open bar, menu 94px on average, fan 146; closed bar, menu 75, fan 94. So the fan is identity, not speed, and only where it costs little. Rows come from the existing Create menu, pressed through it. "Upload to Library" is Upload sound (the Library is the member's Sounds), so it is not listed twice.

**Two independent reviews**, neither told which was preferred. Visual: Opus icons first, then Native, Phosphor, Iconoir; Geist first. Interaction: menu for the open bar, fan acceptable closed. Fixed from them: places no longer move when the bar closes; Create no lighter than the current place; quieter dots; Home, Sounds, Sessions and Connections redrawn; even, flatter fan that opens from the middle and never bunches while closing; a press outside the fan only closes it; no doubled fan on quick reopening; Down Arrow and first letters. Not taken: a bar darker than the page (Soft Graphite is his choice), a lighter mark (brand).

**Checked** in local Chromium: 163 checks (five window sizes, open and closed, every way of opening, keyboard, focus, double click, reduced motion, contrast: names 11 to 1, quietest text 4.9). Not verified: Safari, a real device, a screen reader. "System" was seen only as this machine's fallback, not as San Francisco.

## Side bar direction and colour (Bogo 2026-12-25, 01:26Z; replaces the icon, type and fan notes above where they differ)

**Decided by him**: C Atmospheric Black, Soft Graphite bar, Phosphor, about 220px, 12px icon to name, white names, account surface at the foot, circular Create, red unread badges, Connections out of the bar. His exact playground numbers have not arrived; `PICK` in `look.ts` holds the ones he wrote.

**Create** is one circle. It grows upward into the menu, the plus turns into the close mark in the same place, and it folds back; it can be reversed midway. The fan stays in the playground code only. (Since 2026-12-31 Create is the menu of five in `docs/quick-actions.md`; the fan and its playground controls are gone.)

**Badges**: `setBadge` (`src/lib/badge.ts`). `--c-alert` is `#e22e2c`, a step deeper than his two reds so white numbers reach 4.5:1.

**Colour, six ways** (`tHue`): A mono, B glyph, C tile, D tint, E active, F opus. **Bogo chose A, Monochrome, on 2026-12-25 03:31Z**; the rest are kept for reference. F (then my recommendation): calm coloured lines at rest; the current place becomes its app icon. Refined from his palette: Sessions is rose and Messages is teal, because coral and mint read as live red and online green. "Your starting colours" restores his.

**Independent critique** (stills only): E, A, F, B, D, C. It would ship E, because F joins two systems and the World and Sounds drawings change when selected ("Same as the family" avoids that). Fixed from it: the two colours above, badges covering the icons on the narrow bar and the phone header, a Home tile that looked disabled, rows appearing over the Create circle too early, broken portraits on the example World screen. Kept: the account surface on the narrow bar (his request).

**Checks**, local Chromium only: 494 tests, `scripts/qa-messages/actions.mjs` 59, every place reached on the signed-in app at 1440, 1100, 1920, 820 and 390, unread 0, 1, 9, 10, 99+, both themes, Create by keyboard and pointer. Not verified: Safari, a real iPhone, a screen reader, the deployed preview.
