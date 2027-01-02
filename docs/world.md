# World

Bogo, 2027-01-01: "Opus is global by default and local by choice."

## How it behaves
| | Worldwide | A city |
| --- | --- | --- |
| Header | World, and one line of real numbers | the way back to World, the city, its region and country, its time, its Opus Population |
| List | Recently joined, then people by what they do, then studios | the city's people and studios, then Rest of World |
| Search | everybody | this city, with one press to search everywhere |

- **Scope and camera are separate.** The list changes when a city is chosen, when World is pressed, or on "Search this area". Moving the map by hand changes nothing else. Pointing at a card never moves the map.
- **Where World opens** (`src/lib/world-scope.ts`, `/api/world-default`, KV `world:<userId>`): worldwide, your city, last explored, or a city you chose. Worldwide stores nothing. "Last explored" stays on the device and is cleared at sign-out. It applies only to a plain arrival at `/world`, never to a link or to Back.
- **Back** restores the scope, view, camera, lists and an open card, for that tab only.
- **Small and large**: a handful of people is one group; rows by specialty begin when there are enough. Rows are capped and "See all" opens the full list.

## Privacy
- A person is drawn on the public point of the city they show. There is no point of their own, at any zoom. Region only, hidden, or kept to connections = listed without a city and never pinned.
- "Show me on the map" off = not in a marker's faces or its count.
- The list and the number beside it leave out the same people. The day someone joined is sent, never the time, and not at all when they keep it to themselves.
- The profile's city and World's opening city are separate things, and saving one never writes the other.

## On a phone
- World opens on the globe with the directory in a sheet over its lower half. The member's last choice of List or Map is kept on the device and wins; a phone that asks for less data opens on the list.
- Three heights: at rest (where you are and the search, measured so a long city name fits), half, full. It follows the finger, also when pulled down from the top of the list; a sideways swipe belongs to the row under it. Searching opens it fully.
- The sheet carries the city's name, time, Opus Population and Follow, so no card covers the map. The list keeps its photograph card.
- Three whole portraits and a glimpse of the fourth, at every phone width (`--wp` in `world-scope.css`). World only.

## The map
- The globe fills the pane it has (`homeZoom` in `world-map.ts`).
- **A city is never an empty dark field.** Streets come from OpenFreeMap. Until they arrive, or if they do not, Opus draws its own ground: coast, water, built-up land, main roads and town names (`world-ground.ts`, files made by `scripts/gen-ground.py` from Natural Earth, public domain, and GeoNames). It steps back when the streets are there.

- The city map (buildings, shadows, 2D / 3D, the descent from space, what makes it start quickly): `docs/world-cinematic.md`. There is no satellite view.

## Live Sessions
One swipe row under the search (`world-live.ts`): the host, what they are making, who they are looking for, who is in, and the one action this member has. Invitations first, then their own, then the city on screen. Request to join asks from the card and the host still decides. Nothing live = nothing drawn. `?people=50` or `many` adds five example Sessions on previews.

## Done, simulated, later
- **Phase 1, built**: worldwide by default, the preference, Recently joined, Rest of World, search by scope, Opus Population, Groups and city recommendations gone.
- **Phase 2, partly built**: city markers with faces, the landmark, calmer city cards, place and time in previews, Back. The phone sheet too (below). **Not built**: loading the directory in parts. Today one answer carries every listing without its full profile, which is comfortable into the low thousands.
- **Phase 3, not started**: presence and availability on the map, Session invitations from a preview, following a city, personal ordering.
- **Simulated**: `?people=none|1|50|many` on previews (`src/data/lab/world.ts`). It replaces the real rows, never mixes with them, and answers nothing on production.

## Checks (local only)
`scripts/qa-world/scope.mjs` (behaviour, the phone sheet by real touch events, and six window sizes), `privacy.mjs` (434), `scripts/qa-collective/verify.mjs` and `landmark.mjs`, `tests/world-scope.test.ts`. Chromium only. Not verified: Safari, a real iPhone, the street map itself (its tiles do not load here).
