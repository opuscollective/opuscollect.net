# Perceived performance

What makes Opus feel quick, what it must never fake, and what was measured. Local builds in Chromium with a four times slower processor; medians of three. No real phone was used.

## What is built
- **Fetching ahead.** Resting on or focusing a link fetches that page's HTML, one guess at a time, dropped when you move on, never on Save-Data or a 2G line. **It never fetches a conversation**, so nothing is marked read by a guess. Browser-wide speculation rules are off for members, so there is one fetcher and not two.
- **Answers at once.** Like, save, repost and follow show immediately, send in order, and go back with a message if refused (`wish()` in `src/lib/interact.ts`). Five fast presses send at most three requests.
- **Never optimistic:** payments, bookings, sign-in, verification, access, Session admission, permissions, anything that cannot be undone. Those wait for the server and say so.
- **Back returns to the post you left**, with everything that had loaded, for ten minutes, in this tab's memory only. It is kept under the page it was drawn for.
- **Unsent words** stay on the device under the member's own id for thirty days, cleared by sending and by signing out. Words that come back are always announced with Discard.
- **Pictures** in posts reserve their real shape. One that arrives slowly comes in; one that was ready is simply there.
- **Uploads** show bytes sent, and leaving the page mid-upload asks first. An upload does not continue after a tab closes, and nothing says it does.
- **Connection.** One line when offline and when it returns. Messages counts down to the next try, then offers Try again.

## Measured
See the table below: `scripts/qa-interact/measure.mjs`, base commit 361d810 against this branch, run one after the other on the same machine and data.

<!--TABLE-->

## Known limits
- Resting on a link is a page read, so it counts in Insights' "opened" figures as the browser's own prefetch did.
- Back keeps later pages of a feed as they were; a post hidden by someone else within ten minutes can still be in that part until a reload.
- Pictures posted before this change have no stored shape and still settle when they arrive.
- The side bar's width and the profile header animate layout in two places owned by other work.
- The glass bars keep a live blur while content scrolls beneath them.
