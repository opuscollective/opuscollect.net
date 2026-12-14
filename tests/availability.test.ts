import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultZone, defaultSessionType, cleanAvailability, freeSlots, mayRequest, DEFAULT_AVAILABILITY, type Availability } from '../src/lib/availability.ts';
import { cells, zonedToUtc } from '../src/lib/booking-time.ts';

const base = (o: Partial<Availability> = {}): Availability => cleanAvailability({
  status: 'open', types: ['recording'], remote: true, tz: 'America/Chicago', weekly: [{ weekday: 2, start_min: 600, end_min: 780 }], noticeHours: 0, horizonDays: 60, ...o,
});
// Monday 2026-06-01 is a Monday; Tuesday = 2026-06-02.
const NOW = zonedToUtc('2026-06-01', 8 * 60, 'America/Chicago');
const q = (a: Availability, extra: Partial<Parameters<typeof freeSlots>[0]> = {}) => freeSlots({ avail: a, taken: new Set(), now: NOW, fromDay: '2026-06-01', days: 3, minutes: 60, ...extra });
const tue = (r: ReturnType<typeof q>) => r.find((d) => d.day === '2026-06-02')!.starts;

test('weekly hours give half-hour starts that fit the session', () => {
  const s = tue(q(base()));
  assert.equal(s.length, 5); // 10:00 to 13:00, 60 min: 10, 10:30, 11, 11:30, 12
  assert.equal(s[0], zonedToUtc('2026-06-02', 600, 'America/Chicago'));
  assert.equal(s.at(-1), zonedToUtc('2026-06-02', 720, 'America/Chicago'));
});

test('time zones: the same hours are different instants in Chicago and London', () => {
  const chi = tue(q(base()))[0]!;
  const lon = tue(q(base({ tz: 'Europe/London' })))[0]!;
  assert.equal(new Date(chi).toISOString(), '2026-06-02T15:00:00.000Z');
  assert.equal(new Date(lon).toISOString(), '2026-06-02T09:00:00.000Z');
});

test('daylight saving: Chicago 10:00 is 16:00Z in winter, 15:00Z in summer', () => {
  const win = freeSlots({ avail: base(), taken: new Set(), now: zonedToUtc('2026-01-05', 480, 'America/Chicago'), fromDay: '2026-01-06', days: 1, minutes: 60 })[0]!.starts[0]!;
  assert.equal(new Date(win).toISOString(), '2026-01-06T16:00:00.000Z');
  const dst = freeSlots({ avail: base(), taken: new Set(), now: zonedToUtc('2026-03-02', 480, 'America/Chicago'), fromDay: '2026-03-10', days: 1, minutes: 60 })[0]!.starts[0]!;
  assert.equal(new Date(dst).toISOString(), '2026-03-10T15:00:00.000Z'); // after clocks went forward on the 8th
});

test('a blocked date removes every start that day, even an extra date', () => {
  const a = base({ blocked: ['2026-06-02'], dates: [{ day: '2026-06-02', start_min: 900, end_min: 1020 }] });
  assert.deepEqual(tue(q(a)), []);
});

test('an extra date adds hours on a day with no weekly rule', () => {
  const a = base({ dates: [{ day: '2026-06-03', start_min: 900, end_min: 960 }] });
  const wed = q(a, { days: 4 }).find((d) => d.day === '2026-06-03')!.starts;
  assert.equal(wed.length, 1);
  assert.equal(wed[0], zonedToUtc('2026-06-03', 900, 'America/Chicago'));
});

test('minimum notice hides starts that are too soon', () => {
  const a = base({ noticeHours: 48 });
  // now = Mon 8:00; +48h = Wed 8:00, so Tuesday has nothing.
  assert.deepEqual(tue(q(a)), []);
});

test('horizon hides starts past the window', () => {
  const a = base({ horizonDays: 7 });
  const far = freeSlots({ avail: a, taken: new Set(), now: NOW, fromDay: '2026-06-16', days: 1, minutes: 60 });
  assert.deepEqual(far[0]!.starts, []);
});

test('taken cells remove every start whose session would overlap', () => {
  const first = zonedToUtc('2026-06-02', 660, 'America/Chicago'); // 11:00
  const taken = new Set(cells(first, 60)); // 11:00 to 12:00 busy
  const s = tue(q(base(), { taken }));
  // 10:00 (10-11) stays, 10:30 (10:30-11:30) overlaps, 11:00 overlaps, 11:30 overlaps, 12:00 (12-13) stays.
  assert.deepEqual(s, [zonedToUtc('2026-06-02', 600, 'America/Chicago'), zonedToUtc('2026-06-02', 720, 'America/Chicago')]);
});

test('a longer session needs more room', () => {
  assert.equal(tue(q(base(), { minutes: 180 })).length, 1);
  assert.equal(tue(q(base(), { minutes: 240 })).length, 0);
});

test('cleanAvailability clamps, drops junk and defaults to unavailable', () => {
  assert.equal(cleanAvailability(null).status, 'off');
  assert.equal(cleanAvailability({ status: 'everyone' }).status, 'off');
  const c = cleanAvailability({ status: 'open', tz: 'Nowhere/Land', types: ['recording', 'dance', 7], weekly: [{ weekday: 9, start_min: 0, end_min: 60 }, { weekday: 1, start_min: 100, end_min: 200 }, { weekday: 1, start_min: 600, end_min: 540 }, { weekday: 1, start_min: 540, end_min: 600 }],
    durations: [10, 60, 61, 90, 90, 9999], noticeHours: -4, horizonDays: 5000, blocked: ['nope', '2026-06-02'], placeId: 'x'.repeat(200) });
  assert.equal(c.tz, DEFAULT_AVAILABILITY.tz);
  assert.deepEqual(c.types, ['recording']);
  assert.deepEqual(c.weekly, [{ weekday: 1, start_min: 540, end_min: 600 }]);
  assert.deepEqual(c.durations, [60, 90]);
  assert.equal(c.noticeHours, 24);
  assert.equal(c.horizonDays, 30);
  assert.deepEqual(c.blocked, ['2026-06-02']);
  assert.equal(c.placeId.length, 80);
});

test('mayRequest by status and connection', () => {
  assert.equal(mayRequest('open', { isConnection: false }), 'slots');
  assert.equal(mayRequest('connections', { isConnection: false }), null);
  assert.equal(mayRequest('connections', { isConnection: true }), 'slots');
  assert.equal(mayRequest('inquiry', { isConnection: false }), 'inquiry');
  assert.equal(mayRequest('off', { isConnection: true }), null);
});

test('time zone default: the city first, then the browser, never silently UTC', () => {
  assert.deepEqual(defaultZone({ saved: 'UTC', fresh: true, cityTz: 'America/Chicago', browserTz: 'Europe/Paris' }), { tz: 'America/Chicago', source: 'city', confirm: false });
  assert.equal(defaultZone({ saved: 'UTC', fresh: true, cityTz: null, browserTz: 'Europe/Paris' }).tz, 'Europe/Paris');
  assert.equal(defaultZone({ saved: 'UTC', fresh: true, cityTz: 'Nowhere/Land', browserTz: 'Asia/Tokyo' }).tz, 'Asia/Tokyo');
  assert.equal(defaultZone({ saved: 'UTC', fresh: true }).source, 'utc');
});

test('a saved zone is left alone; it asks once when it differs from the city', () => {
  const d = defaultZone({ saved: 'UTC', fresh: false, cityTz: 'America/Chicago', browserTz: 'America/Chicago' });
  assert.deepEqual(d, { tz: 'UTC', source: 'saved', confirm: true });
  assert.equal(defaultZone({ saved: 'America/Chicago', fresh: false, cityTz: 'America/Chicago' }).confirm, false);
  assert.equal(defaultZone({ saved: 'America/Toronto', fresh: false, cityTz: 'America/New_York' }).confirm, false);
  assert.equal(defaultZone({ saved: 'UTC', fresh: false, cityTz: null }).confirm, false);
});

test('a first session kind is chosen from the member\u2019s specialty', () => {
  assert.equal(defaultSessionType('producer'), 'production');
  assert.equal(defaultSessionType('mixing-engineer'), 'mixing');
  assert.equal(defaultSessionType('mastering-engineer'), 'mastering');
  assert.equal(defaultSessionType('songwriter'), 'songwriting');
  assert.equal(defaultSessionType('vocalist'), 'recording');
  assert.equal(defaultSessionType('photographer'), 'general');
  assert.equal(defaultSessionType(null), 'general');
});
