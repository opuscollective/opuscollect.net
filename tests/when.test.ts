import test from 'node:test';
import assert from 'node:assert/strict';
import { apartShort, apartWords, clockFor, dayThere, minutesApart, partOfDay, sharedHours, skyAt, timeAt, zoneLabel } from '../src/lib/clock.ts';
import { zoneAt } from '../src/lib/tz-any.ts';
import { addMonths, clockText, dayName, endsText, firstWhen, instants, lengthText, minOf, hhmm, monthDays, rangeText, readTime, yourTime, zoneLines } from '../src/lib/when.ts';
import { PLACES } from '../src/data/places.ts';

const CT = 'America/Chicago', LON = 'Europe/London', TYO = 'Asia/Tokyo';
const at = (s: string) => Date.parse(s);

test('local time, and how far away it is', () => {
  const t = at('2026-12-25T07:36:00Z');
  assert.equal(timeAt(t, LON), '7:36 AM');
  assert.equal(minutesApart(LON, CT, t), 360);
  assert.equal(apartWords(360), '6 hours ahead');
  assert.equal(apartWords(-120), '2 hours behind');
  assert.equal(apartWords(60), '1 hour ahead');
  assert.equal(apartWords(690), '11½ hours ahead');
  assert.equal(apartWords(30), '½ hour ahead');
  assert.equal(apartWords(0), 'Same time as you');
  assert.deepEqual([apartShort(360), apartShort(-120), apartShort(60), apartShort(0)], ['+6 hrs', '−2 hrs', '+1 hr', 'Same time']);
  const c = clockFor(t, LON, CT);
  assert.equal(c.day, 'Today'); assert.equal(c.part, 'Morning');
});
test('daylight saving is followed, on both sides', () => {
  assert.equal(minutesApart(LON, CT, at('2026-03-15T12:00:00Z')), 300); // the US has changed, the UK has not
  assert.equal(minutesApart(LON, CT, at('2026-04-15T12:00:00Z')), 360);
});
test('Today, Yesterday, Tomorrow are seen from here', () => {
  assert.equal(dayThere(at('2026-12-25T02:00:00Z'), TYO, CT), 'Tomorrow');
  assert.equal(dayThere(at('2026-12-25T06:30:00Z'), 'America/Los_Angeles', CT), 'Yesterday');
  assert.equal(dayThere(at('2026-12-25T18:00:00Z'), LON, CT), 'Today');
});
test('part of the day and the sky', () => {
  assert.deepEqual([4, 5, 12, 17, 21].map(partOfDay), ['Night', 'Morning', 'Afternoon', 'Evening', 'Night']);
  assert.equal(skyAt(at('2026-06-21T22:30:00Z'), 'Atlantic/Reykjavik', { lat: 64.1, lng: -21.9 }), 'sunLow'); // half past ten at night, and light
  assert.equal(skyAt(at('2026-12-25T12:00:00Z'), LON, { lat: 51.5, lng: 0 }), 'sun');
  assert.equal(skyAt(at('2026-12-25T00:00:00Z'), LON, { lat: 51.5, lng: 0 }), 'moon');
});
test('every city Opus lists has a zone, border towns included', () => {
  for (const p of PLACES) assert.ok(zoneAt(p), p.id);
  assert.equal(zoneAt({ lat: 33.52, lng: -86.8, country: 'US' }), CT);
  assert.equal(zoneAt({ lat: 32.53, lng: -117.02, country: 'MX' }), 'America/Tijuana');
  assert.equal(zoneAt({ lat: 1.35, lng: 103.82 }), 'Asia/Singapore');
  assert.equal(zoneAt(null), null);
  assert.equal(zoneLabel(CT), 'Central Time');
  assert.match(zoneLabel('Asia/Singapore'), /Singapore/);
});
test('days read the way people say them', () => {
  assert.equal(dayName('2026-12-25', '2026-12-25'), 'Today');
  assert.equal(dayName('2026-12-26', '2026-12-25'), 'Tomorrow');
  assert.equal(dayName('2026-12-31', '2026-12-25'), 'Thursday, December 31');
  assert.equal(dayName('2027-01-02', '2026-12-25', true), 'Sat, Jan 2');
  assert.equal(dayName('2027-03-20', '2026-12-25'), 'Saturday, March 20, 2027');
});
test('typed times', () => {
  const y: [string, number | null, number?][] = [['7', 1140], ['7', 420, 600], ['7p', 1140], ['7:30 pm', 1170], ['730', 1170], ['19:30', 1170], ['07:15', 435], ['12am', 0], ['12 pm', 720], ['noon', 720], ['midnight', 0], ['0:05', 5], ['13pm', null], ['25', null], ['7:75', null], ['later', null], ['', null], ['7 P.M.', 1140]];
  for (const [s, want, near] of y) assert.equal(readTime(s, near), want, s);
});
test('lengths and ends, past midnight too', () => {
  assert.equal(rangeText(1140, 120), '7:00 – 9:00 PM');
  assert.equal(rangeText(1380, 120), '11:00 PM – 1:00 AM');
  assert.equal(rangeText(660, 120), '11:00 AM – 1:00 PM');
  assert.deepEqual([30, 60, 120, 90].map(lengthText), ['30 min', '1 hr', '2 hrs', '1 hr 30 min']);
  assert.equal(endsText({ day: '2026-12-25', start: 1380, len: 120 }), 'Ends 1:00 AM Saturday');
  assert.equal(endsText({ day: '2026-12-25', start: 1140, len: 120 }), 'Ends 9:00 PM');
  assert.equal(endsText({ day: '2026-12-25', start: 1320, len: 120 }), 'Ends 12:00 AM Saturday');
  assert.deepEqual([clockText(0), clockText(725), hhmm(1500), minOf('24:00'), minOf('09:05')], ['12:00 AM', '12:05 PM', '01:00', null, 545]);
  const i = instants({ day: '2026-12-25', start: 1380, len: 120 }, CT);
  assert.equal(i.end - i.start, 7_200_000); assert.equal(new Date(i.start).toISOString(), '2026-12-26T05:00:00.000Z');
});
test('the first choice is always ahead of now', () => {
  for (let h = 0; h < 24; h++) for (const tz of [CT, TYO, 'Asia/Kolkata']) { const now = at('2026-12-25T00:10:00Z') + h * 3_600_000, w = firstWhen(now, tz); assert.ok(instants(w, tz).start - now >= 3_600_000, tz + h); assert.equal(w.len, 120); }
  assert.deepEqual(firstWhen(at('2026-12-25T18:00:00Z'), CT), { day: '2026-12-25', start: 1140, len: 120 });
});
test('months', () => {
  const d = monthDays('2026-12-10');
  assert.equal(d[0], '2026-11-29'); assert.equal(d.at(-1), '2027-01-02'); assert.equal(d.length % 7, 0);
  assert.equal(monthDays('2026-02-01').length, 28);
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
});
test('other people’s clocks: only where they differ, together where they agree', () => {
  const w = { day: '2026-12-25', start: 1140, len: 120 };
  assert.deepEqual(zoneLines(w, CT, [{ tz: CT, you: true }, { tz: 'America/Menominee', name: 'Kai' }]), []);
  const l = zoneLines(w, CT, [{ tz: LON, name: 'Ana', place: 'London' }, { tz: 'Europe/Lisbon', name: 'Rui', place: 'Lisbon' }, { tz: 'America/New_York', you: true }]);
  assert.equal(l.length, 2);
  assert.deepEqual([l[0]!.who, l[0]!.time, l[0]!.day], ['You', '8:00 – 10:00 PM', '']);
  assert.deepEqual([l[1]!.who, l[1]!.time, l[1]!.day, l[1]!.place], ['Ana and Rui', '1:00 – 3:00 AM', 'Saturday', 'London, Lisbon']);
  const i = instants(w, CT);
  assert.equal(yourTime(i.start, i.end, CT, LON), '1:00 – 3:00 AM, Sat, Dec 26');
  assert.equal(yourTime(i.start, i.end, CT, CT), null);
});
test('hours everyone is awake', () => {
  const from = at('2026-12-25T06:00:00Z');
  const a = sharedHours([CT, LON], from);
  assert.equal(a.length, 1); assert.deepEqual([timeAt(a[0]![0], CT), timeAt(a[0]![1], CT)], ['9:00 AM', '5:00 PM']);
  assert.deepEqual(sharedHours([CT, LON, TYO], from), []);
});
