# Opus Sound Library exploration (2026-12-15)

Concept pages only. Nothing in this folder is imported, built or deployed by the app (it sits outside `src/` and `public/`).
Bogo's brief: evolve Demos into Sounds (the Opus Sound Library), Discover as universal search, two navigation options.

Serve the folder over http (`python3 -m http.server`) and open `index.html`. Screens: `#discover`, `#sounds`, `#sound-<id>`,
`#upload`, `#library`, `#collection-<id>`, `#profile`. The preview bar switches device, theme and navigation option
(A Unified Discover, B Sounds tab). Search parsing in `app.js` is real and deterministic; audio is synthesised in `audio.js`
and its waveforms are measured from those samples.

Everything is illustrative. People other than the founder are invented; their pictures are the Unsplash stock photographs
credited in `public/images/placeholders/SOURCES.md`. Nothing in the app changed and there is no migration.
The architecture recommendation is a Claude Doc linked from the project thread.
