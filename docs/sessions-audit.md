# Sessions and Discord audit (2026-12-15)

Thread "Fix Sessions and live presence". Bogo's briefs of 2026-12-15: the Sessions functional audit and "Live Presence, Session Awareness & Discord Integration".

## What was tested, and how

| | Simulated | Real |
|---|---|---|
| Discord | `scripts/qa-sessions/mock-discord.mjs`, a local stand-in that answers with Discord's status codes and error bodies | **Nothing.** The build sandbox cannot reach discord.com. |
| Devices | Chromium emulation at 390 and 1440 | No real phone |
| Data | Local D1 and KV, fixture members | No production data was read |

`verify-live.mjs` (simulated Discord): 104 pass, 0 fail. `verify.mjs` (no Discord keys): 154 pass, 0 fail. Unit tests: 312 pass. Not exercised: the OAuth link hand-off through the mock, Discord fully down.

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
- Not available without a live Gateway connection: instant join / leave / move events, and people in the call who never linked Discord (only names from the public widget).
- Not available at all on Workers: **speaking indicators** (needs the bot inside the voice call). Not built, not simulated.
- Discord OAuth gives identity and server join only; it never reports voice activity.

## Real-time proposal (not built; Bogo's decision)

One instance of the existing Durable Object class holds an outbound connection to Discord's Gateway (voice-state events only). No new service, no new class.

- Cloudflare bills a Durable Object 0.128 GB for every second it is awake. Always on = about 11,060 GB-s a day, 85% of the free plan's 13,000 a day (shared with Global chat; over the limit, chat fails). On Workers Paid ($5 a month, 400,000 GB-s included) always-on fits.
- **Recommended: on demand.** Awake only while at least one Session room is live, woken by Start session and the five-minute timer. A few hours of Sessions a day stays well inside the free plan. Cost: $0 now; move to $5 a month when Sessions run most of the day.
- An outbound connection keeps the object awake for at most 15 minutes, so the existing timer must nudge it; a dropped connection resumes with Discord's resume protocol.
- Needs only the Guild Voice States intent (not a privileged one, no Discord approval) and a production deploy.

Sources: Cloudflare Durable Objects pricing (developers.cloudflare.com/durable-objects/platform/pricing/), changelog 2026-06-19 "Outbound connections keep Durable Objects alive".

## Independent review (2026-12-15, a separate reviewer given only the code)

No critical or high findings. Fixed before release: a participant who chose Connections only or Nobody was still named and pictured in a Session's people lists to outsiders (now only people showing activity to everyone are drawn for someone outside the Session; counts stay); the locked-rooms lookup ran a storage list on busy pages (now at most every 30 seconds); the Discord gate could write a removed link back (membership now has its own key); the In Session block could show the previous account's Session after sign-out (cleared at sign-out); lock and remove-from-call answered a non-host 403 instead of 404.

Open, known: the audience setting is stored in one shared document, so two saves in the same instant can drop one (rare; moving it to a table needs a migration); a setting change can take up to about a minute to show everywhere; a blocked member inside the same public Session still appears in its call list.

## Needs live Discord or Bogo

1. Grant the bot Manage Roles and Move Members; check the list at `/account/discord`.
2. One real pass: start, join from a second account, lock, try to join from a third, unlock, remove from call, end.
3. Decide the real-time option above.
4. Real iPhone check of the Session bar over the tab bar.

## My choices, for Bogo to confirm

A private Session shows "In a private Session" (ring, no details) instead of nothing; the audience defaults to Everyone on Opus; locking also stops new requests to join; lock is offered only for Discord rooms; tapping someone's ring to open their Session is left for later; Sessions stays inside World's panel.
