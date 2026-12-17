import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectionMotion, importSummary, levelFor, remember, springAt, springEase } from '../src/lib/motion-language.ts';

test('a milestone plays the first time only', () => {
  assert.equal(levelFor('catalogue-imported', new Set()), 'milestone');
  assert.equal(levelFor('catalogue-imported', new Set(['first-import'])), 'completion');
  assert.equal(levelFor('profile-completed', new Set(['profile-completed'])), 'completion');
  assert.equal(levelFor('changes-saved', new Set()), 'micro');
  assert.equal(levelFor('profile-updated', new Set()), 'completion');
});

test('a partial import never reads as complete', () => {
  const p = importSummary({ found: 8, added: 6 });
  assert.equal(p.tone, 'partial');
  assert.equal(p.text, '6 of 8 added');
  assert.equal(p.detail, '2 need a look');
  assert.equal(p.celebrate, false);
  assert.equal(p.progress, 0.75);
  assert.deepEqual(importSummary({ found: 8, added: 8 }), { tone: 'done', text: '8 releases added', detail: '', progress: 1, celebrate: true });
  assert.equal(importSummary({ found: 1, added: 1 }).text, '1 release added');
  assert.equal(importSummary({ found: 5, added: 3, already: 2 }).tone, 'done');
  assert.equal(importSummary({ found: 5, added: 0, already: 5 }).celebrate, false);
  assert.equal(importSummary({ found: 0, added: 0 }).tone, 'none');
  assert.equal(importSummary({ found: 4, added: 0 }).text, 'Nothing was added');
  assert.equal(importSummary({ found: 3, added: 9 }).text, '3 releases added');
});

test('a request is quiet, an accepted connection is celebrated', () => {
  assert.deepEqual(connectionMotion('requested'), { moment: 'request-sent', line: 'open' });
  assert.deepEqual(connectionMotion('connected'), { moment: 'connection-established', line: 'joined' });
  assert.equal(connectionMotion('incoming').moment, null);
  assert.equal(connectionMotion('none').line, 'none');
});

test('a completion is remembered by what it happened to', () => {
  const a = remember([], 'demo-published:d1');
  assert.equal(a.fresh, true);
  assert.equal(remember(a.played, 'demo-published:d1').fresh, false);
  assert.equal(remember(a.played, 'demo-published:d2').fresh, true);
  assert.deepEqual(remember(['a', 'b', 'c'], 'd', 3).played, ['b', 'c', 'd']);
});

test('the spring starts at 0, ends at 1 and stays subtle', () => {
  assert.equal(springAt(0), 0);
  assert.equal(springAt(1), 1);
  let peak = 0;
  for (let i = 0; i <= 200; i++) peak = Math.max(peak, springAt(i / 200, 0.3));
  assert.ok(peak > 1 && peak < 1.08, 'overshoot ' + peak);
  assert.match(springEase(), /^linear\(0, .*, 1\)$/);
});
