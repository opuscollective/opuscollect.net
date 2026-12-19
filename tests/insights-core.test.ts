import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPARE_FLOOR, PCT_FLOOR, attention, bucketOf, cohortTable, compare, delta, deviceOf, errorFamily, fmt, funnel, isRange, lastKnown, layOut,
  localSql, localToUtc, milestone, offAt, parseDay, pctText, rate, signed, span, sumKnown, unitFor, windowFor, zoneSegments, type Facts,
} from '../src/lib/insights-core.ts';
import { DAY } from '../src/lib/insights.ts';

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 19, 22, 30); // 4:30 PM in Birmingham, Dec 19

test('the home zone is exact across a clock change', () => {
  const segs = zoneSegments(Date.UTC(2026, 9, 1), Date.UTC(2026, 11, 31));
  assert.equal(offAt(segs, Date.UTC(2026, 9, 15, 12)), -5 * HOUR, 'October is daylight time');
  assert.equal(offAt(segs, Date.UTC(2026, 11, 15, 12)), -6 * HOUR, 'December is standard time');
  // The change is at 2 AM local on Nov 1 2026 = 07:00 UTC.
  assert.equal(offAt(segs, Date.UTC(2026, 10, 1, 6, 59)), -5 * HOUR);
  assert.equal(offAt(segs, Date.UTC(2026, 10, 1, 7, 1)), -6 * HOUR);
  const sql = localSql('at', segs);
  assert.match(sql, /CASE WHEN at < \d+ THEN -18000000/);
  assert.equal(localToUtc(Date.UTC(2026, 11, 19)), Date.UTC(2026, 11, 19, 6), 'midnight in Birmingham is 6 AM UTC in winter');
});

test('ranges: the right bucket for the span, a previous period of the same length, weeks start on Monday', () => {
  const first = NOW - 400 * DAY;
  const d28 = windowFor('28d', NOW, first);
  assert.equal(d28.unit, 'day'); assert.equal(d28.buckets.length, 28); assert.equal(d28.prev!.length, 28);
  assert.equal(d28.buckets.at(-1)!.label, 'Dec 19', 'today in the home zone, not the UTC day');
  assert.equal(d28.buckets[0]!.from, Date.UTC(2026, 10, 22, 6));
  assert.equal(d28.prevFrom, Date.UTC(2026, 9, 25, 5), 'the period before starts at its own local midnight, across the clock change');
  assert.equal(windowFor('24h', NOW, first).buckets.length, 24);
  assert.equal(windowFor('24h', NOW, first).unit, 'hour');
  assert.equal(windowFor('7d', NOW, first).buckets.length, 7);
  assert.equal(windowFor('90d', NOW, first).buckets.length, 90);
  const y = windowFor('1y', NOW, first);
  assert.equal(y.unit, 'week');
  assert.equal(new Date(y.buckets[3]!.from + 12 * HOUR).getUTCDay(), 1, 'a week starts on Monday');
  const all = windowFor('all', NOW, first);
  assert.equal(all.prev, null, 'all time has nothing to compare with');
  assert.ok(all.from <= first);
  assert.equal(unitFor(92), 'day'); assert.equal(unitFor(93), 'week'); assert.equal(unitFor(733), 'month');
  assert.equal(bucketOf(Date.UTC(2026, 11, 19, 16), 'day'), Math.floor(Date.UTC(2026, 11, 19) / DAY));
});

test('a custom range: real days only, in order, never past today', () => {
  const first = NOW - 400 * DAY;
  const w = windowFor('custom', NOW, first, { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(w.buckets.length, 30); assert.equal(w.buckets[0]!.label, 'Nov 1');
  assert.equal(windowFor('custom', NOW, first, { from: '2026-11-30', to: '2026-11-01' }).buckets.length, 30, 'reversed dates are put in order');
  assert.ok(windowFor('custom', NOW, first, { from: '2026-12-10', to: '2027-03-01' }).to <= NOW + DAY, 'the future is not drawn');
  assert.equal(windowFor('custom', NOW, first, { from: 'x', to: '2026-13-40' }).range, '28d', 'nonsense falls back');
  assert.equal(parseDay('2026-02-30'), null); assert.equal(parseDay("1'; DROP"), null); assert.notEqual(parseDay('2026-02-28'), null);
  assert.ok(isRange('7d')); assert.ok(!isRange('7 d')); assert.ok(!isRange(null));
});

test('a series: a day with nothing is 0, a day before measuring began is unknown, nothing is filled in', () => {
  const w = windowFor('7d', NOW, NOW - 100 * DAY);
  const b = w.buckets.map((x) => x.b);
  const rows = [{ b: b[1]!, n: 3 }, { b: b[5]!, n: 2 }, { b: b[0]! - 50, n: 99 }];
  assert.deepEqual(layOut(w.buckets, rows, 'period'), [0, 3, 0, 0, 0, 2, 0]);
  assert.deepEqual(layOut(w.buckets, rows, 'total', 10), [10, 13, 13, 13, 13, 15, 15], 'a total adds up from what came before');
  const since = w.buckets[3]!.from + HOUR;
  const part = layOut(w.buckets, rows, 'period', 0, since);
  assert.deepEqual(part.slice(0, 3), [null, null, null], 'not measured is null, never 0');
  assert.equal(part[5], 2);
  assert.equal(sumKnown([null, null]), null); assert.equal(sumKnown([null, 2, 0]), 2);
  assert.equal(lastKnown([1, null, 4, null]), 4); assert.equal(lastKnown([null]), null);
});

test('change: an amount always, a percentage only when the base can carry one', () => {
  assert.deepEqual(delta(56, 40), { abs: 16, pct: 40, dir: 'up' });
  assert.deepEqual(delta(3, 2), { abs: 1, pct: null, dir: 'up' }, 'three after two is not "+50%"');
  assert.equal(delta(5, 0)!.pct, null, 'no percentage from zero');
  assert.equal(delta(PCT_FLOOR - 1, PCT_FLOOR - 1)!.dir, 'flat');
  assert.equal(delta(8, 20)!.dir, 'down'); assert.equal(delta(8, 20)!.pct, -60);
  assert.equal(delta(null, 4), null); assert.equal(delta(4, null), null);
  assert.equal(rate(1, 0), null, 'no rate of nothing'); assert.equal(rate(1, 3), 33); assert.equal(rate(9, 3), 100);
  assert.equal(fmt(1234567), '1,234,567'); assert.equal(fmt(null), '–');
  assert.equal(signed(5), '+5'); assert.equal(signed(0), '0'); assert.equal(pctText(12.5), '+12.5%'); assert.equal(pctText(231.4), '+231%');
  assert.equal(span(null), '–'); assert.match(span(2 * HOUR), /2 hr/); assert.match(span(4 * DAY), /4 days/);
});

test('milestones follow the ladder and end honestly', () => {
  const m = milestone('creatives', 'creatives', 100);
  assert.equal(m.reached, 100); assert.equal(m.next, 250); assert.equal(m.progress, 0);
  assert.equal(milestone('x', 'x', 3).reached, 0); assert.equal(milestone('x', 'x', 3).next, 10);
  const mid = milestone('x', 'x', 175);
  assert.equal(mid.progress, 0.5);
  const top = milestone('x', 'x', 2_000_000);
  assert.equal(top.next, null); assert.equal(top.reached, 1_000_000);
});

test('the funnel: a step that is not measured is unknown and never counts anyone as lost', () => {
  const f = funnel([{ key: 'invite', label: 'Opened', n: null }, { key: 'created', label: 'Created', n: 50 }, { key: 'confirmed', label: 'Confirmed', n: 40 }, { key: 'pub', label: 'Published', n: 40 }]);
  assert.equal(f[0]!.n, null);
  assert.equal(f[1]!.lost, null, 'nobody is "lost" against an unmeasured step');
  assert.equal(f[2]!.lost, 10); assert.equal(f[2]!.ofPrev, 80); assert.equal(f[2]!.lostPct, 20);
  assert.equal(f[3]!.lost, 0);
  const none = funnel([{ key: 'a', label: 'A', n: 0 }, { key: 'b', label: 'B', n: 0 }]);
  assert.equal(none[1]!.ofPrev, null, 'no percentage of nobody');
});

test('cohorts: weeks that have not happened yet are blank, not 0', () => {
  const cohorts = [{ b: 10, label: 'w10', full: '' }, { b: 11, label: 'w11', full: '' }, { b: 12, label: 'w12', full: '' }];
  const t = cohortTable(cohorts, new Map([[10, 4], [11, 2]]), [{ c: 10, k: 0, n: 4 }, { c: 10, k: 2, n: 1 }, { c: 11, k: 1, n: 2 }], 12, 3);
  assert.deepEqual(t[0]!.cells, [4, 0, 1, null], 'week 1 happened and nobody came: 0; week 3 has not come: blank');
  assert.deepEqual(t[1]!.cells, [0, 2, null, null]);
  assert.equal(t[2]!.size, 0);
});

test('comparisons are refused on small groups and never claim a cause', () => {
  const small = compare('sound', 'added a sound', { n: 4, back: 3 }, { n: 70, back: 52 });
  assert.equal(small.enough, false); assert.match(small.words, /Not enough/);
  const big = compare('c', 'made a connection', { n: COMPARE_FLOOR, back: 18 }, { n: 30, back: 12 });
  assert.equal(big.enough, true); assert.match(big.words, /association/i); assert.doesNotMatch(big.words, /because|causes|leads to/i);
});

const QUIET: Facts = { openReports: 0, errorPeople7: 0, errorKinds7: 0, unconfirmedOld: 0, confirmedNoProfile: 0, draftsOld: 0, pendingConnOld: 0, dormant14: 0, eligibleDormant: 0, wow: [], compares: [], openProblems: 0 };

test('needs attention: deterministic, at most five, problems first, silent when there is nothing', () => {
  assert.deepEqual(attention(QUIET), []);
  const wow = [{ key: 'signups', label: 'New creatives', now: 56, before: 40, href: '?v=growth' }, { key: 'wac', label: 'Weekly active creatives', now: 10, before: 30, href: '?v=engagement' }];
  const busy: Facts = { ...QUIET, openReports: 2, errorPeople7: 8, errorKinds7: 3, openProblems: 2, confirmedNoProfile: 21, draftsOld: 10, unconfirmedOld: 8, pendingConnOld: 19, dormant14: 41, eligibleDormant: 63, wow };
  const a = attention(busy), b = attention(busy);
  assert.deepEqual(a, b, 'the same facts give the same list');
  assert.equal(a.length, 5);
  assert.equal(a[0]!.key, 'reports'); assert.equal(a[0]!.tone, 'bad');
  assert.ok(a.every((n, i) => i === 0 || n.weight <= a[i - 1]!.weight), 'heaviest first');
  const fell = attention({ ...QUIET, wow }, 9);
  assert.ok(fell.some((n) => n.key === 'wow-wac' && n.tone === 'bad' && /fell 67%/.test(n.text)));
  assert.ok(fell.some((n) => n.key === 'wow-signups' && n.tone === 'good'));
  // Two sign-ups after one is not a trend.
  const tiny = attention({ ...QUIET, wow: [{ key: 'signups', label: 'New creatives', now: 2, before: 1, href: '' }] });
  assert.deepEqual(tiny, [], 'no claim from a handful');
});

test('devices are coarse, and error messages lose their particulars', () => {
  assert.deepEqual(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), { form: 'Phone', browser: 'Safari', os: 'iOS' });
  assert.equal(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36').browser, 'Chrome');
  assert.equal(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0').browser, 'Edge');
  assert.equal(deviceOf(null).form, 'Unknown'); assert.equal(deviceOf('').form, 'Unknown');
  assert.equal(errorFamily('Failed to fetch /api/world/8f3a2b1c9d (status 502)'), errorFamily('Failed to fetch /api/world/1b2c3d4e5f (status 500)'));
  assert.doesNotMatch(errorFamily('x at someone@example.com line 44'), /example\.com/);
});
