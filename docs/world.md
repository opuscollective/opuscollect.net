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

## Done, simulated, later
- **Phase 1, built**: worldwide by default, the preference, Recently joined, Rest of World, search by scope, Opus Population, Groups and city recommendations gone.
- **Phase 2, partly built**: city markers with faces, the landmark, calmer city cards, place and time in previews, Back. **Not built**: a phone sheet with three heights and the city header inside it, and loading the directory in parts. Today one answer carries every listing without its full profile, which is comfortable into the low thousands.
- **Phase 3, not started**: presence and availability on the map, Session invitations from a preview, following a city, personal ordering.
- **Simulated**: `?people=none|1|50|many` on previews (`src/data/lab/world.ts`). It replaces the real rows, never mixes with them, and answers nothing on production.

## Checks (local only)
`scripts/qa-world/scope.mjs` (55: behaviour and seven window sizes), `privacy.mjs` (434), `scripts/qa-collective/verify.mjs` and `landmark.mjs`, `tests/world-scope.test.ts`. Chromium only. Not verified: Safari, a real iPhone, the street map itself (its tiles do not load here).
