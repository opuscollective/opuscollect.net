# Sessions and Discord audit (2026-12-15)

> Superseded in part on 2026-12-28: how rooms, access and people are kept, and what the bot needs, is `docs/sessions-home.md`.

Superseded in part by `sessions-studio.md` (2026-12-25).

Thread "Fix Sessions and live presence". Bogo's briefs of 2026-12-15: the Sessions functional audit and "Live Presence, Session Awareness & Discord Integration".

## What was tested, and how

| | Simulated | Real |
|---|---|---|
| Discord | `scripts/qa-sessions/mock-discord.mjs`, a local stand-in that answers with Discord's status codes and error bodies | **Nothing.** The build sandbox cannot reach discord.com. |
| Devices | Chromium emulation at 390 and 1440 | No real phone |
| Data | Local D1 and KV, fixture members | No production data was read |

`verify-live.mjs` (simulated Discord, REST and Gateway): 124 pass, 0 fail (127 with the go-to-sleep check). `verify.mjs` (no Discord keys): 154 pass, 0 fail. Unit tests: 324 pass. Not exercised: the OAuth link hand-off through the mock, Discord fully down.

## The lock error

Most likely cause on the live server: the Opus bot lacks **Manage Roles** in the Opus Discord, so Discord refuses the permission change (403, code 50013). Opus only said something vague. Code defects found and fixed on the way:

1. The bot's own user id was assumed to equal the application id.
2. The bot denied everyone Connect before making sure it kept its own access, so it could lock itself out and never unlock.
3. A voice channel deleted in Discord was never noticed; lock kept failing forever.
4. Discord's error codes were not read, so every failure looked the same.

Now: the bot's access is written first, each step reads Discord's answer, a missing permission is named in plain words ("The Opus bot needs Manage Roles in the Opus Discord"), a deleted channel is forgotten and reported, and an admin sees the bot's permission list at `/account/discord` before anyone hits the error.

**To confirm on real Discord (Bogo):** the bot needs View Channels, Connect, Manage Channels, Create Invite, **Manage Roles**, **Move Members**. Then lock a live room once.

## Findings by control

| Control | Finding | State |
|---|---|---|
| Create, start now | Worked; a Discord-held Session could be opened by a host with no Discord link | Fixed: host must be linked and in the server |
| Schedule | Worked | Unchanged |
| Join / ask to join | A full or locked Session still took requests | Fixed |
| Accept an invitation | Invitation was spent even when Discord refused | Fixed: kept on refusal |
| Leave | Host could "leave" their own Session; room access stayed after leaving | Fixed |
| Lock / unlock | See above | Fixed (simulated) |
| Invite | Worked | Unchanged |
| Remove a participant | Only "remove from call" existed | Added Remove (Session and call) |
| Voice sync | 20 s poll, call list lost on any Discord hiccup | 10 s poll, last list kept on 429 / 5xx, mute and deafen shown |
| Visibility | Invite-only never listed | Unchanged, re-verified |
| Presence | Only public Sessions, no audience control | In Session presence, audience setting, private Sessions masked |
| End | Worked | Unchanged; dock and lists update at once |
| Demo on a Session, requests | Worked | Shown on the active Session card |
| Posting in a Session | General posts and feed inside Sessions | Removed from the page; the API answers 410; tables and old posts kept |
| No Discord | Host can use their own link; everything else in Opus works | Verified (simulated) |

## What a member sees now

- **In Session block**: desktop rail above the member's row; phones a bar on the tab bar; survives navigation, refresh and reopening; can be minimized. Return, Leave or End.
- **Sessions** opens on the member's active Session: name, live time, people, capacity, Open / Locked / Private, Demo, Return, Lock, Leave or End; then Yours, Live now, Coming up, Recent.
- **Presence**: red ring and "Hosting" / "In Session" on profiles, World, Discover people, Network, Messages, Groups. Setting "Show when I'm in a Session": Everyone on Opus, Connections only, Nobody. A private Session shows outsiders only "In a private Session": no name, people, Demo or link. The most restrictive rule wins.
- **Discord onboarding** `/sessions/connect`: Connect Discord, Join Opus Collective, Enter; finished steps are skipped; link and server membership are checked on the server.

## What Discord can and cannot give

- With the bot token over REST (what Opus uses): who of the **linked** members is in a channel, mute, deafen. Asked every 10 seconds while a Session page is open.
- Through the live Gateway connection (built, on demand, see below): instant join / leave / move events, and people in the call who never linked Discord, by their Discord name.
- Not available at all on Workers: **speaking indicators** (needs the bot inside the voice call). Not built, not simulated.
- Discord OAuth gives identity and server join only; it never reports voice activity.

## Real-time call list (built 2026-12-15; Bogo chose "On demand, free")

One instance of the existing Durable Object class (`discord-gateway`, code in `src/server/gateway-room.ts`, pure rules in `src/lib/discord-gateway.ts`) holds an outbound connection to Discord's Gateway. No new service, no new class, no migration, no new bot permission (the Guild Voice States intent is not a privileged one).

- **On demand.** The Worker tells it "wanted until" whenever a Session room is live: when a room opens, from the five-minute timer while a live room exists, and on each read of a call list (seven minutes each, fifteen at most). With nothing wanted it closes the connection and sets no alarm, so it costs nothing. While wanted an alarm every 25 seconds sends the heartbeat and reconnects.
- **What it keeps**: who is in which voice channel of the Opus server, mute and deafen, in memory only. Nothing is written anywhere; a reconnect always starts fresh from Discord's own snapshot.
- **The call list** (`callPeople`) reads it first: linked members by their Discord id, everyone else in the channel by their Discord name ("On Discord"), bots left out. No picture (asleep, connecting, refused) = the old path, asking Discord directly, so nothing depends on the listener.
- **The Session page** opens a socket at `/api/sessions/socket?id=` (same origin, signed in, and only for a live Session this member may see; anything else is 403, 401 or 404). The socket carries one letter, "v", meaning "ask again"; the page then calls the ordinary API, where the privacy rules live. The 10-second poll stays as the fallback.
- **Failure**: a dropped connection is retried after 2 s, doubling to 5 minutes. A final refusal from Discord (bad token, intents not allowed) is remembered in the object's storage and not retried for an hour; the admin line "Live call list" on `/account/discord` says Connected, Connecting, Asleep or why not.
- **Switch**: `DISCORD_GATEWAY=0` turns it off without a code change.
- **Cost** (Cloudflare bills 0.128 GB for every second the object is awake; free plan 13,000 GB-s a day, shared with Global chat): one hour of live Sessions is about 460 GB-s, so about 28 hours of awake time a day would be needed to pass the limit; in practice the ceiling is "a Session live around the clock" = 85% of the allowance. If Sessions run most of the day, move to Workers Paid ($5 a month, 400,000 GB-s included). Identify calls are limited by Discord to 1,000 a day; the backoff keeps a failing connection far under it.
- **Simulated only**: the mock speaks the Gateway protocol (Hello, Identify, Ready, Guild Create, Voice State Update, heartbeats, close codes). Never run against real Discord. First real check: start a Session, open `/account/discord` (should read Connected), join and leave the call from a second account and watch the list change at once.

- **Independent review of the listener** (2026-12-15, a separate reviewer given the diff): no critical or high findings; the object cannot be reached from outside, the socket route's checks hold, the token is never logged or sent to a browser, nothing about voice is stored. Fixed before release: the page reconnected with no pause (now 5 to 10 s plus a growing wait, counted afresh only after a minute connected); a connect-then-drop loop could spend Discord's daily connections (now at most 150 a day, kept in `gw:ids`, and failures are forgiven only after five stable minutes); rooms written before this release could keep it awake for a Session days ahead (they are skipped by the timer); a just-changed list could be answered from a one-second memory (now a quarter second); the listener's routes answer only on its own instance; Discord's own heartbeat interval is followed; listening pages are let go when it sleeps. Open, known: someone watching a public Session's page learns *that* the call changed (never who) even when the person who joined hides their activity; a very large server snapshot (over 1 MiB) would never load and the list would stay on the ten-second check.

Sources: Cloudflare Durable Objects pricing (developers.cloudflare.com/durable-objects/platform/pricing/), changelog 2026-06-19 "Outbound connections keep Durable Objects alive", Discord Gateway documentation.

## Independent review (2026-12-15, a separate reviewer given only the code)

No critical or high findings. Fixed before release: a participant who chose Connections only or Nobody was still named and pictured in a Session's people lists to outsiders (now only people showing activity to everyone are drawn for someone outside the Session; counts stay); the locked-rooms lookup ran a storage list on busy pages (now at most every 30 seconds); the Discord gate could write a removed link back (membership now has its own key); the In Session block could show the previous account's Session after sign-out (cleared at sign-out); lock and remove-from-call answered a non-host 403 instead of 404.

Open, known: the audience setting is stored in one shared document, so two saves in the same instant can drop one (rare; moving it to a table needs a migration); a setting change can take up to about a minute to show everywhere; a blocked member inside the same public Session still appears in its call list.

## Needs live Discord or Bogo

1. Grant the bot Manage Roles and Move Members; check the list at `/account/discord`.
2. One real pass: start, join from a second account, lock, try to join from a third, unlock, remove from call, end.
3. Real-time list: confirm on real Discord that `/account/discord` reads Connected during a Session and the list changes at once.
4. Real iPhone check of the Session bar over the tab bar.

## My choices, for Bogo to confirm

A private Session shows "In a private Session" (ring, no details) instead of nothing; the audience defaults to Everyone on Opus; locking also stops new requests to join; lock is offered only for Discord rooms; tapping someone's ring to open their Session is left for later; Sessions stays inside World's panel.
