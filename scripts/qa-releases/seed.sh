#!/bin/bash
# LOCAL only. Release-page fixtures on top of scripts/qa-profiles/seed.sh. See seed.py.
set -e
cd "$(dirname "$0")/../.."
mkdir -p /tmp/qa
python3 scripts/qa-releases/seed.py
npx wrangler d1 execute opus-db --local --file scripts/qa-releases/seed.sql 2>&1 | grep -E "rror|commands executed" || true
npx wrangler kv bulk put /tmp/qa/releases-kv.json --local --binding WAITLIST 2>&1 | grep -iE "rror|success" || true
echo "seeded: /r/qa-r-scenic /r/qa-r-night /r/qa-r-long /r/qa-r-bare (owner of Scenic: bogo-qa@test.local, the qa-profiles password)"
