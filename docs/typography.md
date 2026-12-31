# Typography: the audit, the three directions and the standard

Bogo, 2026-12-31: "our typography is slightly too thin"; "Do not indiscriminately bold everything." Preview only until he approves. Compare it at `/lab/type` (previews and local only).

## Can Geist do this?
Yes. Geist is loaded as one variable file with every weight from 100 to 900, and it was present on every screen checked. The thin look came from the weights chosen, not from the typeface: page titles and section headings stood at 500, "Enter Opus" at 340, reading and typed text at 400. A new typeface is not needed. Not checked: Safari and a real iPhone, which draw type slightly differently.

## What the audit found (computed styles in Chromium, phone and desktop, dark and light)
- Titles, headings and names were one or two steps lighter than the text around them needed.
- The source held about 240 different font sizes, many of them half pixels, and hundreds of weights typed as numbers in feature files. The same job (a name, a button) had a different weight on different screens.
- Secondary grey passed contrast but was faint beside thin type. Both greys are one step stronger now.
- Wordmark: unchanged, Space Grotesk 500.

## The roles
Every weight is a role, set once in `src/lib/look.ts` (`TYPE_LOOKS`) and read by the styles. A feature file names the role and never types a number.

| Role | A Current | B Refined | C Confident | Recommended |
| --- | --- | --- | --- | --- |
| Page title | 500 | 600 | 650 | **640** |
| Profile name | 620 | 610 | 660 | **640** |
| Sign-in heading | 340 | 550 | 600 | **580** |
| Heading | 580 | 600 | 640 | **610** |
| Section heading | 500 | 600 | 640 | **600** |
| Names in lists and posts | 520 | 550 | 600 | **570** |
| Buttons | 530 | 550 | 600 | **570** |
| Tab, resting / chosen | 530 / 530 | 500 / 580 | 540 / 620 | **520 / 600** |
| Navigation, resting / current | 400 / 520 | 480 / 600 | 520 / 640 | **500 / 600** |
| Body and posts | 400 | 410 | 430 | **420** |
| Text being typed | 400 | 450 | 470 | **460** |

## Recommendation: between B and C
B alone still leaves the profile name and the page title quiet on a phone. C is right for those two, but at 600 every button and name competes with the title. The recommended set takes its titles from C and its reading text, names and buttons from just above B, so one thing on each screen is clearly strongest.

## Checks
`scripts/qa-type/audit.mjs` reads the computed type on every main screen; `shoot.mjs` takes the comparison.
