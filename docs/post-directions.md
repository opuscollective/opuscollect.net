# Posts: the audit and three directions (2026-12-31)

Playground: `/lab/posts` (preview and local only). `?x=a|b|c`, `v=home|profile`, `n=1|2|3|words`, `t=light`, `pr=1` (proposed features), `p=<id>&i=<picture>` (an opened post), `mix=1` (C with B's profile). **Decided 2026-12-31: none of the three is approved as a whole.** The production feed is kept and refined, with B's opened post, conversation sidebar and waveform: see `post-viewer.md`. This page is reference.

## What is wrong today
One post is drawn at least five separate ways, so it reads as five products.

| Where | How a post is drawn now | The problem |
|---|---|---|
| Home, For You, Following, Saved | `feed-html.ts`, `feed.css` (`.fp`) | A permanent 40px picture column pushes everything right, as on Twitter. Pictures are cropped and capped at 560px. |
| Profile | `profile-tiles.ts`, `say-tile.ts` | Three columns of 4:5 crops, as on Instagram. Words and sounds are forced into a photograph's shape. |
| A post's own page | `/p/<id>` | The feed's row again with comments under it. Opening is a new page, not the same object growing. |
| Reposts | a line above the row | Right idea, but it adds a second indentation. |
| Messages | `dm-refs.ts`, `dm-share.ts` | Its own card, a third proportion and type scale. |
| Notifications | `notice.ts` | Words only, no glimpse of the post. |
| Search | none | Posts cannot be found. Explore (PR 141) brings its own drawing of them. |

Across them: action order is comment, repost, like, save, share; icons are 1.6px in the third grey, so they read thin; a release is a 72px cover that cannot be played; captions, names and times change size from place to place.

## The shared architecture, whichever is chosen
One post model (`getPost` already is one), one set of parts (identity, words, pictures, sound, release, video, actions, comments), drawn at four named sizes: **feed**, **tile**, **opened**, **embed** (messages, notifications, search). A place picks a size; it never writes its own markup. In the playground this is `posts-parts.ts` (parts) and `posts-draw.ts` (composition).

Already the same in all three: no picture column; like, comment, repost, share, then save apart; counts only on like and comment; 1.8px icons at full ink, 44px targets; a repost keeps its maker's name first; pictures whole when opened.

## The three
- **A, Editorial.** A journal. One wide column, type sets the pace, several pictures are a spread, a sound is a headline and its waveform. The profile is laid out like pages, by month. Opening lifts the page out, comments beside it.
- **B, Gallery.** A wall. Pieces keep their own proportions and find their place, the maker is signed under the piece. The profile is rows of one height. Opening is a dark stage with the piece in the middle.
- **C, Opus Original.** The work stands in light taken from itself, and **the Line** runs under every post: the recording's own shape for a sound, one length per picture, one per track, one unbroken line for words. Press it anywhere to move through the work. Identity signs beneath it, like a caption on a wall. The profile is a showreel. Opening turns the page into the room.

## Assessment
| | A | B | C |
|---|---|---|---|
| Recognisable without the logo | Medium: a very good magazine | Low: near Pinterest and Are.na | High: the Line and the light |
| Words without a picture | Best | Weakest, they become tiles | Strong |
| Sound | Good | Good | Best, the waveform is the structure |
| Seeing a lot quickly | Slow | Best | Slow |
| A profile with one to three posts | Good | Good | Best with one |
| A profile with fifty posts | Long | Best | Weakest: one at a time |
| Risk | Needs good writing | Order becomes unclear, comments hidden | Light must stay quiet, and the Line must be learnt |

**Recommendation: C for Home and the opened post, with B's gallery as the profile** (`?x=c&v=profile&mix=1`). C is the only one nobody else has. Its showreel is beautiful for one piece and wrong for a body of work: a visitor has to see what someone makes at a glance, which is the one thing worth keeping from the grid. The opened post is C's in both places, so the object stays the same.

Where I would push back on the brief: "every post type immersive" and "premium, effortless" pull against each other. C gives only the work on screen its light, and nothing else glows.

## Works today, and proposed
Exists in Opus: up to four pictures, one sound, a shared Sound or release, words to 500 characters, like, comment, one level of replies, repost, save, share, the player that keeps playing. Proposed and hidden until `pr=1`: uploaded video (a cost decision), writing past 500 characters, comments pinned to a moment or a picture. Arranging posts freely needs a saved order; today there is pinning only.

## To build the pick
1. The shared parts and sizes, Home and the profile. 2. The opened post over the page, with `/p/<id>` as its address. 3. Messages, notifications, search and Explore move to the embed and tile sizes. No migration for 1 and 2. It does not need to hold up early access: each step replaces one place.

## Checked
`scripts/qa-posts/verify.mjs` (opening and closing in place, Back and Forward, picture kept, one sound through it all, keyboard, focus, pull down, reduced motion, no sideways scroll at 320, 390 and 820) and `shoot.mjs`. Chromium only, emulated phones. Not verified: Safari, a real iPhone.

Real in it: Bogo's Christmas Eve words and his releases. Its first photograph is a crop from a screenshot he sent, so it is soft; the second could not be reached. Options has "Use your own photos", kept in that browser only. Everything else is an example; picture sources are in `src/assets/lab/posts/SOURCES.md`.
