import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// createSession is server code (D1) that node --test can't import; this keeps the rule in its source.
test('the daily cap on opening sessions counts sessions opened, not attempts', () => {
  const s = readFileSync(new URL('../src/server/open-sessions.ts', import.meta.url), 'utf8');
  const start = s.indexOf('export async function createSession(');
  const body = s.slice(start, s.indexOf('\n}\n', start));
  assert.doesNotMatch(body, /limit\(env\.DB, `osession:/, 'a rate-limit bump counts failed validations');
  assert.match(body, /SELECT COUNT\(\*\) AS n FROM open_sessions WHERE host_user_id = \? AND created_at > \?/);
  // The count comes before anything is written.
  assert.ok(body.indexOf('FROM open_sessions WHERE host_user_id') < body.indexOf('INSERT INTO open_sessions'));
});
