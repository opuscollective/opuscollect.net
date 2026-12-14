# Release tracker: staff presentation and private early access

**Target: staff presentation, Friday 2026-12-18, 7:30 PM Central**, treated as a release rehearsal. Staff must be able to take an invitation, make a real profile on their phone, find another creative and start collaborating without help.

This is the continuation record. If the lead model changes, resume here: read CLAUDE.md Part 1 ("Phone standard and release state" first), then this file, then `docs/founder-actions.md`.

## Ground rules (2026-12-14)
- **Release line is `main`.** PRs 44, 51, 52 merged 2026-12-14 17:40Z on Bogo's written go. Production D1 `opus-db`: migrations 0001 to 0046 applied the same day to an empty database (schema fingerprint matched a local rehearsal), 0 users at that time.
- **Every further production merge needs Bogo's explicit approval** (his 2:26 PM brief the same day, later than "push all patches to production from here on out"). Ask per release with a decision card. Also never without his word: live payments, purchases, destructive migrations, `PUBLIC_PROFILE_LINKS` (stays false), opening registration, announcements. New migrations start at 0047, preview first, with his OK.
- Work branch: `claude/project-thread-wgakzl` (PR 53 into `main`). Agents work in git worktrees under `/home/user/wt/<name>` on local branches (the Agent tool's own worktree isolation is refused here; an Opus agent was once stopped by an automated safeguard, rerun on Sonnet), commit, never push; the lead merges, builds, tests, pushes. Shared agent brief: recreate from CLAUDE.md "Phone standard" if `/home/user/wt/BRIEF.md` is gone.
- The sandbox cannot reach workers.dev, opuscollect.net, Discord, Spotify, Apple or map tiles, and has Chromium only (no WebKit). Start the local server with the proxy variables unset: `env -u HTTPS_PROXY -u HTTP_PROXY -u https_proxy -u http_proxy npx wrangler dev --port <n>`. Status words: Outstanding / Implemented / Locally verified / Preview verified / Production verified / Blocked.

## Feature state

| Feature | Status | Evidence | Left |
|---|---|---|---|
| Private early access gate, entrance | Locally verified; in production code | `qa-access/verify.mjs` 307 checks, six kinds of caller | Production check by eye once the domain points at the Worker |
| Invitations, sign-up, code, recovery | Locally verified | `qa-onboarding` 147 desktop + 147 phone; independent review | Real email needs Resend (Blocked on Bogo) |
| Setup and profile creation on phones | Locally verified | QA journey 54 of 54 steps at 320, 390, 430 | Physical iPhone |
| Home + Discover as one landing | Locally verified | Words on `/discover` 381 to about 200 | Bogo's eye |
| World portrait rows, See all, Map control | Locally verified | 2.27 to 2.37 portraits visible at 320 to 430; privacy 479 of 479 | Map tiles and real photos on a preview |
| Full profile, editing, availability, session requests | Locally verified | `verify-m2.mjs` 184; `d1-actions.mjs` 399 | Physical iPhone |
| Demos (upload, audiences, collaboration) | Locally verified | m2 checks, QA journey | Demo posts, Add Link, [untitled] embeds, Save, Share: Outstanding (brief of 2:26 PM) |
| Sessions without Discord | Locally verified | `qa-sessions/verify.mjs` 154 | With Discord: Implemented only (keys, real test) |
| Network, Messages, notifications | Locally verified | Journeys B, C | |
| Works and résumé | Locally verified | onboarding works checks | Catalogue search needs a preview (Spotify, Apple) |
| Services (listings, inquiries, no payments) | Locally verified | `qa-services` 141 | Payments stay off |
| Studios and Business | Locally verified | Journey D | Engineer after booking, propose another time, calendar view: Outstanding |
| Connected accounts, linked artist | Implemented; unit tested | `tests/connected.test.ts` | Real Spotify and Discord: Blocked on keys; Apple Music off |
| Native phone behaviour (sheets, keyboard, safe areas) | Locally verified in emulation | `qa-mobile/reach.mjs` 648 visits, 0 failures | `docs/mobile-device-checklist.md` on a real iPhone |
| Design audit on phones | Locally verified | small targets and small fonts 0 on audited phone routes | Desktop, tablet and light theme audit: Outstanding |
| More menu and drawer | Outstanding | Bogo 2:26 PM: far too many items; Instagram's spacing is the reference | |
| Home / homepage without Events | Outstanding | Bogo 2:26 PM | Keep Events itself |

## Evidence
- `/mnt/project-files/mobile-2026-12-14/`: `<stream>/before|after/` phone shots, `fix/`, and `qa/report.md` with `qa/shots/`.
- `/mnt/project-files/staff-demo-2026-12-14/`: the earlier pass.
- Preview of the work branch: `https://claude-project-thread-wgakzl-opuscollect-net.mbogoleny.workers.dev` (never opened from the sandbox).

## Next (updated 2026-12-14 23:40Z)
- **In production**: PR 53 (merged 21:52Z on Bogo's card answer "Ship PR 53 to production"; Cloudflare build succeeded; `/` entrance, `/world` to sign-in and `robots.txt` checked by fetch). opuscollect.net is attached to the Worker; `ADMIN_EMAILS` is set; **no `RESEND_API_KEY` yet, so nobody can confirm an email and join**. 0 accounts.
- **Polish PR** (same work branch, into `main`; Locally verified, not Preview verified): minimal More, Home without Events, Settings groups, desktop audit fixes, Demo posts, integrations registry, [untitled] findings. Independent security review: safe to ship with its two fixes (included). Independent regression at 320 to 1920 light and dark: ready with listed fixes; R1, R3, R4, R5, R7 fixed, the rest are listed in CLAUDE.md "Polish pass". Shots: `/mnt/project-files/polish-2026-12-14/`.
- Waiting on Bogo: approval to ship the polish PR; OK for migration 0047 on preview then production (Add link, artwork and Save stay hidden without it); Resend key; legal facts; the iPhone checklist; whether to email [untitled] (`docs/untitled-integration.md`).
- After that: Discord keys and a real two-person session; studio items.
