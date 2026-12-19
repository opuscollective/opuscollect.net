# Opus Insights

The admin dashboard at `/account/access` (Bogo's brief, 2026-12-19). Admins only, checked on the server by the page and again by `/api/insights`. Member management lives beside it at `/account/access/manage` (Invitations, Members, Feedback) and `/account/moderation`.

Code: `src/server/insights-data.ts` (every count), `src/lib/insights-core.ts` (pure rules, `tests/insights-core.test.ts`), `src/server/insights-cache.ts`, `src/pages/account/access.astro`, `src/scripts/insights.ts` (the chart, no library), `src/styles/insights.css`, `src/server/insight-events.ts` + `migrations/0049_insight_events.sql` (new events).

## Rules that hold everywhere

- **Unknown is never zero.** A number Opus cannot measure reads "Not measured" or sits in a "Not collected yet" block. A day before measuring began is a gap in the chart (hatched), a day with nothing is a real 0. Nothing is interpolated or estimated. If a count fails to read, the page says how many failed and that read is not kept.
- **Percentages need a base.** A change always shows its amount; a percentage only when the earlier value is at least 10 (`PCT_FLOOR`). Two groups are compared only when both have at least 20 people (`COMPARE_FLOOR`), and always as an association, never a cause.
- **Days are Central Time** (`America/Chicago`), exact across clock changes. Weeks start on Monday.
- **The team** is every account with the admin role. Counted by default; "Team left out" (`team=0`) removes them from every count.
- **Privacy.** Counts only. No message text, file, private Sound, invite-only Session, email address or search text is read. The only names shown are invitation notes and who made an invitation, which admins already see in Manage.
- Reads are kept for a minute in KV (`ins:v2:…`), fifteen minutes when a read took over three seconds. The page shows when its numbers were read; Refresh reads again.

## Definitions

| Metric | Meaning |
|---|---|
| Total creatives | Every account. "With a live profile" is the published subset. |
| New creatives / sign-ups | Accounts created in the period. |
| **Weekly Active Creatives** (proposed north star) | Distinct creatives who did at least one qualifying action in the last 7 days: published a work, added a sound, sent a contribution, made a connection (both people, when accepted), opened a Session, were accepted into one, sent or accepted a one-to-one Session request, or wrote in a conversation where both people have written. Opening the app alone does not count. |
| Active (chart) | The same qualifying actions, per day, week or month. |
| Active today | Signed-in sessions seen today. |
| Opened Opus | The once-a-day `came_back` record per member (kept since migration 0030; on production since about 2026-12-14). |
| Returning | Opened Opus in a period after the one they joined in. |
| Day 1 / 7 / 30 retention | Of creatives who joined at least N days ago and after visits began to be recorded, the share who opened Opus N or more days after joining. Nobody eligible = no figure. |
| Cohort table | By joining week, the share who opened Opus in each later week. A week that has not happened is blank. |
| New / Retained / Back again / Quiet | This week: joined this week; here last week and this week; missed last week and here this week; not here this week. |
| Funnel | The creatives who joined in the period, and how many of that same group confirmed, started a profile, published it and did a first qualifying action, with the typical (median) time from joining. Optional actions are shown separately as adoption, never as steps. Opus is invitation only: visitors without an invitation are never counted as lost. |
| Collaborations | Accepted Session joins, accepted one-to-one requests and contributions sent. |
| Milestones | 10, 25, 50, 100, 250, 500, 1,000, 5,000, 10,000, 100,000, 1,000,000. Reaching one shows a single quiet note, once per device. |
| Needs attention | Fixed rules in `attention()`: open reports, errors this week, unhandled problems, confirmed without a live profile, unconfirmed after a day, week-over-week moves of 20% or more (with the base rule), connection requests waiting three days, creatives quiet for 14 days, group comparisons. At most five, heaviest first. |

All of these definitions are Claude's proposals from the brief, for Bogo to confirm or change.

## What exists, what can be rebuilt, what needs collecting

| | Source | State |
|---|---|---|
| Accounts, confirmations, profiles, works, sounds, contributions, connections, conversations and messages (counts), Sessions, joins, requests, invitations and who used them, sign-up method, cities, specialties | Opus's own tables, with their own timestamps | **Works now, full history** |
| Opened Opus, retention, cohorts, returning | `product_events` `came_back` | **Works now, from the first recorded visit**; earlier time is shown as not measured |
| Devices, browsers | The browser description on each sign-in | Works now for people seen in the period |
| Browser errors, problems reported | `member_feedback` | Works now (an error is kept once per message, page and day) |
| Entrance visits, invitation page opens, sign-up starts, which areas members open, searches and empty searches (never the words), sounds played, failed sign-ins, refused codes, server failures, failed uploads / plays / saves / Session actions | New table `insight_events` | **Built, off.** Starts counting the day migration 0049 is applied; nothing before that day can be recovered |
| Profile views | KV counters per profile and day | Exists, not gathered into the dashboard yet |
| Referral sources and campaign tags, Discord-originated visits, slow pages, broken links, abandoned edits inside a form, growth drawn on the World globe | none | **Not built** |

## The new events (`insight_events`, migration 0049)

Columns: `name`, `user_id` (members), `anon`, `device`, `prop`, `at`. Recorded by `observe()` from the Worker entry after the response is on its way (so prerendered pages count and nobody waits), and by the search API.

- Only the fixed names in `NAMES` are kept.
- A visitor is a 16-character code from a salt that changes every day; no IP address is stored and the code cannot be followed across days.
- The device is "Phone · Safari" and nothing finer.
- `prop` is a route's shape built from Opus's own place names (`/api/demos/:id/files/:id`, `/:handle`): never a query, handle, id, invitation code or typed value.
- Area and visit events count once per person per day. Everything else counts each time, at most 30 of a kind per person per hour.
- Anything that names itself a bot, crawler, preview fetcher or monitor is left out.
- No keystrokes, no replay, no form values.

Until the table exists the code does nothing. A table with no rows still reads "not collected".

## Scale

Checked against isolated fixture databases of 0, 4, 100, 10,000 and 1,000,000 members (`scripts/qa-insights/`): every figure matched numbers worked out separately at each size. A view reads in about 0.1 s at 100 members and 0.3 to 0.5 s at 10,000. At 1,000,000 the heaviest views take 16 to 27 seconds locally, because every count reads the live tables. Before Opus is in the hundreds of thousands, move the per-day counts into a small daily summary table filled by the existing five-minute timer (a migration and a production config change: ask Bogo). Counts that take over 1.5 s are named in the Worker log (`insights slow`).

D1 allows five SELECTs in one compound statement; longer unions are nested (`unionAll`).

## Checks (local only, never against real data)

```bash
scripts/qa-insights/make-db.sh /tmp/ins-fx/base          # an empty, fully migrated, isolated database
python3 scripts/qa-insights/seed.py                      # 0, 4, 100, 10000, 1000000 members + expected.json each
npx wrangler dev --port 8801 --persist-to /tmp/ins-fx/100
T=$(python3 scripts/qa-insights/member-token.py /tmp/ins-fx/100)
node scripts/qa-insights/verify.mjs http://localhost:8801 /tmp/ins-fx/100 $T      # numbers, permissions, timings
node scripts/qa-insights/interact.mjs http://localhost:8801 qa-insights-token-100  # chart, switching, widths, dark
node scripts/qa-insights/shots.mjs http://localhost:8801 qa-insights-token-100 /tmp/shots overview 1440,390 light
```

Fixtures exist only in those throwaway folders. No fixture code or sample row is in the product. `expected.json` belongs to the database seeded in the same run. Browsing a fixture as a member writes events into it; clear `insight_events` before `verify.mjs` again.

Not verified: Safari, a real iPhone, the deployed preview, production.
