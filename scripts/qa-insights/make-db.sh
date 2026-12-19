#!/bin/bash
# Make an EMPTY, isolated local database for Opus Insights fixtures: every migration applied, nothing else.
# Usage: scripts/qa-insights/make-db.sh /tmp/ins-fx/100     (a folder per population; never a remote database)
# Then:  python3 scripts/qa-insights/seed.py /tmp/ins-fx/100 100
#        npx wrangler dev --port 8801 --persist-to /tmp/ins-fx/100
set -e
cd "$(dirname "$0")/../.."
DIR="$1"; [ -n "$DIR" ] || { echo "usage: make-db.sh <folder>"; exit 2; }
rm -rf "$DIR"; mkdir -p "$DIR"
for f in migrations/*.sql; do
  npx wrangler d1 execute opus-db --local --persist-to "$DIR" --file "$f" 2>&1 | grep -E "ERROR|rror:" && { echo "failed: $f"; exit 1; } || true
done
find "$DIR" -name "*.sqlite" | grep -v metadata
