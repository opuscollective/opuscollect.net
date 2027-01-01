# Presence, alerts and Live Sessions (Phase 1)

Bogo, 2027-01-01, sections 03 to 08. Built on a preview. Needs migrations 0057 (last active, PR 143) and 0058. 0058 is on the preview database since 2027-01-01 (Bogo's approval the same day), not on production.

## What is true, and what is chosen
| | Where it comes from | Who sees it |
|---|---|---|
| Online, Away | the page's own beat; Away after 12 minutes without a touch, Offline after 5 minutes without a beat | connections |
| In a Session | the Session itself, never a guess | each member's Session setting; a private Session has no name |
| Creating, Listening | a status the member chose, or the Discord and listening switches they turned on | connections |
| Status in their own words | the member, with an end or "Until I change it" | connections, and only while they are here |
| Do Not Disturb | the member | connections, as a mark and the words |
| Invisible | the member | nobody: they read as offline |

Only statuses, Do Not Disturb and Invisible can be chosen. Online, Away, Offline and In a Session are facts and are never offered as choices. One sheet holds all of it (`StatusSheet.astro`): your picture on Home, Status under "···" in the side bar, Settings.

**Invisible** is about being seen, **Do Not Disturb** about being interrupted. Invisible wins over everything, Discord included: no dot, no last active, no status, no Session mark, no alert about you of any kind, no Session opened in your name from a Discord voice channel. It is saved on the account, so it holds on every device. What can still be seen: what you post, a public Session you open or join (on its own page and in World's list; never in anyone's Home or suggestions), messages you send, and anyone you invite by name.

## Alerts
- **Three things, kept apart.** An alert (one pane of glass, seven seconds, never stored): comes online, starts a Session, becomes available, invites you. Notifications (the one list): schedules a Session, posts, releases. Push to a device: not built, so no permission is asked for.
- **Defaults**: "starts a session" is on, everything else is off, and "comes online" can only be chosen for one person. The bell is on a connection's card and under "···" on their profile; defaults are at `/account/alerts`.
- **The server decides** (`src/server/alerts.ts`) before anything is sent. Connections only. Blocked, revoked, invisible, Do Not Disturb, muted conversations and each choice are read at that moment. If something can't be read, nothing is sent.
- **No repeats**: an arrival is a return after 30 minutes away, then quiet for two hours. One row is claimed per person and kind, so six tabs, a reload or a second device are one arrival. Alerts arriving together become one sentence. Nothing shows over a dialog or a tip.

## Live Sessions in the feed
After the third post, after the last one when there are fewer, and first when there are none, so early access with a quiet feed still shows who is live. Real, running Sessions this member may see. Invitations first, then connections, then people followed, then others. Under Following, only the first three. Not their own, not private ones without an invitation, not an invisible host's. A public Session says "Request to join" because the host lets people in; only an invitation says "Join session". Counts refresh every 30 seconds while the page is looked at. An ended Session leaves without moving what is being read. With nothing live there is no row. The right column never repeats what the row shows.

## Where I did not follow the brief to the letter
- The title stays "Connections · 3 online": Bogo's own choice on 2026-12-31, and it is honest when people in the row are away.
- "Join" on a public Session is "Request to join".
- Following is not enough to hear about someone. Presence belongs to accepted connections.

## Checks (local Chromium, simulated Discord)
`scripts/qa-alerts/verify.mjs` (39: four accounts, real sockets), `shoot.mjs` (35: desktop and phone, light and dark), `sparse.mjs` (24: none to three posts), `scripts/qa-online/verify.mjs` (51), `tests/alerts.test.ts`. An independent privacy review found 12 things, three of them blockers; all were answered. Not verified: Safari, a real iPhone, a high refresh rate screen, real Discord.

## Known limits
- A Session scheduled earlier is not announced when its time comes, only when it was scheduled.
- Do Not Disturb has no end time yet (the column allows one). Emails follow their own switch.
- Each beat is one read and one write. At 1,000 people online all day that is about 720,000 of each a day; batch it before then.
- Turning Invisible on holds from the next request anywhere. A page someone already has open keeps what it drew until its next look (up to two minutes).

## Tracker
| Phase | Item | State |
|---|---|---|
| 1 | Presence, Invisible, Do Not Disturb, status | Completed, on preview |
| 1 | Alerts and choices per connection | Completed, on preview |
| 1 | Live Sessions in the feed | Completed, on preview |
| 2 | Session posts, "Live in a session" on posts | Planned (`docs/social-phases-2-3.md`) |
| 3 | Video posts, films, notification sounds | Planned (same file) |
| Later | Device push, alert when a scheduled Session starts | Proposed |

**Needed before early access**: Bogo's look at the preview; 0057 then 0058 on production before this code; one pass on his iPhone with a second person signed in. Nothing in Phases 2 or 3 is needed.
