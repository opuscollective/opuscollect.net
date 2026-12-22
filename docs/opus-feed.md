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
