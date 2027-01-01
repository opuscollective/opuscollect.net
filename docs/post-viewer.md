# The opened post, timed comments and the refined feed (2026-12-31)

Bogo, 2026-12-31: none of the three directions is approved as a whole. "Preserve the existing production foundation and refine it", keeping from Direction B "the immersive opened-post viewer", "the dedicated conversation sidebar", "the symmetrical, detailed audio waveform" and "the separation between media and conversation". Preview only until he approves. Needs migration **0059** (one nullable column) for timed comments.

## The feed and the grid
- One column. One identity row (`identityHtml` in `feed-html.ts`): picture, name, handle and time, "···". Anything added to a name (a live Session, a badge) goes in that one function. Words, pictures and sounds use the full width under it; there is no permanent picture column.
- Answers in order: like, comment, repost, share, and save at the far end.
- The profile keeps three even columns. A post of words is its own words at a reading size, starting at the top, never a headline made from them.
- Not wanted (his words): automatically generated oversized headlines, a masonry Home feed, oversized motivational text tiles.

## Opening
| | Wide (961 and up) | Phone and tablet |
|---|---|---|
| Words, empty space, time | opens in place | the post's own page |
| Picture | opens in place, at that picture | the picture alone |
| Comment | opens in place, ready to type | the comments sheet |
| A tile on a profile | opens in place, with previous and next | the run of that person's posts |

- `src/scripts/post-viewer.ts` moves the **real** article into one dialog and puts it back, so likes, saves, playback, a video's player and a carousel's place are never copies. The address becomes `/p/<id>`; Back, Escape and the close button return to the same place in the feed.
- A post is opened only on purpose. Playing, scrubbing, turning pictures, liking, saving and reposting never open it.
- The stage is dark in both themes; the conversation is the page's own colour. Words alone have no stage.
- `/p/<id>` from 1100px uses the same arrangement: the work left, the conversation right.

## The waveform
Measured, never invented, symmetrical around its middle, fine even strokes: 120 in the feed, 48 in the feed on a phone, all 160 stored measurements when opened (120 on a phone, where 160 would close up). It is always the seek bar: tap, drag or arrow keys.

## Comments at a moment
- `post_comments.at_ms`. While a post's sound plays, its comment field offers "At 0:24". The moment holds still from the first letter typed, and is attached only if pressed. A comment without one stays ordinary.
- On the sound, each moment is the person's picture under the waveform; in the list it is a time that plays from there.
- Rules on the server (`addComment`): only on a post with a sound the person may hear, inside its length, never on a reply. Anything else is saved as an ordinary comment. Who may read or write comments is unchanged.
- Without 0059 nothing is offered and comments work as before, so the order of migration and code does not matter.

## Not built
Video on the stage beyond the links that already play, timed comments on Sounds' own pages, resolving a note, a live Session as a post (the presence work owns it and uses the same post).

## Checks (local Chromium only)
`scripts/qa-posts/opened.mjs`, `scripts/qa-posts/verify.mjs`, `scripts/qa-feed/verify*.mjs`, `scripts/qa-profiles/blueprint*.mjs`. Not verified: Safari, a real iPhone.
