# Opus Feed: refinement pass, findings and release notes (2026-12-22)

PR 109, branch `claude/project-thread-bisedt`. Preview only. Nothing here is on production; migration 0050 is on the preview database only.

## 1. What changed in this pass

- **No context labels.** The reason line ("People are responding", "Your connection") is no longer drawn on any post. The explanation lives once, in "How For You works" (a sheet from Home).
- **The audio post is one object** (`.fa`): cover (the post's artwork, else the drawn cover), title, one flat play control, a fine measured waveform that is also the seek bar, the time. Its only colour is a still light from its own artwork. It plays through the shell player (`PlayerDock.astro`), which keeps playing across pages. A shared Sound draws as the same object.
- **Following is not connecting.** Follow is quiet, Connect is the filled action; "Follows you" on profiles; `/account/following` lists Following and Followers (private to the member) with a door to "Mutual connections"; the Following tab's empty state says it in one line.
- **Your Opus is not a navigation item.** The drawer row is gone. Its parts (requests and next steps, your places, Following, Saved posts) are the first group of Settings. The page `/account/yours` still exists and the bell still lands there.
- **Visual review fixes**: the comment field is pinned at the foot of the comments sheet; the floating player sits under the feed's column on desktop and clear of the tab bar on phones; a post's page is titled "Post" with one way back; the right column shows role only (no truncated city); the bottom page fade is off on the feed.

## 2. Foundation for native activity

Nothing new is switched on. The feed can now carry activity from other parts of Opus without a rewrite:

- `src/lib/activity.ts`: `REF_KINDS` (what a post can point at: sound, release live; work, session, opportunity, service, event reserved) and `ACTIVITIES` (release_published, sound_published, credit_confirmed, session_opened, collab_open, opportunity_posted; all `live: false`).
- `src/server/feed-refs.ts`: one source per kind (`own` checks the author may attach it, `cards` re-reads it through that area's own public query on every request, `mine` lists what the composer offers). A pointer that stops resolving makes the post disappear; nothing is copied into the post.
- `postActivity(env, user, activity, refId)` in `src/server/feed.ts`: a feature calls it when something happens. One row per (member, activity, thing), enforced by a unique index. The client can never set `activity`.
- Schema: one nullable column `posts.activity` and one partial unique index, both in 0050.

To add a kind later: one entry in each list, one source, flip `live`. Before the first activity goes live it still needs: a member opt-out, a ranking weight or cap per kind (so automatic posts cannot crowd out written ones), and email/revoked checks inside `postActivity`.

## 3. How For You ranks (`src/lib/feed.ts`, pure, unit tested)

A page weighs the 30 most recent visible posts against each other. Points per post:

| Signal | Points |
| --- | --- |
| You follow the author | 6 |
| Your connection | 5 |
| Same specialty | 2 |
| Shared genres | 1 each, at most 3 |
| Same city | 2 |
| Responses (likes + 2 x comments + 2 x reposts), measured against the author's audience size | up to 6 |
| Has a picture or sound | 0.5 |
| Recency | 8 when new, 4 after a day, 1 after a week, never 0 |
| Emerging author (joined in the last 30 days, or under 25 followers) | 1.5 |

Then two rules of order: never more than two posts in a row from one person, and every fifth place is held for an emerging creative when one is in the window.

- **A new member** with no follows, connections or profile detail still gets a full feed: recency, responses and the emerging slot carry it. Specialty, genres and city from setup start to count as soon as they are saved.
- **A new author** gets the emerging bonus and the held slot, and responses count more from a small audience, so established accounts cannot hold the top by size alone.
- Nothing is learned and nothing is stored about what anyone views, taps or plays. **Following** is strictly newest first.

## 4. Checks run (all against a local build, Chromium only)

| Check | Result |
| --- | --- |
| Unit tests (`npm test`) | 428 pass |
| Type check and build | 0 errors |
| `scripts/qa-feed/verify.mjs` (access, blocks, audio, counts) | 62 pass |
| `scripts/qa-feed/verify-pre.mjs` (pagination incl. tied timestamps, eight simultaneous interactions, media and text limits, rate limits, authorization, private content, blocking, reporting and moderation, deleting) | 131 pass |
| `scripts/qa-feed/verify-more.mjs` (unconfirmed reader, dead pointers, replies across a block, comment report and hide, deleted post leaves nothing, activity posts) | 25 pass (30 with an activity switched on in a test build) |
| `scripts/qa-feed/shoot.mjs` (browser journey at 1440 and 390) | 24 pass, no page errors |
| Independent technical review (read-only, Opus) | No blockers; nine findings fixed |
| Independent visual review (Sonnet, 24 screens) | "Close, not at the bar"; its top findings fixed, rest listed below |

Fixed from the technical review: unconfirmed members could read the feed; comments could not be reported or hidden; a post went blank when its shared thing stopped being public; like and repost counts could drift under simultaneous taps (now recounted in the same batch; repost is idempotent); the waveform blocked vertical scrolling on phones; replies across a block; a deleted post kept its likes, saves and comment text.

## 5. Not verified, and why

- **iOS Safari, an installed PWA, a real iPhone.** This environment has Chromium only. The checklist in section 8 is for a real device.
- **The deployed preview and real D1.** The sandbox cannot reach the preview address.
- Not exercised: the 200 comments a day and 30 posts a day caps at their limit, the 500 MB audio allowance, a real audio file longer than five minutes.

## 6. Known and open

- **Sounds pages and Apple previews still use their own players.** They yield to the shell player (one sound at a time) but do not continue across pages. Moving them into the shell player touches the Sounds access path and was left for its own change.
- After a moderator hides a post, its audio and pictures stay in storage: a member who already has a picture's address can still load it, and the author's allowance still counts the audio.
- An upload that declares no length is buffered before the 10 MB check.
- If a whole page of posts is filtered out, the empty state can show above later posts.
- A request with no `Origin` header is accepted for JSON writes (a foreign origin is refused).
- Reposting does not re-check that the reposter's own profile is published.
- Visual review items not done: "N connections · N mutuals" already exists on profiles but the fixtures had none to show; the profile's Library tracklist still has the older waveform; the round "+" does not hide on scroll; tab height on phones.
- Unconfirmed product choices: counts shown on posts; Follow quiet and Connect filled; Your Opus inside Settings; part of a member's connections visible to members.

## 7. Migration safety and rollback

0050 is additive: new tables, new nullable columns, indexes. It ran cleanly against a copy holding rows from 0020. It rewrites nothing and drops nothing.

**Order for production (each step needs Bogo's approval first):**
1. Count what will appear: `SELECT COUNT(*) FROM posts WHERE session_id IS NULL AND on_feed = 1 AND status = 'visible';` Old feed posts become visible on the new Home.
2. Note a D1 Time Travel bookmark (restores to any minute in the last 30 days).
3. Apply `migrations/0050_social_feed.sql` to `opus-db`. Check `posts.activity` exists.
4. Merge PR 109. Production builds from `main`.
5. Re-run the `repost_count` backfill statement from 0050.

Code before migration is safe (`socialReady` keeps the old Home); migration before code is safe (old code ignores the new columns). Migration first is the chosen order.

**Rollback:** set `FEED_ENABLED = false` and deploy. Home, profiles and the posts API return to what they were. Keep the schema; do not drop anything. With the flag off, hide audio-only and pointer-only posts from the old screens:
`UPDATE posts SET on_feed = 0 WHERE session_id IS NULL AND body = '' AND (audio_key IS NOT NULL OR ref_kind IS NOT NULL);`
Prefer the flag to reverting the merge: the older account-deletion code does not know about post audio files.

## 8. Costs (Cloudflare list prices read 2026-12-22)

Rates: Workers Paid $5 a month including 10 million requests and 30 million CPU ms (then $0.30 per million requests, $0.02 per million CPU ms). D1: 25 billion rows read and 50 million rows written included, 5 GB included then $0.75 per GB-month. R2: 10 GB, 1 million writes and 10 million reads free; storage $0.015 per GB-month, rising to $0.0185 on 2027-03-15 for existing accounts; writes $4.50 and reads $0.36 per million; no egress charge. The figures below use the higher storage rate.

Assumptions per daily active member: 6 visits, 3 feed pages each, about 150 Worker requests, 10 plays, 60 pictures seen, 10 likes or comments. Posting: 0.3 posts a day, 20% with audio at 4 MB, 40% with two 300 KB pictures.

| Daily active members | Requests / month | New storage / month | Feed's added cost / month |
| --- | --- | --- | --- |
| 100 | 0.5 million | 1 GB | $0, inside what is included |
| 1,000 | 4.5 million | 9.4 GB | $0 at first; about $2 after a year of stored audio |
| 10,000 | 45 million | 94 GB | about $20 at first (requests $10.50, CPU about $4, storage reads about $6), about $40 after a year as storage reaches roughly 1.1 TB |

- Database reads stay far inside the included 25 billion (a feed page reads tens of rows per post shown), and writes inside 50 million.
- Worst case for storage: every member fills the 500 MB audio allowance. 10,000 members would be 5 TB, about $92 a month. The allowance is the lever.
- Playback has no bandwidth charge on R2; a play costs a few reads.
- **Video is not in these numbers.** It is Phase 2 and a separate decision.
- These are estimates from list prices and assumed behaviour, not measurements. The first real month of usage should replace them.

## 9. iPhone, Safari and PWA checklist (for a real device, on the preview)

1. Home loads as the feed; the two tabs switch; scrolling is smooth past 40 posts.
2. Play an audio post: it starts on the first tap, the waveform scrubs with a finger while the page still scrolls vertically, the bar above the tab bar appears and does not cover the tab bar.
3. With audio playing, open Discover, a profile and back: playback continues. Lock the phone: note whether it continues and whether lock-screen controls appear.
4. Open comments: the sheet rises, the field is visible, the keyboard does not cover the field, swipe down closes.
5. Compose: add a picture from Photos and from the camera; add an audio file from Files; post.
6. Add to Home Screen, open from the icon: signed in, no browser bars, safe areas respected at the top and above the tab bar, audio continues across pages.
7. Rotate to landscape and back; nothing overlaps.
8. Like, repost and save respond at once; double taps do not double count.


## 10. Release readiness after the product review (2026-12-22, 1:05 PM CT)

Bogo's review: direction approved, production pending eight blockers. Evidence for each. "Local" means a local build with a local database in Chromium; "preview D1" and "production D1" are the real Cloudflare databases, queried directly.

| Blocker | State | Evidence |
| --- | --- | --- |
| Deployed preview and real D1 behaviour | Partly | Preview D1 queried: migration 0050 recorded, the four new tables, `posts.activity` and the index `posts_activity_once` are there. Cloudflare's preview build of the branch succeeds. The preview site itself cannot be opened from the build sandbox: Bogo's device pass (section 9) is the check. |
| Real iPhone Safari and installed PWA | Open, his | Cannot be done from here. Checklist in section 9. |
| Moderated media by direct address | Fixed | Post pictures were public by address. They are now served only to a signed-in member who may read the post (`src/pages/media/[...key].ts`: `getPost`, and `reachable` for feed posts), privately cached; a hidden or deleted post answers 404 to everyone, its author too. Audio already went through the rule. A hidden post's audio no longer counts against the 500 MB allowance. `verify-release.mjs` section 1 (13 checks). |
| Reposting from unpublished profiles | Fixed | The reposter must be confirmed and published (`poster`); the original must pass `reachable` (visible, author published and not revoked, no block either way). `verify-release.mjs` section 2 (6 checks). |
| Existing posts that become visible | Nothing to review | Production D1, read only, 2026-12-22: `posts` 0 rows, `post_media` 0 rows. Nothing existing can appear. |
| Upload limits, oversized files, missing length | Fixed | `readCapped` (util.ts) reads with a ceiling whether or not a length is declared: audio 10 MB, pictures 5 MB (every image upload on the site). The 500 MB allowance is counted from the real size. `verify-release.mjs` section 3 (9 checks: declared oversize, undeclared oversize, empty, allowance with no length, not-a-picture). |
| Writes with no Origin header | Confirmed and tightened | A foreign `Origin` is refused (403). With no `Origin`, the browser's `Sec-Fetch-Site` is read and anything but same-origin is refused. A request with neither is not from a browser page; the session cookie is `SameSite=Lax`, so no other site can make a member's browser send it on a write. `verify-release.mjs` section 4 (6 checks). |
| Migration and rollback on preview | Shown | From scratch (all migrations in order, two older post rows in place): rows kept, counts 0, nothing lost; a second run of 0050 stops at its first statement and changes nothing. Rollback drill on the preview D1 with three temporary rows: the rollback statement took the two wordless audio / shared posts off the feed and left the text post, the restore put them back, the rows were deleted. Order for production: apply 0050, then merge. To undo: set `FEED_ENABLED = false` (Home, profiles and the posts API return to before; the new tables stay unused), after running the statement in section 7. |

Also done in this pass
- **Personal space**: Saved, Following, Requests and the member's places are in **Your Opus** (`/account/yours`), not Settings. Doors: the member's picture at the top right of Home, the first drawer row on phones (where the Home row stood before Home became the feed), the right column on wide screens, the bell's fallback. No new rail item or tab.
- **Connection visibility**: a Connections switch in Edit profile's sections. Off = nobody else is sent the faces or the count, on the profile or the World card, and mutual connections (names and count) are not sent either (Bogo 2026-12-25).
- **Phone compose button** is in the tabs' row; nothing floats over posts or the player.
- **Counts for participation** (`product_events`: member, name, time; nothing about which post, whose, or what was seen or played): `post_published`, `post_liked`, `post_commented`, `post_reposted`, `post_saved`, `follow_added`, beside the existing `connection_sent`, `connection_accepted`, `session_started`, `demo_request`. A repeated like adds a row: read them as distinct members per week. Not built: an Insights view of these, and attribution of a connection or Session to the post it came from (needs a decision on what is acceptable to keep).
- Independent review of this pass: one blocker (the World card API still returned a hidden connection count), fixed; its other findings fixed (text posts were not counted, pictures now follow the post's full rule, repost errors no longer hidden).

Kept for after the first release, by his instruction (no video, no automatic activity)
- Actionable creative objects as the feed's direction; Library sound publishing first, then collaborations, Sessions, releases, confirmed credits, paid opportunities. Before any activity is switched on: member-controlled publishing and opt-out, visibility enforcement, duplicate prevention (the unique index exists), eligibility checks in `postActivity`, a ranking cap per kind.
- Complementary specialties in For You (a vocalist shown producers), as a second small weight beside "same specialty".
- One player for the whole platform: Sounds pages, profile tracklists and Apple previews move onto the shell player (`window.opusPlayer`).
- Connection requests stay independent of message acceptance (unchanged; nothing in this work ties them).

Unresolved limitations
- Not verified anywhere real: iOS Safari, the installed PWA, a real iPhone, the deployed preview over the network.
- Never run against real D1 under load; the preview database is nearly empty.
- An empty filtered page can show the empty state above later posts; Following walks recent posts (fine at this size).
- A picture already downloaded stays in that browser's cache for up to five minutes after a removal.
- If the page settings cannot be read, the Connections switch is treated as on.

Checks, final build: unit tests 428; `verify.mjs` 62; `verify-pre.mjs` 131; `verify-more.mjs` 25; `verify-release.mjs` 38; `shoot.mjs` 24. All pass.
