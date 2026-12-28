# Explore (2026-12-28)

Bogo: "Home is where I see what the people I know are doing. Explore is where I find the people I should know."
Test: an artist opens Opus with no objective and within 30 seconds hears a producer, sees they are live and joins.

**State**: three directions on `/lab/explore?x=a|b|c` (preview and local; real Collective releases, example people, said on the page) and the real page at `/explore` with members' real data. `EXPLORE_LIVE` (features.ts) is false: on production only admins can open `/explore`, everyone else goes to `/search`, and the bar still says Search. True = Explore takes the place of Search everywhere. No migration, no new service, no cost.

## What was wrong (audit)
- The old page had no reason to exist: three circles, one drawn tile and one member's covers. Its unit was a picture; nothing said who, why or what to do.
- `/api/search` rebuilt the whole Discover page on every letter. It could not find posts, groups, credits, states, countries or people for hire, had no completions, no typo tolerance and no combined facts beyond a few.
- Production on 2026-12-28: 5 accounts, 4 published profiles, 23 releases, 1 public Sound, 1 post, 6 connections, no live Session. Anything built from volume (trending, categories, endless grids) would be empty or false.

## What it is
The unit is **a person with their work attached**: photo, one true reason, something to press play on, and one action (Ask to join when they are live, else Connect).
- **A, Stage** (`x=a`): one creative at a time, full bleed. Strongest feeling, slowest to look through.
- **B, Front page** (`x=b`, the default and the recommendation): A's stage as the lead, then Happening now, People to meet, New releases, Open to collaborators / New sounds, By specialty, In or Nearest to your city, In their words, Services and paid work, Recently viewed.
- **C, Wall** (`x=c`): everything in its own shape, opened in a sheet. Best browsing once there is a lot; thin today.

Every part disappears when it has too little to say. A quiet week is a shorter page, never a padded one.

| Asked for | Now | Why |
| --- | --- | --- |
| Trending | Not shown | With this many members any trend is one person's tap. Rule for later: distinct members' real responses (saves, comments, reposts, requests) over 7 days, at least 5 different people on at least 5 things, never plays or followers. |
| People, Emerging | People to meet; newcomers rank up and say so | One list with a reason each, not two lists of the same people. |
| Disciplines | By specialty, as words sized by people | Only from four specialties, so it is never one word. |

## Order
Plain points in `src/lib/explore.ts` (tested): live, something to hear, a specialty they said they need, mutual connections, shared genres, city, new. People already connected come after others. One reason per person, always true. No follower counts, no learning, nothing stored about what anyone looks at. Releases and Sounds take turns between makers so one catalogue cannot fill a row.

## Search
`src/lib/explore-search.ts` (pure, tested): reads a sentence into facts (specialty, city / state / country, genre, kind of Sound, BPM, key, for hire, mutual connections, live, remote, price), each a removable chip; finds people, usernames, Sounds, releases, song credits, posts, public Sessions, studios, groups, services, paid opportunities and places. An exact name wins. Misspellings are corrected and said ("Showing ..."). When a combination finds little, it offers the closest with one fact dropped, and says which. Filters appear from six results. `q`, `type`, `on` live in the address, so Back, Forward and reload keep them; the opening keeps its scroll place.
Searches are never stored on the server; recent searches and recently viewed stay on the device.

## Privacy
Two layers in `src/server/explore.ts`: a catalogue of public facts held 20 seconds per Worker, already cut to what each member shows everyone; and everything that depends on the reader (blocks, ended access, Sounds, Sessions, posts, services, connections) read on every request. So a block or a private Sound takes effect at once; hiding works or leaving World takes up to 20 seconds. Private Sessions appear in no form. Checks: `scripts/qa-explore/verify.mjs` (49).
Saved releases: KV `saves:v1:<userId>`, private, removed with the account, shown on Home's Saved tab.

## What needs more engineering
- **Search index**: the catalogue is read whole (4,000 newest works, 40,000 credits). Right for thousands of members; past roughly 10,000 people or works move matching into D1 FTS5 tables kept by triggers (a migration), with the same pure ranking on the top few hundred. At millions: a dedicated index and precomputed suggestions per member.
- **Audio**: Opus Sounds play in full through the shell player. Releases play Apple's 30-second preview when Apple has one; full tracks need a licence.
- **Joining**: Ask to join waits for the host, by the existing rule. One-tap joining would need an "open door" Session setting.
- **Trending** needs volume, not code.

- **Search load**: no limit per member yet and mutual counts are read each time. Fine at today's size (about 7 ms); add a limit and a held vocabulary before a few thousand members.

## Checks
`tests/explore.test.ts`, `tests/explore-search.test.ts`; `scripts/qa-explore/verify.mjs` against a local server with the profile fixtures. Local Chromium only (390, 820, 1440, dark and light). Not verified: Safari, a real iPhone, the deployed preview, Apple previews (not reachable from the sandbox).
