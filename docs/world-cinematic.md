# World: the city map

Bogo, 2027-01-01, 6:47 PM CT: "I've decided to discontinue satellite imagery entirely from the interactive city map. The refined vector experience is the direction I want to establish permanently." And: "The geography provides context, while the people and opportunities give it purpose."

This replaces his decision of 5:03 PM the same day (vector with a Satellite switch). Satellite, its pictures, its providers and its preference are deleted. Do not bring them back: no switch, no aerial photographs, no second style. The Earth from space stays as it was.

PREVIEW until released together with, or after, the January 3 candidate (PR 151), which it stands on. He asked for production once it meets the standard.

## How it works
- **One map.** MapLibre with OpenFreeMap's streets. `src/scripts/world-map.ts` draws it, `src/lib/world-city.ts` holds the numbers (light, buildings, shadows, heights; `tests/world-city.test.ts`), `src/styles/world-cinema.css` the controls, `--map-*` in `tokens.css` the colours of each theme.
- **From space** the bundled Earth is the picture (NASA, with the sun where it really is). It fades into the street map by zoom 3.5.
- **Buildings** rise between zoom 13.8 and 15. Three height classes cast flat shadows to the south-east that grow with the height; roofs are lit, sides fall away. Flat view shows the same shadows with no height. Shadows are ordinary fills moved a few pixels, so they cost almost nothing beside real ones.
- **The ground under the streets** is water far out and land close in. The coarse country outlines must never decide a shoreline near a city: half of Manhattan stood in blue.
- **Down to a city** (`descend`): one ease. The turn towards the place shrinks with the height, so on screen it only comes closer to the middle; the lean rises and levels on the way. City to city is MapLibre's `flyTo`. Any touch takes over. Reduced motion: a short move nearby, a cut when it is far.
- **The globe is flat by zoom 10.** Past about 11 MapLibre's globe drops tiles at the edge of the screen.
- **2D / 3D** (`.wtilt`) appears near a city. North stays up.
- **Nothing stands on anything else.** The city's card looks for room above its city, then under it, then beside it (`seat`), and keeps off Search this area, 2D / 3D, the zoom buttons and the credits. The people line stands clear of the credits.

## What makes it start quickly
- The map's code, the outlines and the Earth are asked for while the directory is still loading (`warmWorldMap`), and the map is ready when its style is, not when the tile service has answered.
- At most four street tiles of the destination are fetched during a flight; none with data saver or on 2G.
- Drawn at no more than two pixels to a point. A device that stays slow loses standing buildings and some sharpness by itself, never the map.

## Measured, before and after
This computer, the built site, no graphics chip, median of three loads of the page with example people. Before = Satellite in the build and switched off. Real devices are faster; compare the pairs, not the numbers.

| | Map ready, before | after | People on it, before | after |
|---|---|---|---|---|
| Desktop, worldwide | 2.8 s | 2.3 s | 3.7 s | 4.1 s |
| Desktop, Birmingham | 3.6 s | 2.0 s | 5.5 s | 3.0 s |
| Phone, worldwide | 1.8 s | 1.4 s | 2.7 s | 2.3 s |
| Phone, Birmingham | 2.4 s | 1.3 s | 3.3 s | 2.3 s |

- Satellite switched on used to add 34 requests and 556 KB on desktop, 46 and 728 KB on a phone. Now none.
- The built site is 58 MB instead of 118, and 2,277 files instead of 7,367. Scripts are about the same (505 KB against 509).
- Phone flight from space to New York: a frame every 0.10 s against 0.21. On desktop flying and standing buildings up are no faster here, and a little slower at times (about 0.09 s a frame against 0.07 in 3D): the shadows cost that much without a graphics chip.

## Rules to keep
- **Distance never reveals more about a person.** People stand on their city's public point; near the streets they leave the map and become one line ("New York · 6 creatives"). An exact point is only for a public studio, venue or Opus place that authorised it.
- People, Sessions, studios and the landmark are the strongest things on the map. Buildings and roads stay quiet in both themes.
- Credits stay visible (OpenFreeMap, OpenMapTiles, OpenStreetMap).

## Checks
`node scripts/qa-world/city-map.mjs` (six sizes, both themes: overlaps, 2D / 3D, no picture provider asked), `scope.mjs`, `privacy.mjs`, `tests/world-city.test.ts`, `tests/map-vector.test.ts`. Chromium without a graphics chip only. Not verified: Safari, a real iPhone, a laptop with a graphics chip.

## Releasing
Squash-merge: the branch's history still holds the 48 MB of deleted pictures, and a squash keeps them out of `main`. No migration, no storage, no paid service, no key.
