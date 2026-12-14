# Staff demo completion tracker

**Target: staff presentation, Friday 2026-12-18, 7:30 PM Central.** Staff must be able to make real profiles and move around the product by themselves.

This is the continuation record for the thread "Complete Opus for the staff demo". If the lead model changes (Fable to Opus), resume from this file: read CLAUDE.md Part 1, then this table, then continue with the first row that is not Done.

## Ground rules
- Branch: `claude/project-thread-wgakzl`, built on `claude/project-thread-umqwou` (PR 51), which contains the release branch `claude/project-thread-4jkmpp` (PR 44). PR targets `umqwou` (or `4jkmpp` once 51 merges). Never `main`, never a deploy.
- Other threads: "Release Opus to production" owns PR 44 and production; "Redesign the Opus Profile" owns PR 51. Do not redo their work; build on it.
- New migrations start at **0047**, preview D1 only, only with Bogo's OK. Production D1 is empty and stays untouched.
- Sandbox cannot reach workers.dev, Discord, Spotify or Apple: those paths are "Implemented" at best until checked on a preview.
- Status words: Implemented / Locally verified / Preview verified / Production verified / Blocked / Outstanding.
- No new product areas. No payments. No brand or homepage-hero changes.

## How the work is run
- Lead (Fable): reconciliation, delegation, review, merge, final acceptance.
- Agents work in isolated git worktrees on local branches `demo/<stream>`, commit there, never push. The lead reviews each diff, merges into `wgakzl`, runs `npm test` and `npm run build`, pushes.
- An agent's "done" is not done until an agent that did not write it (or the lead) has verified it.

## Baseline (2026-12-14 05:35Z, commit b65f8ad)
- `npm test`: 234 pass, 1 skipped. `astro check`: 0 errors, 0 warnings.

## Workstreams

| # | Stream | Pri | Agent | Owns (files) | Status | Verified | Blockers |
|---|---|---|---|---|---|---|---|
| 1 | Security, authorization, privacy, uploads, rate limits | P0 | Opus | `src/server/auth*`, `middleware.ts`, `private-gate`, account, media, profiles/world/directory APIs, demos, services, admin | Wave 1 running | | |
| 2 | Sessions, Discord, connections, messages, notifications | P1 | Opus | `src/server/open-sessions.ts`, `discord*`, `connections`, `messages`, `chat`, `/api/sessions`, `/api/connections`, `/api/messages`, `/sessions/*` | Wave 1 running | | Real Discord needs a preview with keys |
| 3 | Works, music résumé, onboarding (Journey A) | P1 | Opus | `src/server/releases.ts`, `works-*`, `/works/*`, `/api/works/*`, `start.astro`, sign-up and sign-in pages (not `auth.ts`) | Wave 1 running | | Spotify / Apple need a preview |
| 4 | Design system consistency and responsive pass (320 to 1920) | P2 | Sonnet | `src/styles/*`, page style blocks outside `[handle].astro` and World | Wave 1 running | | |
| 5 | Baseline QA: journeys A to E in a real browser, defects list | QA | Sonnet | `scripts/qa-journeys/` only (no product code) | Wave 1 running | | |
| 6 | World and discovery (cards, back to map position, phone, performance, privacy of responses) | P1 | Opus | `src/scripts/world-*`, `src/lib/world*`, `world.css` | Wave 2 | | Map tiles only on a preview |
| 7 | Studios, bookings, Business; venues and events | P3 | Sonnet | `/business/*`, `/studios/*`, `/bookings/*`, `/events/*`, `src/server/business.ts`, `bookings.ts` | Wave 2 | | |
| 8 | Homepage (kept for launch), entrance, deferred surfaces presentable, 404, SEO and share metadata | P2 | Sonnet | `index.astro`, `components/home/*`, charts / airplay / venues / collective pages | Wave 2 | | |
| 9 | Fix the QA defect list, then independent re-test | QA | Sonnet / Opus | by defect | Wave 2 to 3 | | |
| 10 | Integration, final acceptance, executive report, PR | | Lead | | Outstanding | | |

## Findings and decisions log
(Newest first. One line each: date, what, where, status.)

## Waiting on Bogo (carried from other threads; not this thread's to resolve)
- Resend key and DNS (no real email until then), ADMIN_EMAILS, legal facts, production go-ahead.
- Discord and Spotify keys under Previews Base, then a real two-person session test.
