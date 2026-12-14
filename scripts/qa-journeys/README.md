# QA journeys (browser, Playwright + Chromium)

Five end-to-end journeys driven through the real UI against a local `wrangler dev`. They change no product code.
Screenshots go to `$SHOTS` (default `/mnt/project-files/staff-demo-2026-12-14/qa-baseline/`).

## One-time setup (local only)
```
cd <repo>
printf 'SITE_ENV=preview\nEARLY_ACCESS=1\nDEV_CODES=1\nADMIN_EMAILS=qa-admin@test.local\n' > .dev.vars
for f in migrations/*.sql; do npx wrangler d1 execute opus-db --local --file $f; done
bash scripts/qa-profiles/seed.sh          # fixture members and Demos (journey C plays a Demo of /demos-test)
npm run build && npx wrangler dev --port 8795
mkdir -p /tmp/qa-j
node scripts/qa-journeys/admin-setup.mjs  # signs the admin up at /sign-up?team=1 and saves /tmp/qa-j/admin.json (once per database)
```

## Run
Set `RUN=<short id>` to name this pass (default: a timestamp). Each journey takes `[desktop|phone] [dark|light]`.
```
node scripts/qa-journeys/journey-a.mjs desktop dark     # A new creative (makes its own member through an invitation)
RUN=qa1 node scripts/qa-journeys/journey-b.mjs phone dark   # B sessions (uses the 4 shared members of RUN, made on first use)
node scripts/qa-journeys/journey-c.mjs desktop dark     # C networking (makes its own pair of members)
node scripts/qa-journeys/journey-d.mjs desktop dark     # D studio owner (owner, requester, bystander)
node scripts/qa-journeys/journey-e.mjs desktop dark     # E returning user (owner signs in, edits; a viewer checks privacy)
node scripts/qa-journeys/summary.mjs                    # counts per journey from /tmp/qa-j/*.json
```
Output lines are `[journey] PASS|FAIL step - evidence`; a FAIL also saves a `*-FAIL-*` screenshot.

## Notes
- Local sign-up is rate limited to 10 per hour per IP and every test browser shares 127.0.0.1; `lib.mjs` clears `rate_limits` in the local D1 before making an invitation (`clearLimits`). Never point these scripts at a deployed environment.
- Journey B reuses the members of one `RUN`; sessions it makes are ended by the script. A and C to E create new members each run, so they can be repeated any number of times.
- The first-use guidance hint ("A place for unfinished music") can cover buttons; `lib.mjs` auto-dismisses it (set `KEEP_HINTS=1` to keep it).
- `api-block-check.mjs` and `stale-check.mjs` are small evidence scripts for two defects in the report.
- Not testable here: Discord, Spotify and Apple catalogue search, map tiles, real email, WebKit and Firefox (only Chromium is installed).
