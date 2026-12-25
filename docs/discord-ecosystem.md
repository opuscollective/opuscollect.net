# The Opus Collective Discord

Bogo's brief, 2026-12-24: more roles, onboarding that leads to Opus, sign-up from inside Discord, everything connected, "an extension of Opus". The words, roles and channels live in `src/data/discord-server.ts`; this file holds the reasons, how it runs, and what only the owner can do.

**Site and Discord.** Identity, work, credits, connections and Sessions live on Opus. Conversation, voice, talks and workshops live in Discord. Neither repeats the other.

## Status

| | |
|---|---|
| Built, checked against a simulated Discord | Server page, bot commands, profile preview, open Sessions, Blueprint, Opus panel, role sync, Core Collective invitations, capacity |
| Never run against real Discord | All of the above |
| Prepared copy, nobody has posted it | Onboarding questions, Server Guide, standards, feedback prompts |
| Seen only from public pages | Member count, features, categories, description. The bot's first read of roles and channels happens after release |
| Not built | See "Later" |

Public facts on 2026-12-24: 2,171 members, about 290 online, Community, Discoverable, Onboarding with questions, Server Guide on, 10 boosts (tier 2: a Stage holds 150 video viewers), verification level 2, the public invite opens `#rules`, the server widget is off.

## What happens to each part

| Part | Decision | Why |
|---|---|---|
| Server name, description, tag, discovery, boosts | Preserve | Already says what it should |
| Remote Sessions, Lobby, locks, Continue with Discord | Preserve | Built and working in Opus |
| People, history, existing channels and roles | Preserve | Opus never deletes; what the plan doesn't name is the owner's call |
| `#rules` as the landing channel | Refine | Lead with what this is and the Opus panel, then five standards |
| Onboarding questions | Refine | They sort people for Discord only; three questions now also say what they make and want |
| Specialty roles | Consolidate | Eight families from the Opus specialties, not one per instrument or genre |
| Feedback Wednesdays | Extend | A forum with four optional prompts, open all week |
| Role sync, commands, panel, profile preview | Introduce / Integrate | The missing link between the two |
| Speaker, Educator, Mentor, Workshop Host | Consolidate | One role, Guide, given by hand |
| "Early Access" role | Not created | Opus Member already says it, and is true after launch too |
| Level, activity and popularity roles | Retire, by the owner | They rank presence, not craft. Nothing in Opus touches them |

## Roles (18)

| Family | Roles | Given by |
|---|---|---|
| Team | Opus Team, Moderator | People. Opus can never be pointed at them |
| Membership | Opus Member | Opus |
| Membership | Core Collective | People. Opus only reads it |
| Recognition | Founding Creative, Guide | People |
| Recognition | Opus Verified | Opus, for members who are Verified and chose to be shown |
| Specialty | Artists, Producers, Writers, Musicians and DJs, Engineers, Visual Creatives, Fashion and Beauty, Industry | The member in onboarding, or Opus with their yes |
| Notifications | Opus news, Sessions, Collaborations | The member |

No role for a city, genre or instrument: 250 is Discord's limit and people already search those on Opus.

### Permissions

| | Everyone | Core Collective | Moderator | Opus Team | Opus bot |
|---|---|---|---|---|---|
| welcome, announcements | Read | Read | Read | Post | Post in welcome |
| general, feedback, collaborate, workshops | Read, post | Same | Same, manage messages | Same | None |
| Session rooms | Join | Same | Same | Same | Make, lock, move, remove its own |
| Stage | Listen, ask to speak | Same | Moderate | Moderate | None |
| core-collective | Hidden | Read, post | Read, post | Read, post | None |
| team | Hidden | Hidden | Hidden | Read, post | None |

The bot needs View Channels, Connect, Manage Channels, Create Invite, Manage Roles, Move Members, and Send Messages with Embed Links in `welcome`. Never Administrator. Keep its role below Opus Team and Moderator, above the roles it gives.

## Copy

**welcome.** "Welcome to Opus Collective. A creative network for people serious about their craft. Discover talent, build meaningful relationships, develop your skills and create alongside people who share your ambition. You bring the talent. We provide the blueprint." The bot posts it with three buttons.

**Standards.** Respect the person and the work. Give feedback that helps: say what works, then what you would change. Share with a reason, not to advertise, and ask before you message someone privately. Unreleased music stays here; never repost, sample or record it without a yes. Credit the people you create with.

**Feedback post guideline.** What are you working on? What stage is it at? What do you want feedback on? What are you trying to accomplish? (All optional.)

**About line for later use.** "Talent is everywhere. Access isn't. Opus Collective exists to change that."

Onboarding questions, their answers and the Server Guide are in `src/data/discord-server.ts` and on the server page.

## How people move

- **New person, no invitation**: onboarding, `welcome`, My Opus. While Opus is private they see how to enter an invitation; after launch the same button says Create my profile (it follows `EARLY_ACCESS`).
- **Core Collective**: an admin chooses the role and opens invitations. Each holder presses My Opus and gets their own link: one use, 14 days, one per Discord account, up to the limit. Sign-up still asks for terms, 18+, and a confirmed email. Someone already on Opus gets none, even after disconnecting.
- **Already on Opus**: My Opus, "I'm already on Opus", Connect. Nobody leaves or rejoins.
- **Leaving**: disconnecting, deleting the account or losing access removes Opus Member and Opus Verified. A specialty role stays, because it can be the member's own onboarding answer.

## Privacy

- **Opus Member shows the whole server who has an Opus account.** That is what turning on "Roles follow Opus" means, and the page says so first. Connected members read it on their Discord page.
- A profile preview, Opus Verified and a specialty role from Opus need the member's own switch, "Show my Opus profile", off by default. Previews also need the person asking to be a connected member, a published profile, "Show me in World", and no block either way. Every refusal reads the same.
- Bot answers are seen only by the person who asked. The bot reads no messages and messages nobody.
- `/sessions` lists public remote Sessions to members only, never a room's link.

## How it works

- `/account/access/discord` (admins): reads the server and compares. Its few buttons each do one thing and ask first. No code in it deletes or edits an existing role or channel.
- `/api/discord/interactions`: Discord calls it; refused unless Discord signed those exact bytes within five minutes. "Turn on" sets this address on the app and adds the five commands.
- Settings are one KV document, `dc:server:v1`. A member's yes is `dc:card:<user>`. Removals waiting for Discord are `dc:clear:<discord id>`. A disconnected Discord is remembered as an existing member's in `dc:was:<discord id>`, until that account is deleted. The note on a bot invitation keeps the Discord name and id, so nobody gets a second.
- Role sync runs on connect, disconnect, access changes and My Opus, never delaying them by more than 1.5 seconds, and four members at a time on its own timer (`2-59/5 * * * *`). It refuses a role with any permission everyone else lacks, in the server or in one channel, another app's, or one above the bot, checked again each time.
- No migration. **To switch all of it off**: turn off the two switches, and clear Interactions Endpoint URL in the Developer Portal.

| If | Then |
|---|---|
| Discord is down | Opus works; roles catch up on the timer |
| Someone renames or deletes a chosen role | Rename: nothing changes. Delete: Opus stops using it |
| Two people press at once | One invitation, one role; the database decides |
| Channels pass 60, 75, 85, 95 percent of 500 | The page says so, stronger each time. Opus removes only rooms it made |

Checks: `tests/discord-ecosystem.test.ts`, `scripts/qa-discord/verify.mjs`.

## Owner's checklist, in order

1. Approve the release. Nothing changes in the server.
2. Open Manage, Discord. Read the plan beside the server. Press **Copy the read-out** and paste it into the project so the "other" channels and roles can be sorted properly.
3. In Server Settings, Roles: put the Opus bot's role below the team's and above the ones it gives. Turn off Administrator if it has it.
4. On the page: choose or make Opus Member, Core Collective, Opus Verified, and the specialty roles.
5. Turn on bot commands. Try `/opus` yourself, connected and from a second account.
6. Rewrite `welcome`, then post the panel there.
7. Turn on Roles follow Opus.
8. Server Settings, Onboarding: enter the three questions and the Server Guide.
9. Give Core Collective to the right people, then open invitations. Tell them in their own channel.
10. When you end someone's access on Opus, take Core Collective away from them in the server too: Opus can't recognise a person who never connected their Discord.
11. Only then rename, merge or archive old channels, a few at a time, with a note in the channel first.

**Public launch**: `EARLY_ACCESS` off, invitations switch off, panel unchanged. Everything else follows by itself.

## Talks and workshops, later

Events are off on the Opus site, so these live in Discord: a scheduled event, the Stage, a short written summary in `workshops`. Five kinds under one name: education, industry access, creative development, collaboration, culture. Song Wars stays occasional. No paid platform. No recording unless every speaker agreed beforehand and the room is told. Judge a session by what came after it (Sessions opened, works finished, people connected), not attendance.

## Known limits

All switches share one stored document: two admins pressing at the same second can overwrite each other, so look at the page after changing it. The timer closes the invitations within half an hour if Core Collective becomes a pickable onboarding answer; that one step has not been run in a test.

## Cost

Nothing new to pay. It runs on what Opus already uses. Not used: boosts, paid bots, outside databases, paid APIs.

## Later

- **Next**: search from Discord, feedback that links a post to a Sound, the notification choices in Opus settings, the read-out of join sources.
- **After that**: digests, a collaboration board fed by Sounds seeking people, Song Wars tools, a Discord Activity.
- **Blueprint case studies**: a story needs a goal, what was done, what changed, the evidence and the person's written yes. The founder's own release story is **not published**: it holds private numbers and needs his explicit yes.
- **Deferred**: voice inside Opus, anything paid.

## Before anything is added (Bogo's product acceptance principle, 2026-12-24)

1. Does this help a creative accomplish something meaningful?
2. Does it simplify a process that was previously difficult?
3. Does it improve access to knowledge, people, tools or opportunities?
4. Can someone understand how to use it at first glance?
5. Does it provide a clear next action?
6. Can existing functionality accomplish this more simply?
7. Does it strengthen the creative community?
8. Does it contribute to someone's long-term creative development?
