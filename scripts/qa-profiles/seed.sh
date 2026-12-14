#!/bin/bash
# Reseed the LOCAL QA fixtures (never remote): images -> seed.sql (D1) -> page configs (KV) -> media (R2).
# Usage: scripts/qa-profiles/seed.sh [--skip-media]
set -e
cd "$(dirname "$0")/../.."
D=scripts/qa-profiles
[ -d /tmp/qa-img ] && [ "$(ls /tmp/qa-img | wc -l)" -ge 43 ] || python3 $D/gen-images.py /tmp/qa-img
python3 $D/gen-seed.py
npx wrangler d1 execute opus-db --local --file $D/seed.sql | grep -E "rror|commands executed" || true
# KV: page:<profileId> configs (bulk put wants [{key,value}])
node -e "const kv=require('./$D/kv.json');require('fs').writeFileSync('/tmp/qa/kv-bulk.json',JSON.stringify(Object.entries(kv).map(([key,v])=>({key,value:JSON.stringify(v)}))))"
mkdir -p /tmp/qa
npx wrangler kv bulk put /tmp/qa/kv-bulk.json --local --binding WAITLIST 2>&1 | grep -iE "rror|success|Success" || true
if [ "$1" != "--skip-media" ]; then
  node -e "for (const [k,f] of require('./$D/media.json')) console.log(k+' '+f)" | while read -r KEY FILE; do
    npx wrangler r2 object put "opus-media/$KEY" --local --file "/tmp/qa-img/$FILE" --content-type image/jpeg >/dev/null 2>&1 || echo "r2 put failed: $KEY"
  done
fi
# demo audio (generated WAVs) into local R2, always (cheap)
node -e "for (const [k,f] of require('/tmp/qa-demo/media.json')) console.log(k+' '+f)" | while read -r KEY FILE; do
  npx wrangler r2 object put "opus-media/$KEY" --local --file "$FILE" --content-type audio/wav >/dev/null 2>&1 || echo "r2 put failed: $KEY"
done
# writer-test publishes no availability (the verify script saves and resets it)
npx wrangler kv key delete "avail:v1:qa-u-writer-test" --local --binding WAITLIST >/dev/null 2>&1 || true
echo "seeded. owner login (also producer-test, writer-test, demos-test, same password): $(node -p "const o=require('./$D/owner.json').owner;o.email+' / '+o.password")"
