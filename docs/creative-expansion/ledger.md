# Creative expansion and Edit Profile: plan and ledger

Branch `claude/project-thread-ohptim-creatives`, stacked on PR 96 (`claude/project-thread-ohptim`). Preview only. No production merge, deploy or migration without Bogo.
Briefs: "Universal creative platform expansion" (project chat 2026-12-19 20:54Z) and "Edit Profile simplification" (2026-12-19 21:14Z).
Lead: Opus 5.5 in this thread. Delegated work: Sonnet subagents for the audit, the reviews and QA.

## Decisions (mine unless marked)
- **One taxonomy**: `src/data/taxonomy.ts` holds disciplines, specialties (stable ids, labels, aliases, parent family, related disciplines, core flag), layouts, work types and service hints. `src/data/specialties.ts` re-exports it, so the old imports keep working. The 28 existing keys are unchanged. New keys are only ever added. The `profiles.primary_specialty` / `profile_specialties.specialty` columns have no CHECK, so there is no migration.
- **A specialty belongs to one home discipline** (it is shown under that tab in the picker) and may list others (`also`). It appears once in the UI. Search covers all of them.
- **Custom role**: the "Other" specialty (`creative`) plus a label of your own, stored in KV page settings `role` (40 characters, normalised). If the label matches an alias, the canonical id is used instead.
- **Layouts**: each specialty resolves to one of `audio`, `visual`, `fashion`, `beauty`, `video`, `performance`, `professional`, `writing`, `tech`. The profile reads the primary's layout. A member override (`present` in page settings) is planned.
- **Edit Profile** keeps four groups (Photos, You, Creative identity, Links). Credits, highlights and achievements leave the editor. Stored data is kept. Credits and highlights get a home in Works (`/works/highlights`) before the editor rows are removed. Achievements are not drawn publicly. Publish/unpublish and location visibility move to Settings (`/account/visibility`).
- **Non-music Works** (later phase): migration 0049 (local only) adds `releases.work_type` and `work_media`. This is the one engine for every kind of work. Bogo's OK on a card is needed before it goes to preview D1.

## Ledger
- [x] Audit (Sonnet, 2026-12-19): blockers are the Spotify step for everyone, music-only roles and kinds, no keys for director, manager or developer, specialty proof only by photos, and Services categories that are music only.
- [x] Banner on profiles: PR 97, production (Bogo approved).
- [ ] Taxonomy and tests
- [ ] Specialty sheet (one component: setup, Edit Profile)
- [ ] Edit Profile rebuild; Works home for credits and highlights; Settings visibility page
- [ ] Onboarding: disciplines first; Spotify step only for music
- [ ] Copy pass from the audit
- [ ] Portfolio layouts per discipline; World/Discover/Services
- [ ] QA widths 320 to 1920, light and dark; preview PR

## Profile design pass (Bogo 2026-12-19 21:50Z brief; Phase 2 foundation)
- [x] Dark overlay found: the fixed top fade beside the rail (`body::before` in `signature.css`, 88% opaque) and the phone top bar's fade (`.mtop::after`) sat over the name and buttons while scrolling. Both are off on profile pages; the sticky tab bar is the edge there.
- [x] Header stacked: Founder, name + Verified, @username, primary role, bio (3 lines, more), location to World. Banner at column width with the portrait overlapping half; no banner = portrait beside the identity on desktop.
- [x] Actions: owner Edit profile / Availability / ···; member Connect (or Message when connected) / Message / Request session / ···. One filled button, the rest `.btn-app--soft`.
- [x] Tabs Overview / Works / Library / Photos, only when not empty; sliding indicator, hash in the address, sticky.
- [x] Featured: artwork with its own light, play in place (Apple preview), Listen and Credits; no card.
- [x] Simplified: Achievements not drawn, extra specialties in About ("Also"), empty sections hidden. No data removed.
- [x] Seven test profiles in `scripts/qa-profiles/gen-seed.py` (engineer, photographer, no photo, long name added); critique and QA by subagents; Chromium only.
- [ ] Per-discipline portfolio layouts
