# Plans: session posts, video, films, sounds

Nothing here is built. Order: 2A, 2B, 3A, 3C, 3B, 3D.

## 2A. Session posts
- **What it is**: an ordinary post (`posts`) pointing at a Session: turn on the reserved `session` kind in `src/lib/activity.ts`, with its source in `feed-refs.ts`. The pointer is read again on every request, so the card is always the Session as it is now. Never a copy of its name or count. No new table.
- **Who can**: the host, of a public Session only. "Share to Home" in the start screen's options (off) and in the room, with an optional line of text. One per Session, by a unique index. Turning the Session private hides the post at once.
- **The card**: the Live Sessions card at post width, with the same actions (`liveAction`), kept fresh by the same request.
- **When it ends** (default): the post stops being shown in feeds and stays on the host's profile as "Ended". If the host chose "Keep as a post", it stays as a past Session with its discussion. Nothing is deleted. Needs `posts.session_after` ('expire' or 'keep').
- **No duplicates**: a Session with a post in the page being shown is left out of the Live Sessions row.
- **Invisible**: sharing is refused while Invisible is on, with the reason.
- **Work**: migration 0060; `feed-refs.ts`, `refHtml`, composer door, `live-row.ts`. About one thread. Depends on PR 145.
- **Accept when**: a private, locked or ended Session never shows a working Join; a blocked person sees neither post nor Session; comments survive the end.

## 2B. "Live in a session" on a post
- One line in `identityHtml` (PR 145), for an author who is in a public Session now: "Live in a session", then Join or Request to join.
- Computed per viewer from `marksFor`, in one read for the page. Same rules as the rings. A private Session gives no line.
- **Once per author per page**, on their newest post, and not when that Session is already in the row. Otherwise it is noise.
- Work: small. No migration.

## 3A. Video posts from a link
- Start with links to YouTube and Vimeo through the player already built for Highlights. No hosting cost, and no rights held by Opus.
- Shape: 16:9, 1:1, 4:5 or 9:16, at most 80% of the window's height. A still image first; the player loads on a press.
- **Challenge to the brief**: no muted autoplay for these. YouTube allows one autoplaying player at a time, only when more than half visible, at least 200 by 200 pixels, with nothing laid over it. Loading it unasked also tells YouTube who is reading. Autoplay belongs to video Opus hosts (3B).
- Sound: a video that starts with sound pauses Opus's player, and the other way round. Off screen it pauses.

## 3B. Video hosted by Opus (needs Bogo's yes on cost)
- Cloudflare Stream: encoding and upload are free; **$5 a month per 1,000 minutes stored, $1 per 1,000 minutes watched**.

| | Stored | Watched a month | Cost a month |
|---|---|---|---|
| Early access: 50 people, 4 clips of 1 minute | 200 min | 4,000 min | about $9 |
| 1,000 people, 10 clips | 10,000 min | 200,000 min | about $250 |
| Films: 100 of 20 minutes | 2,000 min | 100,000 min | about $110 |

- Muted autoplay counts as watched, so it is the main cost. Limits to start: 60 seconds, 200 MB, 5 a day, 1 GB per member.
- R2 alone is cheaper to store, but has no encoding: a 4K file from a phone would not play everywhere. Not recommended.
- Before any upload: signed playback that follows the post's audience, a report and removal path, a takedown address, and the legal facts still missing in `LEGAL`.
- Playback: one video at a time, muted, more than 60% visible; never with Reduced motion, data saving or while Opus is playing music. Captions if supplied.

## 3C. Films in Works
- `film` is already a kind of work (`src/lib/mediums.ts`). Add a page layout for it, not a new product: no Watch in the side bar.
- Page: banner, poster (2:3), title, year, runtime, genre; **Watch now** (the authorised link), Trailer, Save; synopsis; cast and crew as people (the credits that exist); soundtrack as links to Works; related from the same people.
- Migration: `film_details` (work_id, runtime, genre, synopsis, poster_key, banner_key, trailer_url, watch_url, rights_confirmed_at). Whoever adds it confirms they may share it.
- "Continue watching" works only for films Opus hosts. For a link it would be a guess, so it waits for 3B.
- Save for works does not exist yet; it needs its own table and serves every medium.

## 3D. Notification sounds
- Three cues, under 0.6 seconds, same family, recorded for Opus: a connection comes online (one soft note), an invitation (two rising), someone joins your Session (a low touch). Bogo approves them by ear before they ship.
- **Off by default.** One switch in `/account/alerts`, then one per cue, each with Play.
- A cue plays only beside an alert that is on screen, in the one tab that shows it. So every server rule already applies, Do Not Disturb included.
- Silent while Opus plays audio, while recording, in a live call, or when the page is hidden. Never more than one in ten seconds.
- Browsers allow sound only after a press on the page, and a web page cannot read an iPhone's silent switch. Real device behaviour comes with the native app.
- Work: small once the sounds exist. Two columns on `alert_prefs`.

## Decisions for Bogo
1. Does a finished Session's post leave the feed by default? I recommend yes.
2. Hosted video and its monthly cost. I recommend links first, and deciding after early access.
3. Who makes the three sounds. I recommend you do.

Prices and YouTube's rules were read on 2027-01-01: [Cloudflare Stream pricing](https://developers.cloudflare.com/stream/pricing/), [YouTube required functionality](https://developers.google.com/youtube/terms/required-minimum-functionality).
