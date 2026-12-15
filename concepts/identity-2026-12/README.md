# Opus visual identity exploration, round 1 (2026-12-15)

Concept pages only. Nothing in this folder is imported, built or deployed by the app (it sits outside `src/` and `public/`).
Bogo's brief: four directions for what makes Opus recognisable without its logo, starting with Home.

- `a-timeless.html` — Home as an index: type and hairlines only.
- `b-atmospheric.html` — Home as a film still of the member's own world.
- `c-global.html` — Home as the member's position on the Earth.
- `d-opus.html` — Home opens on the work: the Line, the opus number, silver. The recommendation.

Open a file directly in a browser; `?t=dark` for dark. Shots: `/mnt/project-files/identity-2026-12-15/`.

Content is illustrative and labelled on every screen. The member shown is the founder (his own photographs and artwork).
The other people are invented; their pictures are the Unsplash stock photographs already credited in
`public/images/placeholders/SOURCES.md`. The globe's land dots come from the NASA-derived water mask in `public/images/earth/`.

## Round 2 (2026-12-15): Home and Discover architecture

Bogo held all four directions and asked for function first. `r2/` has three Home compositions and one Discover,
written by `r2/build.py` from shared fragments (`python3 build.py` inside `r2/`), styled by `r2/v2.css`.
Kept from round 1: the Line (now a quiet strip at the foot), silver on the play control, artwork light, black and white.
No opus numbers. Serve the folder over http to see the OC mark (a CSS mask does not load from `file://`).
