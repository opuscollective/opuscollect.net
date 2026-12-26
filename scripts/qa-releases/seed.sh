#!/bin/bash
# LOCAL only. After verify.mjs (it deletes a member) run scripts/qa-profiles/seed.sh first.
# Release-page fixtures on top of scripts/qa-profiles/seed.sh. See seed.py.
set -e
cd "$(dirname "$0")/../.."
mkdir -p /tmp/qa
python3 scripts/qa-releases/seed.py
npx wrangler d1 execute opus-db --local --file scripts/qa-releases/seed.sql 2>&1 | grep -E "rror|commands executed" || true
npx wrangler kv bulk put /tmp/qa/releases-kv.json --local --binding WAITLIST 2>&1 | grep -iE "rror|success" || true
node -e "for (const [k,f] of require('./scripts/qa-releases/media.json')) console.log(k+' '+f)" | while read -r KEY FILE; do
  [ -f "$FILE" ] && npx wrangler r2 object put "opus-media/$KEY" --local --file "$FILE" --content-type image/jpeg >/dev/null 2>&1 || echo "no picture: $KEY"
done
echo "seeded: /r/qa-r-scenic /r/qa-r-night /r/qa-r-long /r/qa-r-bare (owner of Scenic: bogo-qa@test.local, the qa-profiles password)"
