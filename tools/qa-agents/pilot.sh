#!/usr/bin/env bash
# First pilot: four runs, at most $4.50 by their own caps, and the $5 pilot cap stops anything beyond.
# Run from a thread that can see OPUS_QA_ANTHROPIC_KEY. Steps 3 and 4 need a local copy of the site
# running (local QA recipe in CLAUDE.md) and its address as the first argument, e.g. http://localhost:4321
set -u
cd "$(dirname "$0")"
[ -d node_modules ] || npm ci --silent
node run.ts usage

node run.ts security-review --scope "Joining and access before the invitation-only launch. Start from src/server/access.ts, src/server/auth.ts, src/server/session.ts, src/pages/api/auth/[action].ts, src/pages/api/access, src/pages/invite/[code].astro and src/middleware.ts. Questions that matter most: can anyone create an account without a valid invitation when EARLY_ACCESS=1; can an unconfirmed email become public, counted or able to connect; can an ordinary member reach the admin tools at /account/access or /account/moderation; are sign-in, codes and invitations rate limited."

node run.ts engineering-review --scope "Demos (unfinished, private music). Start from src/lib/demos.ts (the one access rule: demoAccess, canSeeFile, canDownloadFile), src/server/demos.ts, src/pages/api/demos and migrations/0031*. Questions that matter most: can any file be heard or downloaded by someone the access rule should refuse; does going Private close access at once; can uploads exceed the limits or leave orphaned files; do versions and contributions keep their history."

TARGET="${1:-}"
if [ -z "$TARGET" ]; then echo "No local site address given: skipping the two browser runs."; node run.ts usage; exit 0; fi

node run.ts newcomer-test --target "$TARGET" --scope "${PILOT_NEWCOMER_SCOPE:-You are a producer from Birmingham, Alabama who was sent an Opus invitation link by a friend. Goal: join, set up your profile and find one other person in your city to connect with. Start at /. This is a local test copy: map tiles, email delivery and Discord do not work here and are not findings.}"

node run.ts mobile-usability --target "$TARGET" --scope "Screens a new member sees first: /, /sign-up, /sign-in, /world, /legal/privacy. Map tiles do not load in this test copy and are not a finding."

node run.ts usage
