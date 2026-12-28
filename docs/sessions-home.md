# Sessions, a place of its own

Bogo's brief, 2026-12-26: Sessions becomes "a dedicated destination within Opus with its own identity, atmosphere and functionality"; "opening an Xbox party menu and seeing what your friends are doing, elevated through Opus's own premium creative identity"; "without manufacturing activity". His directive of 2026-12-28 made Party the foundation and Sessions one system with Discord. Preview only until he approves. Migration 0056.

## Where things are
| What | File |
| --- | --- |
| The page (`/sessions`, `?tab=upcoming`, `?tab=past`) | `src/pages/sessions/index.astro`, `src/styles/sessions-home.css` |
| Order, sections, filters, actions (pure, `tests/sessions-home.test.ts`) | `src/lib/sessions-home.ts` |
| Markup, shared by page, script and playground | `src/lib/sessions-home-html.ts` |
| What one member may be sent | `src/server/sessions-home.ts`, `GET /api/sessions/home` |
| Behaviour | `src/scripts/sessions-home.ts` |
| Playground, example people only | `/lab/sessions-home?d=rooms\|party\|rows&s=<state>&t=dark\|light` |

`/world?show=sessions` leads to `/sessions` (Worker, and World itself for a page already open). World keeps its Live pins, the live bar and the pop-up. `/sessions` loads no map.

## Live
Party: each Session is a line of faces, its name, its host, how long, how many, and one way in. Two lists, Connections and Public; search and filters only when there are enough. In a Session, the page is the list on the left and your room on the right, lit by its people; on a phone your room is the first card and opens as a screen. Looking at another Session never moves you out of a call. With nobody live there is one Start Session and who is online.

An action is always one the server accepts: Return, Join, Ask to join, Asked, or none on a full or private room.

## One system with Discord
| Who decides | What |
| --- | --- |
| Discord | that the room exists, who is in the call, name, size, locked, hidden |
| Opus | host, invitations, requests, description, plan, history |

- `src/server/session-sync.ts` takes the whole picture from the listener (`gateway-room.ts`) a moment after any change, once a minute, and after every reconnect. `src/server/rooms.ts` holds the one record of a room (`session_rooms`).
- **Scope**: `discord_scope`, chosen by an admin at `/account/access/discord`. Empty = nothing from Discord is shown. The lobby, the AFK room and rooms the bot can't see are never Sessions.
- **Access**: Open (unlocked), Ask to join (locked), Private (hidden). A lock made in Discord on a room Opus did not make is undone in Discord only.
- **A room made in Discord** becomes a Session after somebody has been in it for six seconds. Its host is who Discord says owns it, else the first person there. A host with no Opus account lives in `discord_sessions`; linking moves the same Session, same address, to their account.
- **People without Opus** are `discord_people`: a name, a picture through `/api/sessions/face/<random>`, members only. The host acts on them by a random key made for that Session. Records nobody claimed go after 12 months.
- **Linking** (`discord_links`): one Discord to one Opus account, both ways, by Discord's id. Someone else's link is refused, never moved. History is claimed only where nobody has it.
- **Ending**: Opus deletes only rooms it made. An occupied call is never ended by a sweep, up to twelve hours.
- If Discord can't be asked, nothing is claimed: what is known stays, an action says it didn't work.

## The bot
Permissions, and nothing more (never Administrator): View Channels, Connect, Manage Channels, Create Invite, Manage Roles, Move Members, Mute Members, Send Messages. `/account/discord` names what is missing. Manage Roles is what lets Opus set who may enter a room; its role must stand above none of the team's.
The listener connects when a Session is wanted and sleeps otherwise; on production a five-minute check wakes it for a room somebody opened in Discord. `DISCORD_GATEWAY=always` keeps it on: every room appears within seconds, for about 10,800 of the free plan's 13,000 GB-seconds a day. Bogo's decision; off. `DISCORD_GATEWAY=0` turns it off.

## Going live, and back
1. Migration 0056 on the database first. The code works without it, as before.
2. The code. Links and running rooms move over by themselves, once.
3. An admin chooses the categories.
Back: put the earlier version of the Worker live again. The new tables are left alone and Discord links are kept in both places. Rooms running at that moment are not known to the older code: go back when no Session is live, or delete those channels by hand. Clearing the chosen categories alone takes every Discord-made room off Opus without a release.

## Upcoming
Invitations, then the member's days, then public ones. A place in another zone shows its own time first and "your time" beside it. A day in the strip narrows the list; an empty day opens the start screen on that day. "Add to your calendar" is the private feed, which now carries Sessions hosted or joined, with their end and never the address. Half an hour before, the host and everyone in it get one notification, unless the Session was made less than an hour ahead.

## Past
Only Sessions the member hosted or was in: people, day, about how long, place, a Sound they may still hear. Never spots or a way in. **Start again** opens the ordinary start screen with the name and its people standing first, none chosen; nobody hears anything until the member picks them and starts. Someone who wasn't in it gets the ordinary start screen.

## Who is told what
- A private Session reaches its host, the people in it and the people invited, and nobody else in any form.
- A listing names its host. Anyone else is named only as their own setting allows (`activityFor`); the count stays true.
- Blocked either way, ended access or unconfirmed: not listed. Still in a Session together: the person is not named.
- The block list can't be read: nothing is sent. The settings can't be read: nobody else is named.
- Mutual counts follow the host's own audience for Connections. This was fixed at the source (`mutualCounts`), so Search and suggestions follow it too; before, they read an older switch.

## Chosen here, for Bogo to confirm
One press starts as Ask to join; no connections-only level; six seconds before a Discord room is a Session; twelve months for unclaimed records; the reminder and its half hour; "Made with" on Past.

## Checks
Run one after the other, never together, against `scripts/qa-sessions/mock-discord.mjs`: `verify-sync` (68: both directions, scope, guests, linking, reconnects), `verify-guard` (29: every finding of two reviews), `verify-studio` (133), `verify-live` (119), `verify-home` (42), `shoot-sync` (the page while each side changes the other). Local Chromium and a simulated Discord only. **Not verified: real Discord, Safari, a real iPhone.**
Known: with many Sessions, a member's own list stops at 20 ahead.
