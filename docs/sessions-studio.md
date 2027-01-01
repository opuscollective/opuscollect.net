# Sessions as a studio you enter, run from Opus (2026-12-25)

**2026-12-31: the start screen and the room fit the window** (`native-experience.md`). Parts are in two halves (`rs__a`, `rs__b`) sized from `--stage-h`; Where (city, studio, address) and Session settings are sheets; one line under the button holds the place, an error or a restored draft in turn. Anything new that needs room goes in a sheet.

Bogo's brief of 2026-12-25: make starting a Session feel like "entering your own creative studio", find out why it is slow, and let a host run the whole Discord room from Opus. **Preview only. Nothing here is in production, and nothing has touched the real Opus Discord.** The earlier audit is `sessions-audit.md`.

## Why starting was slow

Opus waited for Discord several times in a row before it answered, then loaded a new page. Measured locally in Chromium with a simulated Discord answering in 220 ms:

| | Before | After |
|---|---|---|
| Very first start, press to room | 2,675 ms | about 350 ms |
| Later starts | about 1,240 ms | about 350 ms |
| Discord calls the member waits for | 11, then 4 | 1 (the channel) |
| Page loads between the press and the room | 1 | 0 |

What changed: the bot's standing facts are fetched while the start screen is open; the channel is made in one call with its name, size and permissions; the invitation link, notices and the bot's message happen after the answer; the room is drawn in the same page. Not included in the numbers: real database and network time, and Discord's own app opening.

## What a host can do from Opus

| Control | What happens in Discord | When Discord refuses |
|---|---|---|
| Lock, unlock | The channel stops or resumes letting new people connect. Accepted people keep their place. A locked room can still be asked for (a knock) | Nothing changes on Opus and the reason is said |
| Size (2 to 21, host included) | The channel's own user limit | Same |
| Rename | The channel's name | Discord allows two renames in ten minutes; the wait is said |
| Invite | An Opus notification and email; access to the room when they accept | |
| Remove | Disconnected, denied Connect, old invitation deleted. Back in only when the host lets them in | Said honestly when Discord did not disconnect them |
| Mute | A server mute, always lifted when they leave or the Session ends | A moderator's own mute is never touched |
| Make host | Control moves to that person in one step | Refused for someone hosting elsewhere, hiding their activity on a public Session, or whose access ended |
| End | Everyone out, channel deleted | Kept on the list and closed by the timer |

Control follows the signed-in Opus account, not the device in the call. Every action is checked against the database on the server. Each open device hears about a change and re-reads the room.

**From Discord to Opus**: name, size, lock and who is in the call are followed; deleting the channel ends the Session. A look at Discord older than Opus's last change is ignored.

**Bot messages** (in the room's own chat, silent, no mentions): locked, unlocked, size, new host. Repeats within a minute edit the last line instead of adding one.

## Limits that are Discord's

- No speaking indicators: only something inside the voice call can hear who speaks, and Opus is not in it. None are drawn.
- Nobody can be placed into a call by a website. The person's own Discord makes the last step; the bot can only move someone already in voice.
- Server owners and administrators pass every lock and limit.
- A mute or disconnect works only on someone who is in voice.
- Without the live listener, changes made in Discord reach Opus on the next check (every ten seconds while the room is open).
- Sources: https://docs.discord.com/developers/resources/guild and https://docs.discord.com/developers/resources/channel

## Choices made, for Bogo to confirm

Invite-only rooms are hidden in Discord from the start, so they have no Lock. The default is five people. A Session lasts as long as people are in the call, up to twelve hours. Renaming posts no message. The bot sends no direct messages. No guest passes and no music player inside the room (a Sound already on the Session still shows). A channel somebody else made keeps its name and size, and gets its permissions back at the end.

## Directions (`/lab/sessions`, preview and local only)

- **A, Studio light (chosen by Bogo, 2026-12-25, by card; it is what `/sessions/new` uses)**: the host's picture and the name at the centre, lit softly by that picture. Works with any photo, and the start screen becomes the room without anything jumping.
- **B, Party**: a panel of rows and tiles. The fastest to scan with many people, but it reads as a settings card.
- **C, Cover**: the photograph edge to edge. The most dramatic with a great picture; weak with an ordinary one, and names lose legibility.

## Before production

1. Bogo's pick and his word on production.
2. The bot needs **Mute Members** and **Send Messages** beside what it has. Without them only mute and the messages stop working. `/account/discord` lists what is missing.
3. One pass against real Discord. Everything so far ran against `scripts/qa-sessions/mock-discord.mjs`. The preview already has Discord keys (seen 2026-12-25: its Discord sign-in answers with the app's address), so it acts on the real server; `<preview>/api/discord/linked` must be among the app's OAuth2 redirects. Bogo agreed to test Sessions there 2026-12-25. While testing, each tester switches off "Sessions from the server" on the LIVE site's `/account/discord`: production's five-minute check does not know a preview's room and would open a public Session under their name.
4. Safari and a real iPhone, including the hand-over to the Discord app.

No migration and no new paid service.

## Checks

`scripts/qa-sessions/verify-studio.mjs` (controls, sync, bot messages, races, refusals), `verify-live.mjs` (the earlier behaviour), `tests/session-room.test.ts`, `tests/room-html.test.ts`. An independent security review found no critical and four high findings; all thirteen were addressed.
