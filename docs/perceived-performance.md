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

| Place | Requests | Script KB sent | Style KB sent | Longest-task ms | First paint ms | Slow frames | Layout shift |
|---|---|---|---|---|---|---|---|
| desktop /account/world | 62 → 67 | 78.1 → 85.6 | 54.4 → 56.3 | 94 → 120 | 236 → 276 | 14 → 11 | 0 → 0.0001 |
| desktop /messages | 51 → 54 | 88.6 → 93.9 | 51.1 → 53.0 | 74 → 69 | 180 → 196 | 0 → 0 | 0.0024 → 0.0024 |
| desktop /search | 69 → 72 | 70.2 → 75.4 | 48.3 → 50.2 | 112 → 107 | 252 → 264 | 0 → 0 | 0 → 0 |
| desktop /sounds | 53 → 56 | 84.3 → 89.5 | 51.2 → 53.0 | 80 → 81 | 192 → 204 | 8 → 7 | 0.0001 → 0.0001 |
| desktop /network | 57 → 60 | 85.1 → 90.3 | 50.5 → 52.3 | 77 → 83 | 200 → 204 | 9 → 9 | 0.0001 → 0.0001 |
| desktop /bogo-fixture | 89 → 95 | 128.0 → 135.7 | 74.5 → 76.3 | 125 → 119 | 360 → 280 | 4 → 4 | 0.0002 → 0.0002 |
| desktop /account | 51 → 54 | 80.7 → 85.9 | 44.9 → 46.8 | 57 → 80 | 148 → 200 | 0 → 0 | 0 → 0 |
| phone /account/world | 57 → 62 | 78.1 → 85.6 | 54.4 → 56.3 | 76 → 94 | 224 → 236 | 2 → 2 | 0 → 0 |
| phone /messages | 50 → 53 | 88.6 → 93.9 | 51.1 → 53.0 | 56 → 54 | 168 → 152 | 0 → 0 | 0 → 0 |
| phone /search | 68 → 71 | 70.2 → 75.4 | 48.3 → 50.2 | 108 → 107 | 240 → 236 | 0 → 0 | 0 → 0 |

Moving between two places, press to new page: 62 → 53 ms cold, 30 → 29 ms after resting on the link. **What this says:** the app was already quick here, so the gain is in what is felt (answers at once, Back, drafts), not in these numbers. It costs about 5 to 8 KB of script and 2 KB of styles a page, once. First paint on desktop was mostly a little later (4 to 52 ms), on phones level; runs of the same code differ by about as much, so treat it as unproven either way. CPU, memory and a real phone were not measured.

## Known limits
- Resting on a link is a page read, so it counts in Insights' "opened" figures as the browser's own prefetch did.
- Back keeps later pages of a feed as they were; a post hidden by someone else within ten minutes can still be in that part until a reload.
- Pictures posted before this change have no stored shape and still settle when they arrive.
- The side bar's width and the profile header animate layout in two places owned by other work.
- The glass bars keep a live blur while content scrolls beneath them.
