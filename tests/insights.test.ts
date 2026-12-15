import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, ago, barHeights, dayOf, daySeries, funnelRows, share, weekNote, zoneOffsetMs } from '../src/lib/insights.ts';

test('days are counted in the home zone, daylight time included', () => {
  assert.equal(zoneOffsetMs('America/Chicago', Date.UTC(2026, 11, 15, 12)), -6 * 3_600_000);
  assert.equal(zoneOffsetMs('America/Chicago', Date.UTC(2026, 6, 1, 12)), -5 * 3_600_000);
  assert.equal(zoneOffsetMs('Nowhere/Nope', 0), 0);
  // 03:00 UTC on Dec 15 is still Dec 14 in Birmingham.
  const off = -6 * 3_600_000;
  assert.equal(dayOf(Date.UTC(2026, 11, 15, 3), off), dayOf(Date.UTC(2026, 11, 14, 20), off));
  assert.equal(dayOf(Date.UTC(2026, 11, 15, 7), off), dayOf(Date.UTC(2026, 11, 14, 20), off) + 1);
});

test('the sign-up series: every day in the window, real counts, empty days are 0, nothing invented', () => {
  const today = Math.floor(Date.UTC(2026, 11, 15) / DAY);
  const s = daySeries([{ day: today, n: 3 }, { day: today - 2, n: 1 }, { day: today - 40, n: 9 }, { day: today + 1, n: 5 }, { day: today - 1, n: Number.NaN }], today, 14);
  assert.equal(s.length, 14);
  assert.equal(s.at(-1)!.n, 3); assert.equal(s.at(-1)!.label, 'Dec 15');
  assert.equal(s.at(-3)!.n, 1); assert.equal(s.at(-2)!.n, 0);
  assert.equal(s.reduce((a, d) => a + d.n, 0), 4, 'rows outside the window are not counted');
  assert.equal(s[0]!.label, 'Dec 2');
});

test('bars: tallest is 100, an empty series has no height at all', () => {
  assert.deepEqual(barHeights([{ n: 0 }, { n: 2 }, { n: 4 }]), [0, 50, 100]);
  assert.deepEqual(barHeights([{ n: 0 }, { n: 0 }]), [0, 0]);
  assert.deepEqual(barHeights([]), []);
});

test('share never divides by nothing and never passes 100', () => {
  assert.equal(share(1, 3), 33); assert.equal(share(0, 0), 0); assert.equal(share(5, 0), 0); assert.equal(share(7, 5), 100);
});

test('onboarding rows: share of accounts and the drop from the step before', () => {
  const r = funnelRows([{ key: 'a', label: 'A', n: 10 }, { key: 'b', label: 'B', n: 8 }, { key: 'c', label: 'C', n: 9 }, { key: 'd', label: 'D', n: 0 }]);
  assert.deepEqual(r.map((x) => x.ofFirst), [100, 80, 90, 0]);
  assert.deepEqual(r.map((x) => x.lost), [0, 2, 0, 9]);
  assert.deepEqual(funnelRows([{ key: 'a', label: 'A', n: 0 }, { key: 'b', label: 'B', n: 0 }]).map((x) => x.ofFirst), [0, 0]);
});

test('times and the week note', () => {
  const now = Date.UTC(2026, 11, 15, 12);
  assert.equal(ago(now - 5_000, now), 'just now');
  assert.equal(ago(now - 12 * 60_000, now), '12 min ago');
  assert.equal(ago(now - 3 * 3_600_000, now), '3 hr ago');
  assert.equal(ago(now - 30 * 3_600_000, now), 'yesterday');
  assert.equal(ago(now - 5 * DAY, now), '5 days ago');
  assert.equal(weekNote(0), ''); assert.equal(weekNote(3), '+3 this week');
});
