# The Motion Playground

`/lab/interactions`, on preview and local builds only (`SITE_ENV`; production answers 404, no index). Made for a phone first.

**Use it.** Pick an interaction, press Replay, or use the thing itself. Minimal, Native, Expressive and **Opus** (recommended, and what the app now uses) are the four starting points. Adjust holds duration, intensity, bounce, hover, press, distance, blur, shadow, stagger, spring strength, damping, stretch, magnification, glass opacity, glass intensity and easing, plus speed, comparison (without motion beside with, or all four together), size and theme. "This effect" switches off the one on show. Hide controls (H) leaves the stage alone; R replays. Everything is in the address, so a link is a setting; Copy settings gives the values as text. Save as mine keeps one set on the device.

**In the app or not.** Every entry says which: "In the app" is real behaviour, "Playground only" is not used, "Experiment" is there to be judged, not recommended. Which and why: `opus-motion-system.md`, "The decision on each interaction".

**Native** (`native.ts`) holds the addendum's demonstrations: selection that stretches (beside plain sliding and glass), the bar that bends (beside sliding), frosted glass over pictures, Create to composer, picture to full screen, button states with a failure, progress ring, like, copy, why a button can't be pressed, switches, people you both know.

**The bending bar** (`src/lib/bend.ts`, tested): the five targets never move, only the drawing does. It bends after 8 pixels of sideways movement, so a tap is a tap; letting go chooses once; pulling 72 pixels away, Escape or the system taking the touch chooses nothing. Reduced motion: it slides.

**How it works.** `stage.astro` is one demonstration on its own page, wearing the chosen look and the product's own components; the playground shows it in one, two or four frames and sends settings by message (same origin only). A setting becomes the same custom properties the product reads (`labVars` in `src/lib/motion-lab.ts`), so what is judged is what would ship. The stage asks no API and stores nothing. People, numbers and recordings are examples.

**Adding one.** A line in `DEMOS` and a function of the same id in `native.ts`, `everyday.ts` or `signature.ts`: it draws into the box it is given and returns `play`. Use `k.go`, `k.flip` and `k.ms('token')` so every control applies. Then `scripts/qa-interact/lab.mjs`.
