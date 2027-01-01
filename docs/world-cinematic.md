# World: the cinematic map

Bogo's brief, 2027-01-01: "When I zoom into Paris, I want to feel like I'm actually looking at Paris." PREVIEW ONLY. Recommendation, providers, costs and decisions: https://claude.ai/artifact/HVYSaK9abHTRHJXY2iEHxx. Comparison page: `/lab/world` (preview and local only).

**Do not merge PR 152 as it is.** It carries about 48 MB of picture files in `public/data/earth/`; they belong in R2 first. The one part made to travel alone is the refined street map, commit `fb58283`.

## How it works
- **One map, one style.** Opus, Satellite and Standard repaint the same MapLibre style; the camera, the people and the panel never reload. Rules: `src/lib/world-looks.ts` (pure, `tests/world-looks.test.ts`). Drawing: `src/scripts/world-earth.ts`. The control: `src/scripts/world-appearance.ts`. Styles: `src/styles/world-cinema.css`.
- **Pictures, far to near**: the bundled globe, then Opus's own tiles (world z2 to 6, nine cities z7 to 13), then official aerial photographs from z13 in the US, France and Japan. Where no finer picture exists the street map with standing buildings takes over about 1.2 zoom levels past the finest picture, so a picture is never stretched until it is mud.
- **The refined street map** (`src/lib/map-vector.ts`) is under everything and is the fallback for everything.
- **Own tiles** are cut from ESA WorldCover's Sentinel-2 2021 composite (CC BY 4.0): `scripts/gen-earth/README.md`.
- **Switch**: `WORLD_LOOKS_ENABLED = false` and `worldLooksHere` (`features.ts`): previews and local only.

## Rules to keep
- **No picture without a licence that allows it.** Official sources only; never copy or store a provider's tiles unless their terms say so. Credits stay visible.
- **Distance never reveals more about a person.** People stand on their city's public point; from neighbourhood distance they leave the map and become one line. Never a marker on a building for a person.
- **Never say or hint that the pictures are live.**
- Elevation is asked for only by looks that draw relief (`fetchAhead`), and no deeper than z8 (z12 for the 3D ground direction). It was 2 to 4 MB a flight before.
- A slow device drops relief, then buildings and pixel ratio, by itself. Data saver starts on Standard. Reduced motion never flies.
- Names on the map make room for people (`listings-room`), and a city is named once.

## Before this can be released
1. Bogo's approval of the direction.
2. Tiles in R2 on their own address (not through the Worker: `run_worker_first` makes each one a billed request), and the land pyramid built (estimate: 1.3 million tiles, 18 GB).
3. IGN's licence and limits confirmed in writing.
4. A real iPhone, Safari, a laptop with a graphics chip.

## Proposed, not built
Day and night as a labelled simulation, exact points for studios that authorise one, street-sharp pictures worldwide (paid), photorealistic 3D.
