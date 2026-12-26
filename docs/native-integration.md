# Native operating system integration (long-term roadmap)

Bogo 2026-12-25: Opus should "extend beyond the application itself" (Dynamic Island, Live Activities, widgets, interactive notifications, calendar, deep links), through "a unified activity lifecycle that can support multiple creative activity types rather than building separate systems for each feature". "Do not prematurely build a native application or simulate operating system functionality within the website."

**Status: direction only. Nothing here is built.** Research, sources, app comparison and roadmap: https://claude.ai/artifact/GRhtuAhLmfSMUxZhsLp2CU. Which app, earlier: https://claude.ai/artifact/3Ri7zSY2b3LPZiaGHD7uHo.

## The lifecycle

requested, upcoming, active, ending, completed; canceled from any of the first three. **Derived, never stored**: a pure function of start, end, status and now. An activity with no planned end never shows time left and never enters `ending`. "Active" also needs the source's own rule (a Session with no end counts for four hours; an emptied room has ended).

One adapter per kind returns one shape: `kind, id, title, href, startAt, endAt, zone, state, people, action, privacy, version`. Every surface reads only that shape. Do not call the module `activity.ts`: that name is the feed's.

| Kind | Source | Watch for |
|---|---|---|
| Studio booking | `bookings` | no completed status (derive from `end_at`); guests have no `user_id`; remote projects may have no end |
| Session | `open_sessions`, `activeSession()` in `session-live.ts` | `end_at` may be null; private titles |
| Session request | `session_requests` | an accepted one creates a Session: never show both |
| Event, webinar | `events`; webinars do not exist | events are off (`EVENTS_ENABLED`) |

`futureFor()` (`src/server/future.ts`) is the seed for "what is next"; it lacks Sessions the member hosts or joined directly.

## Rules that apply now

1. Anything new with a time has a start, an end where known, an IANA zone, a status and a permanent address.
2. It announces itself through `notify()`. Push will be another delivery of that call, never a second system.
3. It appears in the calendar feed.
4. A locked screen is public: kind, time and public studio name by default. Addresses, people and private titles only if the member turns them on.
5. Clocks run on the device from `startAt` / `endAt`. Never plan a push per minute.
6. No imitation of the Dynamic Island, Lock Screen or widgets inside the website.

## Gaps to close first (stage 1, needs no app and no migration)

- `src/server/calendar.ts` writes timed items as one hour (events two) instead of their real end.
- `src/lib/ics.ts` has no `STATUS:CANCELLED` or `SEQUENCE`, and `esc` does not escape semicolons (`'\;'` equals `;`; the test has the same slip).
- Session and booking changes are saved in several files (`open-sessions.ts`, `session-control.ts`, `session-requests.ts`, `discord-link.ts`, `reports.ts`, `bookings.ts`) with no shared "this changed" signal. Cron runs every five minutes, too late for a start or an ending.

## Later, each behind Bogo's OK

- Push subscriptions and device keys: a migration. Widgets and App Intents get a limited, revocable key per device, never the session cookie.
- `/.well-known/apple-app-site-association`: needs the Apple team id. The path is already open in `private-access.ts`; it must answer without a redirect.
- Apple Developer Program: paid. APNs from the Worker is unproven: test it first, with token auth.
- Apple's limits: 8 hours active, 4 KB, no network inside a Live Activity; our Sessions can run 12 hours.
- App review risks: more than a website (4.2); must work without another app (4.2.3, Sessions use Discord); paid webinars for many people need in-app purchase (3.1.3).
