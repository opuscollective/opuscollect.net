# World: the map

Bogo's brief, 2027-01-01: "When I zoom into Paris, I want to feel like I'm actually looking at Paris." His decision the same day: **Refined Vector (B) by default, Natural Satellite (D) as one optional view, one control between them.** PREVIEW ONLY until he has reviewed it. Providers, costs and decisions: https://claude.ai/artifact/HVYSaK9abHTRHJXY2iEHxx. To see it with people on it: `/world?people=50` on the preview.

**Do not merge PR 152 as it is.** It carries about 48 MB of picture files in `public/data/earth/`; they belong in R2 first. The one part made to travel alone is the refined street map, commit `fb58283`.

## How it works
- **One map, one style.** The switch repaints the same MapLibre style; the camera, the people and the panel never reload. Rules: `src/lib/world-looks.ts` (pure, `tests/world-looks.test.ts`). Pictures: `src/scripts/world-earth.ts`. The switch, the 3D button, the message and remembering the choice: `src/scripts/world-satellite.ts`. Styles: `src/styles/world-cinema.css`.
- **Off means off.** No source is added and nothing is asked for until the first press. On waits for this view's pictures, then crossfades in 420 ms. Off fades and then lets them go.
- **Pictures, far to near**: the bundled globe (the same with Satellite on or off), Opus's own tiles (world z2 to 6, nine cities z7 to 13), then official aerial photographs in the US, France and Japan. Where no finer picture exists the refined map takes over about 1.2 zoom levels past the finest one.
- **The choice**: `opus.world.satellite` on the device and `satellite` in the account's existing `world:<userId>` document (`/api/world-default`). No migration.
- **Down to a city** (`descend`): one ease. The turn towards the place shrinks with the height, so on screen it only ever comes closer to the middle; the lean rises and levels on the way. City to city is MapLibre's `flyTo`. Any touch takes over. Reduced motion: a short move nearby, a cut when it is far.
- **The globe is flat by zoom 10.** Past about 11 MapLibre's globe drops tiles at the edge of the screen (seen as a strip of street map under Tokyo's pictures).
- **Switch for the whole thing**: `WORLD_LOOKS_ENABLED` and `worldLooksHere` (`features.ts`): previews and local only.

## Why London and Nairobi stop sooner
Not a fault in loading. The US (USGS), France (IGN) and Japan (GSI) publish free, licensed aerial photographs of the whole country as map tiles; the UK and Kenya do not. There Satellite ends with Sentinel-2, about 10 metres a pixel, and the refined map takes over with one short line. Ways to go further, none chosen: processing and hosting open aerials where a country offers them as downloads (England's Environment Agency does for parts; terms and coverage not checked), or a paid worldwide provider.

## Rules to keep
- **No picture without a licence that allows it.** Official sources only; never copy or store a provider's tiles unless their terms say so. Credits stay visible. Only Opus's own tiles are fetched ahead.
- **Distance never reveals more about a person**, in either view. People stand on their city's public point; near the streets they leave the map and become one line.
- **Never say or hint that the pictures are live.** They are as they are: no grade, no veil.
- A slow device drops standing buildings and pixel ratio by itself, never the map.
- A city is named once.

## Later layers (not built)
Exact points for studios, venues and official Opus places that authorise one; events. They are layers over either ground and need nothing from Satellite.

## Before this can be released
1. Bogo's review.
2. Tiles in R2 on their own address (not through the Worker: `run_worker_first` makes each one a billed request). For sharp cities worldwide, the land pyramid too (estimate: 1.3 million tiles, 18 GB).
3. IGN's licence and limits confirmed in writing.
4. A real iPhone, Safari, a laptop with a graphics chip.
