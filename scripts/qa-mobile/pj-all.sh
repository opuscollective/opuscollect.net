#!/bin/bash
# Whole phone journey at one size: pj-all.sh <w> <h>. Local only (BASE defaults to http://localhost:8832).
cd "$(dirname "$0")/../.."
export BASE=${BASE:-http://localhost:8832} QJ=/tmp/qa-j
R=$(date +%s | tail -c 4)
node scripts/qa-mobile/pj-1-onboard.mjs $1 $2 a "Ada Alpha $R" > /tmp/pj/out1a-$1.txt 2>&1
node scripts/qa-mobile/pj-1-onboard.mjs $1 $2 b "Bea Beta $R" > /tmp/pj/out1b-$1.txt 2>&1
node scripts/qa-mobile/pj-2-collab.mjs $1 $2 > /tmp/pj/out2-$1.txt 2>&1
node scripts/qa-mobile/pj-3-finish.mjs $1 $2 > /tmp/pj/out3-$1.txt 2>&1
grep -hE "^\[[0-9]+\]" /tmp/pj/out1a-$1.txt /tmp/pj/out1b-$1.txt /tmp/pj/out2-$1.txt /tmp/pj/out3-$1.txt | cut -c1-230
