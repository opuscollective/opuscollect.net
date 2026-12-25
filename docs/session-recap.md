# Session recap: what Opus could honestly show

An exploration (Bogo, 2026-12-25). **Nothing here is built.** His limits: "Do not record calls or expose private participant information." "Do not allow speculative recap functionality to delay core Session reliability."

## The idea

When a Session ends, the people who were in it can open its own page and find what they made and who with, and go on from there. It is the same address, `/sessions/<id>`, in its ended state. No new place, no pop-up, no share card.

## What existing data supports

| Part | Today | Honest? |
|---|---|---|
| Name, host, remote or studio | `open_sessions` | Yes |
| When it started | `start_at` | Yes |
| How long | `end_at` | **Only when the host pressed End.** When the call empties by itself the end is written at the next check, minutes late; with no end, four hours is assumed. Nothing records which it was |
| Who was in it | host, and accepted rows in `open_session_joins` | **Accepted, not attended.** Someone who leaves or is removed loses their row, so they vanish |
| Who was in the call | Discord, read live and kept in memory | No history, and none should be kept without asking |
| The Sound being worked on | `demo_sessions`, through `demoOfSession` | Yes. Each viewer's own access is checked on every read |
| Files added during it | `demo_files` has times, but no Session | Not without guessing |
| Message, connect | exist | Yes |

So a truthful first version is: name, host, date, the people the host let in, the linked Sound for those who may hear it, and Message or Connect. The preview of this audit already gives an ended Session the right words and a Message button. That may be most of the value.

## Rules it must keep

- Only the host and the people who were in it. Nobody else, even for a public Session.
- "In this Session", never "attended". No time per person, no speaking time, no joined or left log.
- Nothing recorded, transcribed or summarised from the call. No Discord names of people who are not on Opus.
- Blocks, ended access and a Sound's audience are read again on every view.
- No duration unless the host ended it.
- It never opens by itself and it is not a feed post.

## Backend it would need, kept apart from Session work

1. `open_sessions.ended_by` (`host`, `empty`, `limit`), written where a Session is already ended. This makes duration honest.
2. Keep the row when someone leaves (`left` instead of deleting it). This touches seats, requests, capacity and privacy checks, so it needs its own review. **The riskiest one.**
3. A nullable `session_id` on `demo_files`, set only when the uploader is in the live Session linked to that Sound.
4. Optional: one quiet notification to the people in it, "Your Session ended", linking to the page.
5. A decision on how long it stays. Today "Recent" lists 30 days.

1 and 3 need a migration (0054 or later). None of it is needed for Sessions to work, and none of it should be merged into a branch that changes starting, joining, locking or ending one. First, the Session lifecycle has to be proven against real Discord, which it has not been.

## Recommendation

Watch how people use Message on an ended Session. If they do, add 1, then 3. Leave 2 until someone asks why a person is missing.
