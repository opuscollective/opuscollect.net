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

## State (2026-12-14 10:00Z)
- `npm test`: 281 pass. `npm run build`: clean. All work is merged into `claude/project-thread-wgakzl`; the `demo/*` branches were local only.
- Everything below is **locally verified** at best (Chromium, desktop and 390 emulation, local database). Nothing here has been looked at on a preview, a real phone, Safari, or against real Discord, Spotify, Apple or email.

## Workstreams

| # | Stream | Agent | Status | Verified by | Left |
|---|---|---|---|---|---|
| 1 | Security, authorization, privacy | Opus | Done | Local runs + independent Opus review | Codes and reset links go to Worker logs while no email service is set; sign-up reveals that an email has an account (product call) |
| 2 | Sessions, Discord, connections, messages | Opus | Done without Discord | `qa-sessions/verify.mjs` 154 of 154 | Everything against real Discord is Implemented only |
| 3 | Works, résumé, onboarding | Opus | Done | `qa-onboarding/` 92 checks, desktop and phone | Catalogue search, pasted links, artwork import, real email: preview only. Old profile addresses do not forward (needs migration 0047) |
| 4 | Design system and responsive | Sonnet | Partly | `qa-design/audit.mjs`: 0 overflow, 0 console errors | 110 small phone targets and 68 small fonts remain, mostly World map labels; caps kickers and box audit not finished; light theme not reviewed by eye |
| 5 | Baseline QA and retest | Sonnet | Done | Journeys A to E 65 of 65 desktop, phone passes | Journey A step A10 on phone is timing-sensitive (the card's link is there) |
| 6 | World and discovery | Opus | Done | `qa-world/privacy.mjs` 428 of 428 | Studios in World and radius not driven; map look needs a preview with tiles |
| 7 | Studios, bookings, events, routes | Sonnet | Done | Journey D, events 24, settings 24, groups 18 | No engineer after booking, no propose-time, no calendar view; `/party` and `/musicians` need a decision |
| 8 | Homepage and deferred surfaces | Sonnet | Light pass | Link crawl: no broken target | Homepage sections not brought fully onto the system |
| 9 | Connected accounts (Spotify, Apple Music, Discord) | Opus | Implemented | Unit tests, local run with fake keys, independent review | Needs Spotify dashboard setup and keys; Apple needs the paid developer programme; linked artist is not shown on the profile |
| 10 | Integration and acceptance | Lead | Done locally | Final rerun on the merged build | Preview pass with Bogo |

## Next (in order)
1. Preview pass on a real phone once the PR's preview is up: journey A as a new member, World with map tiles, a Demo upload, messages.
2. Bogo's decisions: public profile links (card in the thread), Spotify setup and tier, Apple developer programme, migration 0047 for old profile addresses, Discord and Spotify keys under Previews Base.
3. Remaining polish: phone touch targets in World, the tab strip on Business pages on phones (cut at "Bo"), the Saved toast over the Save bar, the phone Map button over a shelf heading, wordy empty Sessions state, signed-out Discord link in the header menu and footer while Discord is off, terms asked twice on sign-up when the Spotify button is on.
4. Studios wish list not built: engineer after booking, propose another time, calendar view, payment-ready bookings.

## Waiting on Bogo (carried from other threads; not this thread's to resolve)
- Resend key and DNS (no real email until then), ADMIN_EMAILS, legal facts, production go-ahead.
- Discord and Spotify keys under Previews Base, then a real two-person session test.
