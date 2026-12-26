# Credits

Bogo, 2026-12-26: "I want to fundamentally refine how credits work across Opus, starting with the release page." His rules: "Never fabricate credits or assume that release-level contributions apply to every individual song."; "Do not automatically associate accounts based solely on matching names."; "An artist should never have to manually repeat the same action twenty times unnecessarily."

## The model

- One row per person, role and place in `release_credits`; `track_id` null means the whole release. Migration **0055** adds the source of a credit (`source`, `source_id`), an instrument (`detail`), the name a linked credit had before (`was_name`), a song's ISRC and length, and `credit_corrections`. It adds only.
- **A whole-release credit is never shown as a song's, and never copied to songs by Opus.** Existing credits stay whole-release until their owner says which songs.
- **Pure rules**: `src/lib/credit-lines.ts` (how credits read), `src/lib/credits.ts` (standing and who sees what), `src/lib/credit-import.ts` (reading sources). **All writing**: `src/server/credits.ts`.
- **Standing**: Confirmed (somebody else said it and the member agreed), Self-reported, Awaiting confirmation, Imported (a name kept from a public source), Not on Opus. Never "verified".
- **A name is a link only for a member who confirmed.** Names are never matched to members. The owner points a name at a member, the member answers, and a no brings the name back.

## Who may do what

| | Owner | Credited member | Another member |
|---|---|---|---|
| Add, change, remove, copy, import | yes | | |
| Confirm or decline | | yes, all at once per release | |
| "I worked on this" | shows at once, self-reported | a request the owner answers | a request the owner answers |
| Name the release's artist | yes | | never |
| Suggest a correction | | yes, private to the owner | yes, private to the owner |

A member who declined is not asked again. Blocked people can do none of it. One person is told once per release, however many songs.

## Screens

- `/r/<id>`: every song is one row that opens its credits underneath; `#song-4` opens a song; "Show credits" opens all. Beside the details, Project credits names each person once. "Everyone on this release" lists each person, their standing, and where each role applies. A single reads its credits as lines, with nothing to open.
- `/works/<id>/credits`: what waits for an answer, everyone by person or by song, then what public sources say. One picker (`src/scripts/credit-pick.ts`) does who, what and where: many roles and many songs in one step.

## What Opus can fetch, honestly

| Source | Gives | Cost and terms |
|---|---|---|
| Spotify (used) | songs, lengths, explicit, performers per song, UPC, ℗ and © | free; no producer, writer or engineer endpoint; album label removed in February 2026 |
| Apple's iTunes lookup (used) | songs, performers, one copyright line | free; no credits, no ISRC |
| Deezer public album (used by "Find credits") | ISRC per song, lengths, label | free, no key; terms for a commercial product still to be confirmed |
| MusicBrainz (used by "Find credits", previews only) | producers, writers, vocals, instruments, engineers, arrangers, publishers, per song, **where a volunteer has entered them** | data is CC0; the live service asks commercial users to pick a [support tier](https://metabrainz.org/supporters/account-type) ($0 for a start-up that isn't public yet, from $100 a month after). Off in production unless `MUSICBRAINZ=1` |

**By hand**: producers, writers and engineers for most independent releases. No free service holds Scenic's.

**Worth adding later**: The MLC's bulk data (US writers and publishers), Credits.fm, TIDAL credits, Muso.AI, Jaxsta or Music Story (paid), a DDEX RIN file from a studio or distributor, and tags embedded in an uploaded master. No distributor we checked offers an open way to read a release's credits back.

Nothing found is added until the owner keeps it, person by person: "This is me", find them on Opus, keep the name, or skip. A song is matched by its title, never by its place alone.

## Checks

`tests/track-credits.test.ts`; `scripts/qa-releases/verify.mjs` (who may write, answer and see what); `scripts/qa-releases/shoot.mjs`. Fixtures: `scripts/qa-releases/seed.py`. Local Chromium only. Not verified: Safari, a real iPhone.
