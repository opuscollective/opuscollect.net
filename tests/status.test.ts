import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openAt } from '../src/server/status.ts';

// Weekdays 10:00 to 18:00 in Chicago (minutes after local midnight; 0 = Sunday).
const rules = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start_min: 600, end_min: 1080 }));
const at = (iso: string) => Date.parse(iso);

test('open inside the hours, in the studio time zone', () => {
  assert.equal(openAt(rules, [], 'America/Chicago', at('2026-11-30T18:00:00Z')), true); // Monday noon CST
});
test('closed before opening, at closing time, and on a day with no hours', () => {
  assert.equal(openAt(rules, [], 'America/Chicago', at('2026-11-30T15:59:00Z')), false); // 9:59
  assert.equal(openAt(rules, [], 'America/Chicago', at('2026-12-01T00:00:00Z')), false); // Monday 18:00
  assert.equal(openAt(rules, [], 'America/Chicago', at('2026-11-29T18:00:00Z')), false); // Sunday
});
test('the local day decides, not the UTC day', () => {
  assert.equal(openAt(rules, [], 'America/Chicago', at('2026-12-05T02:00:00Z')), false); // Friday 20:00 local, Saturday in UTC
  assert.equal(openAt(rules, [], 'Asia/Tokyo', at('2026-11-30T02:00:00Z')), true); // Monday 11:00 in Tokyo
});
test('a closed day wins over the weekly hours', () => {
  assert.equal(openAt(rules, ['2026-11-30'], 'America/Chicago', at('2026-11-30T18:00:00Z')), false);
});
test('no hours or a bad time zone is never open', () => {
  assert.equal(openAt([], [], 'America/Chicago', at('2026-11-30T18:00:00Z')), false);
  assert.equal(openAt(rules, [], 'Not/AZone', at('2026-11-30T18:00:00Z')), false);
});
