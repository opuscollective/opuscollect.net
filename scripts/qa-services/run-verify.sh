#!/bin/bash
# Fresh local database, then the full Services flow and the payment verification in three phases.
cd "$(dirname "$0")/../.." || exit 1
PORT=${PORT:-8787}; export PORT; PIDF=/tmp/qa/rv.pid; mkdir -p /tmp/qa
# stops only the server this script started (its own process group), never other workerd processes
stop() { [ -f $PIDF ] && { kill -- -$(cat $PIDF) 2>/dev/null || kill $(cat $PIDF) 2>/dev/null; rm -f $PIDF; }; for i in $(seq 1 20); do curl -s -o /dev/null --max-time 1 http://localhost:$PORT/ || break; sleep 1; done; }
start() { sleep 1; setsid nohup npx wrangler dev --port $PORT > /tmp/qa/wrangler-rv.log 2>&1 & echo $! > $PIDF; for i in $(seq 1 60); do curl -s -o /dev/null http://localhost:$PORT/ && break; sleep 1; done; }
vars() { printf 'SITE_ENV=preview\nSHOW_SAMPLE_DATA=0\nEARLY_ACCESS=0\nPAY_MODE=mock\nSTRIPE_WEBHOOK_SECRET=whsec_local_test_only\n%s\n' "$1" > .dev.vars; }
stop; rm -rf .wrangler/state
for f in migrations/*.sql; do b=$(basename $f); [ -f /tmp/qa/$b.min ] && f=/tmp/qa/$b.min; npx wrangler d1 execute opus-db --local --file $f >/dev/null 2>&1 || echo "migration failed: $b"; done
vars ""; start
echo "== full flow (four accounts)"; node scripts/qa-services/flow.mjs 2>&1 | grep -E "FAIL|passed"
echo "== verify 1"; node scripts/qa-services/verify.mjs 1 2>&1 | grep -E "^[A-E]\.|ok  |FAIL|phase|Error|error"
stop; vars "MOCK_PAY_FAIL=release,refund"; start
echo "== verify 2"; node scripts/qa-services/verify.mjs 2 2>&1 | grep -E "^[A-E]\.|ok  |FAIL|phase|Error|error"
stop; vars ""; start
echo "== verify 3"; node scripts/qa-services/verify.mjs 3 2>&1 | grep -E "^[A-E]\.|ok  |FAIL|phase|Error|error"
stop; printf 'SITE_ENV=preview\nSHOW_SAMPLE_DATA=0\nEARLY_ACCESS=0\n' > .dev.vars; start
