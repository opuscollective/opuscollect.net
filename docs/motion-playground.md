# The Motion Playground

`/lab/interactions`, on preview and local builds only (`SITE_ENV`; production answers 404, no index). Made for a phone first.

**Use it.** Pick an interaction, press Replay, or use the thing itself. Minimal, Native, Expressive and **Opus** (recommended, and what the app now uses) are the four starting points. Adjust holds duration, intensity, spring, hover, press, distance, blur, shadow, stagger and easing, plus speed, comparison (without motion beside with, or all four together), size and theme. "This effect" switches off the one on show. Hide controls (H) leaves the stage alone; R replays. Everything is in the address, so a link is a setting; Copy settings gives the values as text. Save as mine keeps one set on the device.

**In the app or not.** Every entry says which: "In the app" is real behaviour, "Playground only" is a proposal awaiting Bogo, "Experiment" is there to be judged, not recommended.

**Playground only:** code entry, the unread count that turns one digit, the calmer Session invitation, faces that open, the player that opens from its bar, a list becoming a profile, drag to reorder, swipe to archive, rolling counts, a compacting header, the theme circle, filter reflow. **Experiments:** split flap, light on an edge, carousel depth, before and after, dither. Not built from the brief: particle portrait, spotlight reveal, infinite zoom, a World prototype.

**How it works.** `stage.astro` is one demonstration on its own page, wearing the chosen look and the product's own components; the playground shows it in one, two or four frames and sends settings by message (same origin only). A setting becomes the same custom properties the product reads (`labVars` in `src/lib/motion-lab.ts`), so what is judged is what would ship. The stage asks no API and stores nothing. People, numbers and recordings are examples.

**Adding one.** A line in `DEMOS` and a function of the same id in `everyday.ts` or `signature.ts`: it draws into the box it is given and returns `play`. Use `k.go`, `k.flip` and `k.ms('token')` so every control applies. Then `scripts/qa-interact/lab.mjs`.
