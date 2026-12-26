# The universal profile

Bogo, 2026-12-26: "Customize the identity. Standardize the experience." One layout for every member, whatever they do, however much they have, on every device. Where this differs from `profile-header.md`, `profile-identity.md` or an older profile text, this wins.

## The page
- **One column**, 960px at most (`profile-blueprint.css`), beside the rail. Banner, circular picture, name and check, @username, three numbers, primary role with the others behind "+2", biography, place and availability, links and connected platforms, group, actions, tabs.
- **Numbers**: Works, Followers, Connections, in that order. Followers and Connections open one sheet with three tabs to swipe through, Followers, Following and Connections (`PeopleSheet.astro`, `profile-people.ts`); Requests, Sent or Mutual are quiet choices inside Connections. A true zero is shown. A number its owner keeps to themselves is not sent to anyone else and carries a lock on their own page.
- **Actions**: own = Edit profile, Share profile, "···". Others = Follow (one way, quiet), Connect (mutual, filled), Message, "···". Session, services and requests appear only when they can work.
- **Availability** is a calendar and words; being online is the sage dot on the picture; a live Session is red. They never share a mark.
- **There is no About.** The page itself says who someone is. What used to stand there is kept and editable in a closed group at the foot of Edit profile, "Not on your profile", and is never sent to a profile page.
- **Four tabs, always, in this order**: Posts, Works, Library, Credits (`src/lib/profile-tabs.ts`). Nobody reorders them and an empty one still stands. Old addresses (`#overview`, `#sounds`, `#photos`) open the right one. The marks are ours (`Glyph.astro`). The line that travels under the current tab is Bogo's explicit ask and the one exception to "no line under a tab".

## What goes where
| Tab | Holds | Source |
| --- | --- | --- |
| Posts | everything they posted and reposted, up to three pinned | `postsOf`, 24 at a time |
| Works | what is theirs: releases as Primary Artist, works of any medium, videos and links, photos; up to six pinned | `releases`, `profiles.portfolio`, gallery |
| Library | their Sounds, as artwork or a list | `demos`, same access rule as `/sounds` |
| Credits | other people's works they are named on; "Show in Works" adds one to Works too | `release_credits` |

- **A work has a medium** (`src/lib/mediums.ts`, `releases.medium`, `releases.media`): empty = music. Music video, film, video, photography, design, cover artwork, fashion, campaign, creative direction, project. Keys are only added. The label is always `workKind()`.
- **One project, many contributors**: adding a song another member already published as its artist joins their work instead of copying it. It needs the same address, the same title and the artist's name; a link alone proves nothing.
- **Being credited by somebody asks first**. The request waits in Credits and in Notifications until answered, or until the credit is taken back.
- **Saving a work** removes only pictures the member took off (`dropShots`), and writes only the parts sent.
- **Posts are read two ways.** The three-column grid is always how it opens; one button shows the same posts whole, newest first, as the ordinary feed (`profile-posts.ts`, `/api/feed?of=<handle>`).
- **Opening a post** from a grid is `/p/<id>?from=<handle>`: that person's posts opened at that one. Earlier ones follow, newer ones are put in above without anything moving (`post-run.ts`, `&newer=<cursor>`), comments open in the feed's own sheet, and a picture travels from its tile. Back returns to the same tiles and row (`src/scripts/interact/profile-place.ts`, started by the shell, because a page's own script starts again on every visit).
- **Text in the grid** (`src/lib/say-tile.ts`, `tests/say-tile.test.ts`): near-black in both themes with one soft light whose direction belongs to the post; five sizes chosen from the length and the longest word, scaled by the tile; short thoughts large at the foot, long ones from the top dissolving into the edge; a short first line leads; a link is said by its site. No quote marks, no colours, no templates.
- **Several pictures in a post** are one swipe row with its place said ("2/4"), arrows for a pointer. This is the shared feed markup, so Home has it too.
- **Followers and Following** are one choice in Edit profile. Someone who narrows it isn't named in other people's lists either.
- YouTube and Vimeo play in place from an iframe Opus builds from a checked id. Nothing is asked of either before a press except the still, which goes through Opus.

## Releasing and rolling back
Migration **0054** (`ALTER TABLE releases ADD COLUMN medium`, `media`) goes on a database BEFORE this code. Additive; no row is changed. Without it the code offers music only. Rolling the code back afterwards loses nothing: older code shows such a work as a Single without its pictures until the new code returns. No keys, services or settings are needed.

## Not built, and why
- **Video files in a post or a work**: storage and delivery cost is Bogo's decision (Phase 2 of the feed). Links to YouTube and Vimeo play.
- **Session files and visual assets in the Library**: the Library takes audio only today.

## Checks (local build, Chromium)
`scripts/qa-profiles/`: `blueprint.mjs` (every kind of visitor, five widths, keys, swipe, Back, pins, credits), `blueprint-review.mjs` (what the independent review found), `privacy.mjs`, `connections.mjs`, `edit.mjs`; `seed-realistic.mjs` dresses the fixtures with real photography; `scripts/qa-mobile/profile-top.mjs`, `shell.mjs`, `d1-actions.mjs`. Not verified: Safari, a real iPhone, the installed app, real YouTube and Vimeo (answers simulated).
