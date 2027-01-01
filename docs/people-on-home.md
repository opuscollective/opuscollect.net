# People on Home: connections stay, whether or not they are online

Bogo, 2026-12-31: "Do not shrink, remove or deprioritize the Online section on Home"; "Never fabricate activity." Preview only. Nine states with example people: `/lab/people`, and on Home itself `/account/world?online=<new|one|offline|ten|fifty|live|discord|nodiscord|unavailable>` (previews only).

## What it does
- The section is called "Connections", with the number online beside it when there is one (chosen by Bogo, 2026-12-31).
- Accepted connections stay in the row when they are offline, after the people who are here. Order: live Sessions, an activity, online, then most recently active. At most 40 offline.
- The row does not rearrange while someone is using it. It updates in place and sorts again when it has been left alone.
- Resting a mouse on a face shows a card, a press keeps it. On a phone a press opens a sheet. The card holds only actions that would be accepted: Join, Message, View profile, Invite, Start a session together (`/sessions/new?with=<handle>`, connections only).
- Fewer than five connections: "People to meet" follows, from the existing suggestions. Real members only.
- When Opus cannot read who is here it says "Status unavailable" and claims nothing about anyone.

## What is said about someone offline
- "15m ago", "4h ago", "1d ago" from their own last visit, up to seven days. After that, only the name.
- Setting: "Show when I was last active", in the status sheet. On by default, for accepted connections only.
- Invisible members appear as a name with no time, the same as someone who has been away a long time. Going invisible takes effect at once, so a person watching the row at that moment could guess it. That is a trade-off to decide, not a leak of data.
- Blocked and revoked people never appear.

## Data
Migration `0057_last_seen_choice.sql` adds `member_presence.hide_seen`. Without it nobody's last visit is shown and everything else works, so the code is safe before it.

## Discord
Discord is never needed for this row, and being online on Discord alone shows nothing. What exists is "In the studio" (opt in, a closed list of music apps, only while Opus is open).

## Checks
`scripts/qa-online/verify.mjs` (who is sent what), `people.mjs` (the nine states), `shoot.mjs` (interactions), `tests/online.test.ts`. Chromium only.
