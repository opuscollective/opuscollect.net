# Explore (2026-12-28)

Bogo: "Home is where I see what the people I know are doing. Explore is where I find the people I should know."
Test: an artist opens Opus with no objective and within 30 seconds hears a producer, sees they are live and joins.

**State**: Bogo rejected A, B and C as the foundation (2026-12-28, 12:14 PM CT). Round two, D, E and F, is on `/lab/explore?x=d|e|f` (preview and local only; example people and work, said on the page); `&s=still` has no Sessions and no releases, `&s=early` is a handful of members, `&t=light`, `&bare=1` hides the strip. The real page at `/explore` still wears B and stays admin-only (`EXPLORE_LIVE` false). Nothing below "Round one" is a direction any more; its search engine, privacy and rules are kept.

## Round three (G, H, I; 2026-12-29, awaiting Bogo)
Bogo answered "None yet" to D, E and F: they "feel too much like individually designed components placed alongside one another. I want the entire page to feel intentionally composed, curated and cohesive." His Instagram and X references did not reach us; the work is from knowledge of both.

`/lab/explore?x=g|h|i`, `&s=plain` (no photography, film, releases or Sessions), `&s=early` (a dozen people), `&t=light`. Rules and markup `src/lib/explore-3.ts`, placing `src/scripts/explore-3-pack.js` (before paint), behaviour `src/scripts/explore-3.ts`, styles `explore-3.css`, examples `src/data/lab/explore-3.ts`.

**Shared.** One picture gap a page, steps of 8, three sizes of type, no box or rim around anything a person made. Glass only on what floats.
- A sound is a picture of itself: drawn from its measured peaks, in one of four ways by kind of sound. While it plays the picture turns the other way round from the left, so it is also the progress bar.
- Words are set as large as their place allows (`fit`). A square cover is shown whole on its own colour, so lettering is never cut.
- Edits: paper and "Chosen by Opus" when a person chose it, ink and "For you" when it is a rule about the reader, and the rule is said ("Because you're a recording artist.").
- "Moving" is a count of real pieces from at least three different people in two weeks. Below that nothing is shown.

**G, Immersive.** A lattice of two shapes (4:5 and 8:5), 3 to 7 columns, that always closes. No captions: who made it comes with the pointer, or with a press, which opens it at full size; going down goes deeper.
**H, Contextual.** One stream of conversations, wants, edits and people, each said in a line and answerable. The column beside it becomes the context of what is pressed or played. Under 1180px the column folds into a sheet.
**I, Signature.** Full-width rows: pictures whole at one height, sounds across the page, words at the size of the page signed by their maker, in movements. A press opens the page where the piece stands. The light of the page follows the work and the music.

**Recommendation: I, with G's lattice behind it for browsing one kind, and H's answers.** I is the only one that could not be another app, and it holds up without photographs. It shows fewer things per phone screen than G and depends more on order and editing.

**Scaling.** All three draw from one ordered list. Few people: movements and topics with too little drop out. Millions: candidates per reader are fetched in pages (city, craft, genre, people they know, newest), `weave` orders one page at a time, and Opus's edits are the same cached list for everyone.
**Not built:** a server source for these pieces, stored picture sizes and tones at upload, an editor for Opus's edits, answers and wants as real posts (H and I need both; the lab only says what the button would do). None of it has met Safari or a real iPhone.
Checks: `node scripts/qa-explore/round3.mjs` (six widths, three states, both themes), `tests/explore-3.test.ts`.

## Round two
**His correction**: "People are the foundation of Opus. Their creativity is the content. Everything else is an extension of that." Explore must be worth opening with no live Session, no release, no event and a small community.

**The foundation** (`src/lib/explore-pieces.ts`, pure, tested):
- The unit is a **piece**: one thing somebody made or said, with its maker under it. A shoot, an instrumental, a few lines, a mix, a cover, a film. A Session, a release or a studio is an occasional piece and never opens the page.
- **Nothing has to be new.** Work does not expire, so a small Opus is a shorter page of the same quality, not an empty one.
- **Order**: plain points (what they do beside what you do, who you both know, city, genres, what they said they need), then `weave`: kinds and disciplines take turns, nobody twice in seven, one record's picture not twice in twelve.
- **A picture is drawn by what it can carry.** `widest`: never past its own pixels. `cinematic`: across the page only from 1,400 pixels wide and landscape. A profile picture is only ever a small circle. A sound with no cover is drawn as its own measured waveform. Words are set as words. Somebody with nothing up is a face among New faces.
- **It leans while you look**: what you play, open or follow during this visit bends what comes next. In the page's memory only, never sent or stored.
- **Audio**: one press plays in place through the shell's player, carries on to the next sound, and the page does not move.
- **A piece opens over the page** with its maker, who else is on it, more from them and what is close to it; Back returns to the same place.

**Categories**: For you, People, Visual, Sound, Words, More (Studios, Sessions, Releases, Places, each only when it exists). His list had Posts and Studios. "Posts" says how something was uploaded, not what it is, and a studio is a place, so it is secondary. They stay on screen while browsing; on phones the field steps aside going down and returns going up.

**The three**
- **D, Discovery**: one surface of everything, in even columns that end on one line. Works from about 15 pieces.
- **E, Network**: a person per row with their work beside them, and why you might know them; disciplines instead of categories. Best for finding a collaborator, slower to wander in. The same rows are D's People category.
- **F, Editorial**: composed spreads (a lead, words, a listening list, a film, a record with its people), then D's surface. The most beautiful with strong pictures, the first to look thin without them, and it repeats itself on a second visit in a day unless new work arrives.

**Recommendation**: D as Explore, with E as its People category, and F's spreads appearing inside it only when a piece can carry one.

**How it scales**
- Tens of members: every public piece is read and ordered; the page ends honestly.
- Thousands: a recent and a lasting slice of candidates per kind from indexed queries (a few hundred), ordered by the same rules. No new service.
- Hundreds of thousands: candidates kept per discipline, genre and city, refreshed on a timer, then cut and ordered per reader. This needs one table and a migration.
- Always: what depends on the reader (blocks, audiences, private Sessions, ended access) is checked on every request, never held.

**Before D is real**: a server source for pieces from posts, public Sounds, portfolio photos, works and credits, each through its own access rule; the size of every picture, which the app keeps only for post pictures today; "Also on this" joined by the release, never by title as the examples do; paging; an independent privacy review.

**Checked**: `scripts/qa-explore/surface.mjs`, 198 checks in local Chromium from 320 to 1920 (play, open, Back, categories, search and return). Not verified: Safari, a real iPhone.

# Round one (A, B and C rejected; search, privacy and engineering notes still apply)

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
