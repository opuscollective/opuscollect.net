# Profile identity and editing

> The page's layout, header and tabs are replaced by `profile-blueprint.md` (2026-12-26). Editing, audiences and connections below still stand; there is no section order any more.

Bogo's brief of 2026-12-24. Preview only until he approves. Migration `0053_profile_identity.sql` is additive (one new table) and goes on a database before this code; without the table, profiles draw as they did and Edit profile says it cannot save.

## What was wrong

| Before | Now |
| --- | --- |
| Two editors (a dark panel, then a page), a Save button, and a third page for links and order | One screen, saved as you go |
| Facts behind "More about" (since, other roles, tools) | In the header or in About on Overview |
| Sections could be hidden, facts could not; hidden parts were still in some answers | Every item has an audience, enforced on the server |
| Gold label, ring and type for a founder | A group role like anyone's |
| No age, birthday, hometown, languages, tools, influences or followers | All optional, none inferred |

## Order of the page

Who (photo, name, seal, @handle), what (roles, bio), how to reach them (Connect, Follow, Message), where and since when (city, age or birthday, creating since, now in), belonging (groups), presence (Session or status, availability), voice (profile sound, links). Then Overview: Featured, work, sounds, credits, posts; About, availability, connections at the side.

## How Works is counted

Distinct published works on Opus: the member's own releases plus works where they hold a confirmed credit, counted once per title and artist whatever number of roles or sources. Credits typed by hand count once by title and artist; drafts and Sounds do not. A kind the viewer may not see is not in the number.

## The header

The header is the live one (`docs/profile-header.md`): `ProfileTop.astro`, then `ProfileLines.astro`. The three directions explored here were not used. Works, Connections and Mutuals are the numbers; Mutuals follow the Connections audience, and nobody else is told who or how many follow a member.

## Releasing and rolling back

The migration goes on first; without the table, profiles draw from the older copy and nobody can edit. The older code does not know audiences for links, genres, roles, groups or connections-only, so rolling back shows those again; sections, city and a narrowed start year stay hidden. Settings changed during a rollback are not read afterwards, because the row leads.

## Data

`profile_identity`, one row a member: birth month, day, year (columns), `data` (facts and look), `vis` (audiences), `page` (what KV `page:<id>` held; copied on first save, KV kept as a mirror for World's lists, without a narrowed start year). Changed keys are merged by the database (`json_patch`), so two saves at once keep both choices.

## Privacy

- Audiences: `all`, `connections`, `me`. Signed-out visitors get less still. Blocked either way gets a name and a picture. Ended accounts are not found.
- Birth date: only `birthFor` turns it into "30 years old" or "Born March 14". Showing both warns first, because together they give the year. An age-only profile does change on the birthday; that cannot be avoided.
- Never in World, search, cards, metadata, JSON-LD or the public answers of any API.
- Hours keep their time zone when the city is hidden, because a time without a zone cannot be booked.
- Hiding Recent posts empties the profile and its own address; the posts themselves are still in Home's feed, as each post is shared there.
- Reviewed independently 2026-12-24: the year never leaked in 141 responses. Six gaps found beside the profile (links on the World card, posts, hours, Sounds, a credit on the link page, crossing saves) and seven smaller ones were fixed; `privacy.mjs` repeats them.

## Connections, from the profile

The Connections number is where a member's network is managed (Bogo 2026-12-24). One sheet, `src/scripts/profile-people.ts`.

- Your own: All (search, message, remove), Requests (accept, decline), Sent (cancel). Same rules and same rows as `/network`, through `/api/connections`.
- Someone else's: All and Mutual, with search on the server.
- Hiding the number hides it from others only. You keep it, with a small lock, and everything behind it.
- `/me#connections` and `/me#requests` open it from anywhere. `/network` and its tabs still work, and hold who is online and blocked members.
- A request answered somewhere else is refused by the server; the sheet says so and reloads.

## Presses for everyday tasks (from Edit profile)

| Task | Presses |
| --- | --- |
| Change the name, bio or city | 1, then type |
| Hide or show anything | 1 |
| Everyone to connections only | 1 |
| Show age only | 1 (once the birthday is in) |
| Reorder a part | 1 drag, or arrow keys |
| Replace the photo | 3 (camera, Replace, Use photo) |
| Reframe the banner | 3 (camera, Adjust, Save) |
| Add a link | 2, then type |
| Undo | 1 |
| See it as a visitor | 1 |

## Checked, and not

Local Chromium at 390 and 1440: `privacy.mjs` 262, `edit.mjs` 33 and `connections.mjs` 34 at each width, unit tests 460. Not checked: Safari, a real iPhone (pinch on the crops, the keyboard), the deployed preview with the table, real Apple previews as a profile sound.

Left out on purpose: monthly listeners or any outside statistic (no source gives them), extra templates for the page.
