/**
 * Opus Insights: the arithmetic and the rules (Bogo 2026-12-19). Pure, so `node --test` covers it
 * (tests/insights-core.test.ts). The database work is src/server/insights-data.ts; definitions for people are in
 * docs/opus-insights.md.
 *
 * Three promises this file keeps:
 *  - a bucket nobody was active in is 0, and a bucket Opus was not yet measuring is `null` (never 0);
 *  - nothing is smoothed, filled in or projected: a series is exactly the counts;
 *  - a percentage is only said when the number it is a share of is big enough to mean something.
 */
import { DAY, HOME_ZONE, zoneOffsetMs } from './insights.ts';

export const HOUR = 3_600_000;
export type Unit = 'hour' | 'day' | 'week' | 'month';
export type RangeKey = '24h' | '7d' | '28d' | '90d' | '1y' | 'all' | 'custom';
export const RANGES: { key: RangeKey; label: string; words: string }[] = [
  { key: '24h', label: '24H', words: 'the last 24 hours' },
  { key: '7d', label: '7D', words: 'the last 7 days' },
  { key: '28d', label: '28D', words: 'the last 28 days' },
  { key: '90d', label: '90D', words: 'the last 90 days' },
  { key: '1y', label: '1Y', words: 'the last year' },
  { key: 'all', label: 'All', words: 'all time' },
];
export const isRange = (v: unknown): v is RangeKey => typeof v === 'string' && (RANGES.some((r) => r.key === v) || v === 'custom');

/* ---------- Time zone: local time = UTC + offset, and the offset changes twice a year ---------- */

export interface ZoneSeg { until: number; off: number }
/**
 * The zone's offsets across [from, to]: a list of "before `until`, the offset is `off`", the last one open-ended.
 * Found by stepping a day at a time and narrowing each change to the minute, so daylight time is exact.
 */
export function zoneSegments(from: number, to: number, zone = HOME_ZONE): ZoneSeg[] {
  const segs: ZoneSeg[] = [];
  let t = from, off = zoneOffsetMs(zone, t);
  // More than 40 years of daily steps is never asked for; the cap keeps a bad argument from spinning.
  for (let i = 0; t < to && i < 15_000; i++) {
    const next = Math.min(t + DAY, to), o = zoneOffsetMs(zone, next);
    if (o !== off) {
      let lo = t, hi = next;
      while (hi - lo > 60_000) { const mid = Math.floor((lo + hi) / 2); if (zoneOffsetMs(zone, mid) === off) lo = mid; else hi = mid; }
      segs.push({ until: hi, off });
      off = o;
    }
    t = next;
  }
  segs.push({ until: Infinity, off });
  return segs;
}
export const offAt = (segs: readonly ZoneSeg[], at: number) => (segs.find((s) => at < s.until) ?? segs[segs.length - 1]!).off;
/** SQL for "this column as local milliseconds": numbers only, nothing from a request is ever put in it. */
export function localSql(col: string, segs: readonly ZoneSeg[]): string {
  if (segs.length === 1) return '(' + col + ' + ' + Math.trunc(segs[0]!.off) + ')';
  const arms = segs.slice(0, -1).map((s) => 'WHEN ' + col + ' < ' + Math.trunc(s.until) + ' THEN ' + Math.trunc(s.off)).join(' ');
  return '(' + col + ' + CASE ' + arms + ' ELSE ' + Math.trunc(segs[segs.length - 1]!.off) + ' END)';
}
/** SQL for the bucket number a local-millisecond expression falls in. Weeks start on Monday. */
export function bucketSql(local: string, unit: Unit): string {
  if (unit === 'hour') return 'CAST(' + local + ' / ' + HOUR + ' AS INTEGER)';
  if (unit === 'day') return 'CAST(' + local + ' / ' + DAY + ' AS INTEGER)';
  if (unit === 'week') return 'CAST((CAST(' + local + ' / ' + DAY + ' AS INTEGER) + 3) / 7 AS INTEGER)';
  return "(CAST(strftime('%Y', " + local + " / 1000, 'unixepoch') AS INTEGER) * 12 + CAST(strftime('%m', " + local + " / 1000, 'unixepoch') AS INTEGER) - 1)";
}
/** The same bucket number, in JavaScript, for a local-millisecond time. */
export function bucketOf(local: number, unit: Unit): number {
  if (unit === 'hour') return Math.floor(local / HOUR);
  const day = Math.floor(local / DAY);
  if (unit === 'day') return day;
  if (unit === 'week') return Math.floor((day + 3) / 7);
  const d = new Date(day * DAY);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}
/** The local-millisecond moment a bucket begins. */
export function bucketStart(b: number, unit: Unit): number {
  if (unit === 'hour') return b * HOUR;
  if (unit === 'day') return b * DAY;
  if (unit === 'week') return (b * 7 - 3) * DAY;
  return Date.UTC(Math.floor(b / 12), b % 12, 1);
}
/** A local wall-clock moment back to UTC (two passes, so it is right on either side of a clock change). */
export function localToUtc(local: number, zone = HOME_ZONE): number {
  const guess = local - zoneOffsetMs(zone, local);
  return local - zoneOffsetMs(zone, guess);
}

/* ---------- A window: which buckets, and the same number of buckets just before ---------- */

export interface Bucket { b: number; label: string; full: string; from: number; to: number }
export interface Win { range: RangeKey; unit: Unit; buckets: Bucket[]; prev: Bucket[] | null; from: number; to: number; prevFrom: number | null; words: string }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const md = (d: Date) => MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate();
const hr = (h: number) => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
function labelOf(b: number, unit: Unit, year: boolean): { label: string; full: string } {
  const d = new Date(bucketStart(b, unit));
  const y = year ? ', ' + d.getUTCFullYear() : '';
  if (unit === 'hour') return { label: hr(d.getUTCHours()), full: WDAYS[d.getUTCDay()] + ' ' + md(d) + ', ' + hr(d.getUTCHours()) };
  if (unit === 'day') return { label: md(d), full: WDAYS[d.getUTCDay()] + ', ' + md(d) + y };
  if (unit === 'week') { const e = new Date(d.getTime() + 6 * DAY); return { label: md(d), full: md(d) + ' to ' + md(e) + (year ? ', ' + e.getUTCFullYear() : '') }; }
  return { label: MONTHS[d.getUTCMonth()] + (year || d.getUTCMonth() === 0 ? ' ’' + String(d.getUTCFullYear()).slice(2) : ''), full: MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear() };
}
/** Which bucket size a span of days is read in: days up to about a season, weeks up to two years, then months. */
export const unitFor = (days: number): Unit => (days <= 92 ? 'day' : days <= 732 ? 'week' : 'month');
/** "2026-12-19" to that local day's number, or null. */
export function parseDay(s: unknown): number | null {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const t = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!);
  return Number.isFinite(t) && new Date(t).getUTCDate() === +m[3]! ? Math.floor(t / DAY) : null;
}
export const dayString = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

/**
 * The buckets for a range ending now. `first` is the earliest moment Opus has anything (All time starts there).
 * Custom takes two local days (inclusive); anything unreadable falls back to 28 days.
 */
export function windowFor(range: RangeKey, now: number, first: number, custom?: { from?: unknown; to?: unknown }, zone = HOME_ZONE): Win {
  const nowLocal = now + zoneOffsetMs(zone, now);
  const today = Math.floor(nowLocal / DAY);
  let unit: Unit = 'day', firstB: number, lastB: number, words = RANGES.find((r) => r.key === range)?.words ?? '';
  let compare = true;
  if (range === '24h') { unit = 'hour'; lastB = bucketOf(nowLocal, 'hour'); firstB = lastB - 23; }
  else if (range === '7d' || range === '28d' || range === '90d') { lastB = today; firstB = today - (range === '7d' ? 6 : range === '28d' ? 27 : 89); }
  else if (range === '1y') { unit = 'week'; lastB = bucketOf(nowLocal, 'week'); firstB = lastB - 51; }
  else {
    let a = Math.floor((Math.min(first, now) + zoneOffsetMs(zone, Math.min(first, now))) / DAY), z = today;
    if (range === 'custom') {
      const f = parseDay(custom?.from), t = parseDay(custom?.to);
      if (f === null || t === null) return windowFor('28d', now, first, undefined, zone);
      a = Math.min(f, t); z = Math.min(Math.max(f, t), today); a = Math.min(a, z);
      // Ten years is the most a custom window may span; a longer one is cut at its start.
      a = Math.max(a, z - 3660);
      const o = { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' } as const;
      words = new Date(a * DAY).toLocaleDateString('en-US', o) + ' to ' + new Date(z * DAY).toLocaleDateString('en-US', o);
    } else compare = false;
    unit = unitFor(z - a + 1);
    firstB = bucketOf(a * DAY, unit); lastB = bucketOf(z * DAY, unit);
    if (range === 'all' && lastB - firstB < 6) firstB = lastB - 6;
  }
  const n = lastB - firstB + 1;
  const year = unit !== 'hour' && new Date(bucketStart(firstB, unit)).getUTCFullYear() !== new Date(bucketStart(lastB, unit)).getUTCFullYear();
  const make = (b: number): Bucket => ({ b, ...labelOf(b, unit, year), from: localToUtc(bucketStart(b, unit), zone), to: localToUtc(bucketStart(b + 1, unit), zone) });
  const buckets = Array.from({ length: n }, (_, i) => make(firstB + i));
  const prev = compare ? Array.from({ length: n }, (_, i) => make(firstB - n + i)) : null;
  return { range, unit, buckets, prev, from: buckets[0]!.from, to: buckets[n - 1]!.to, prevFrom: prev ? prev[0]!.from : null, words };
}

/* ---------- Series ---------- */

export type Mode = 'total' | 'period';
export interface Point { label: string; full: string; v: number | null; p: number | null; partial?: boolean }
/**
 * Lay counted rows onto the buckets. `mode: 'total'` runs a sum on from `base` (how many there were before the first
 * bucket). Buckets that end before `since` (when measuring began) are null: unknown, not zero.
 */
export function layOut(buckets: readonly Bucket[], rows: readonly { b: number; n: number }[], mode: Mode, base = 0, since = 0, now = Infinity): (number | null)[] {
  const by = new Map<number, number>();
  for (const r of rows) if (Number.isFinite(r.b) && Number.isFinite(r.n)) by.set(r.b, (by.get(r.b) ?? 0) + Math.max(0, Math.floor(r.n)));
  let run = Math.max(0, Math.floor(base));
  return buckets.map((k) => {
    const n = by.get(k.b) ?? 0;
    run += n;
    if (k.to <= since || k.from > now) return null;
    return mode === 'total' ? run : n;
  });
}

export interface Delta { abs: number; pct: number | null; dir: 'up' | 'down' | 'flat' }
/** The least a "before" number may be for a percentage change to be said at all. */
export const PCT_FLOOR = 10;
/**
 * Now against before. The percentage is left out (null) when before is under PCT_FLOOR: from 2 to 4 is "+2",
 * never "+100%".
 */
export function delta(nowV: number | null, before: number | null): Delta | null {
  if (nowV === null || before === null) return null;
  const abs = nowV - before;
  const pct = before >= PCT_FLOOR ? Math.round((abs / before) * 1000) / 10 : null;
  return { abs, pct, dir: abs > 0 ? 'up' : abs < 0 ? 'down' : 'flat' };
}
export const sumKnown = (vs: readonly (number | null)[]) => (vs.some((v) => v !== null) ? vs.reduce<number>((a, v) => a + (v ?? 0), 0) : null);
export const lastKnown = (vs: readonly (number | null)[]) => { for (let i = vs.length - 1; i >= 0; i--) if (vs[i] !== null) return vs[i]!; return null; };
export const firstKnown = (vs: readonly (number | null)[]) => vs.find((v) => v !== null) ?? null;

/** Whole numbers with separators; from ten million, a short form. Never rounds a number that fits. */
export function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  const a = Math.abs(n);
  if (a >= 10_000_000) return (n / 1_000_000).toFixed(a >= 100_000_000 ? 0 : 1).replace(/\.0$/, '') + 'M';
  return Math.round(n).toLocaleString('en-US');
}
export const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
export const pctText = (p: number) => (p > 0 ? '+' : p < 0 ? '−' : '') + (Math.abs(p) >= 100 ? Math.round(Math.abs(p)) : Math.abs(p)) + '%';
/** A share as a whole percent, or null when there is nothing to take a share of. */
export const rate = (part: number, whole: number): number | null => (whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : null);

/** A length of time in the plainest unit: "40 sec", "12 min", "3 hr", "2 days". */
export function span(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '–';
  if (ms < 60_000) return Math.max(1, Math.round(ms / 1000)) + ' sec';
  if (ms < HOUR) return Math.round(ms / 60_000) + ' min';
  if (ms < 2 * DAY) return Math.round(ms / HOUR) + ' hr';
  return Math.round(ms / DAY) + ' days';
}

/* ---------- Milestones ---------- */

export const LADDER = [10, 25, 50, 100, 250, 500, 1_000, 5_000, 10_000, 100_000, 1_000_000];
export interface Milestone { key: string; label: string; value: number; reached: number; next: number | null; progress: number }
/** Where a number stands on the ladder: the last step passed, the next one, and how far along (0 to 1). */
export function milestone(key: string, label: string, value: number): Milestone {
  let reached = 0, next: number | null = null;
  for (const s of LADDER) { if (value >= s) reached = s; else { next = s; break; } }
  const progress = next === null ? 1 : Math.max(0, Math.min(1, (value - reached) / (next - reached)));
  return { key, label, value, reached, next, progress };
}

/* ---------- Funnel ---------- */

export interface StageIn { key: string; label: string; n: number | null; typical?: number | null; note?: string }
export interface Stage extends StageIn { ofFirst: number | null; ofPrev: number | null; lost: number | null; lostPct: number | null }
/**
 * An ordered funnel over one group of people. A stage with `n: null` is not measured yet: it and the step into the
 * next stage carry no rate. Because each stage is "of this same group, how many have also...", a later stage can
 * never exceed an earlier one; if the data says otherwise it is shown as counted, with no loss.
 */
export function funnel(stages: readonly StageIn[]): Stage[] {
  const first = stages.find((s) => s.n !== null)?.n ?? null;
  let prev: number | null = null;
  return stages.map((s) => {
    const out: Stage = { ...s, ofFirst: null, ofPrev: null, lost: null, lostPct: null };
    if (s.n !== null) {
      out.ofFirst = first ? rate(s.n, first) : null;
      if (prev !== null) { out.ofPrev = rate(s.n, prev); out.lost = Math.max(0, prev - s.n); out.lostPct = rate(out.lost, prev); }
    }
    prev = s.n;
    return out;
  });
}

/* ---------- Retention ---------- */

export interface Cohort { label: string; full: string; size: number; cells: (number | null)[] }
/**
 * A cohort table from counted rows. `rows` are (cohort bucket, offset in weeks, people); `sizes` is people per cohort.
 * A cell whose week has not begun yet is null (not eligible), so a young cohort is never read as a bad one.
 */
export function cohortTable(cohorts: readonly { b: number; label: string; full: string }[], sizes: ReadonlyMap<number, number>, rows: readonly { c: number; k: number; n: number }[], currentB: number, maxWeeks: number): Cohort[] {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.c + ':' + r.k, r.n);
  return cohorts.map((c) => {
    const size = sizes.get(c.b) ?? 0;
    const cells: (number | null)[] = [];
    for (let k = 0; k <= maxWeeks; k++) cells.push(c.b + k > currentB ? null : size > 0 ? Math.min(size, by.get(c.b + ':' + k) ?? 0) : 0);
    return { label: c.label, full: c.full, size, cells };
  });
}
/** The smallest group a rate between two groups is compared on. Under it the counts are shown and no conclusion drawn. */
export const COMPARE_FLOOR = 20;
export interface Compare { key: string; label: string; did: { n: number; back: number }; didnt: { n: number; back: number }; enough: boolean; words: string }
export function compare(key: string, label: string, did: { n: number; back: number }, didnt: { n: number; back: number }): Compare {
  const enough = did.n >= COMPARE_FLOOR && didnt.n >= COMPARE_FLOOR;
  const a = rate(did.back, did.n), b = rate(didnt.back, didnt.n);
  let words = 'Not enough creatives in both groups to compare yet (' + COMPARE_FLOOR + ' each).';
  if (enough && a !== null && b !== null) {
    words = a === b ? 'Both groups came back at the same rate.' : 'Came back ' + (a > b ? 'more' : 'less') + ' often: ' + a + '% against ' + b + '%. An association, not proof of cause.';
  }
  return { key, label, did, didnt, enough, words };
}

/* ---------- Needs attention ---------- */

export interface Note { key: string; weight: number; tone: 'bad' | 'warn' | 'plain' | 'good'; text: string; detail: string; href: string }
export interface Facts {
  openReports: number; errorPeople7: number; errorKinds7: number;
  unconfirmedOld: number; confirmedNoProfile: number; draftsOld: number;
  pendingConnOld: number; dormant14: number; eligibleDormant: number;
  wow: { key: string; label: string; now: number; before: number; href: string }[];
  compares: Compare[];
  openProblems: number;
}
const s = (n: number, one: string, many: string) => fmt(n) + ' ' + (n === 1 ? one : many);
/**
 * The few things worth a look, from fixed rules. Every line carries its own numbers; a change is only called a
 * change when last week had at least PCT_FLOOR; a comparison between groups only when both are big enough.
 */
export function attention(f: Facts, max = 5): Note[] {
  const out: Note[] = [];
  if (f.openReports > 0) out.push({ key: 'reports', weight: 100, tone: 'bad', text: s(f.openReports, 'report is', 'reports are') + ' waiting for a decision.', detail: 'Open in Moderation', href: '/account/moderation' });
  if (f.errorPeople7 > 0) out.push({ key: 'errors', weight: 80 + Math.min(15, f.errorPeople7), tone: 'bad', text: s(f.errorPeople7, 'creative', 'creatives') + ' hit an error in the last 7 days.', detail: s(f.errorKinds7, 'different error', 'different errors'), href: '?v=health' });
  if (f.openProblems > 0) out.push({ key: 'problems', weight: 70, tone: 'warn', text: s(f.openProblems, 'problem', 'problems') + ' reported by members, not handled yet.', detail: 'Open in Feedback', href: '/account/access/manage#feedback' });
  if (f.confirmedNoProfile > 0) out.push({ key: 'noprofile', weight: 60 + Math.min(10, f.confirmedNoProfile), tone: 'warn', text: s(f.confirmedNoProfile, 'creative has', 'creatives have') + ' confirmed their email but have no live profile.', detail: f.draftsOld > 0 ? s(f.draftsOld, 'profile', 'profiles') + ' started more than a day ago' : 'None started more than a day ago', href: '?v=growth' });
  if (f.unconfirmedOld > 0) out.push({ key: 'unconfirmed', weight: 50, tone: 'warn', text: s(f.unconfirmedOld, 'account', 'accounts') + ' made more than a day ago never confirmed the email.', detail: 'See who in Members', href: '/account/access/manage#members' });
  for (const w of f.wow) {
    const d = delta(w.now, w.before);
    if (!d || d.pct === null || Math.abs(d.pct) < 20) continue;
    out.push({ key: 'wow-' + w.key, weight: d.pct < 0 ? 55 : 30, tone: d.pct < 0 ? 'bad' : 'good', text: w.label + (d.pct < 0 ? ' fell ' : ' rose ') + Math.abs(Math.round(d.pct)) + '% against the week before.', detail: fmt(w.now) + ' this week, ' + fmt(w.before) + ' the week before', href: w.href });
  }
  if (f.pendingConnOld > 0) out.push({ key: 'pending', weight: 40, tone: 'plain', text: s(f.pendingConnOld, 'connection request has', 'connection requests have') + ' waited more than 3 days for an answer.', detail: 'Network', href: '?v=engagement' });
  if (f.dormant14 > 0 && f.eligibleDormant > 0) out.push({ key: 'dormant', weight: 35 + Math.min(10, f.dormant14), tone: 'plain', text: s(f.dormant14, 'creative has', 'creatives have') + ' not opened Opus in 14 days.', detail: 'Of ' + fmt(f.eligibleDormant) + ' who joined more than 14 days ago', href: '?v=retention' });
  for (const c of f.compares) if (c.enough) out.push({ key: 'cmp-' + c.key, weight: 25, tone: 'plain', text: 'Creatives who ' + c.label + ': ' + c.words.charAt(0).toLowerCase() + c.words.slice(1), detail: fmt(c.did.n) + ' did, ' + fmt(c.didnt.n) + ' did not', href: '?v=retention' });
  return out.sort((a, b) => b.weight - a.weight).slice(0, max);
}

/* ---------- Devices, from a browser's own description of itself ---------- */

export function deviceOf(ua: string | null | undefined): { form: 'Phone' | 'Tablet' | 'Desktop' | 'Unknown'; browser: string; os: string } {
  const u = ua ?? '';
  if (!u) return { form: 'Unknown', browser: 'Unknown', os: 'Unknown' };
  const os = /iPhone|iPad|iPod/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Mac OS X|Macintosh/.test(u) ? 'macOS' : /Windows/.test(u) ? 'Windows' : /CrOS/.test(u) ? 'ChromeOS' : /Linux/.test(u) ? 'Linux' : 'Other';
  const form = /iPad|Tablet|(Android(?!.*Mobile))/.test(u) ? 'Tablet' : /Mobi|iPhone|iPod|Android/.test(u) ? 'Phone' : 'Desktop';
  const browser = /Edg\//.test(u) ? 'Edge' : /OPR\/|Opera/.test(u) ? 'Opera' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : /Firefox\/|FxiOS/.test(u) ? 'Firefox' : /Chrome\/|CriOS/.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Other';
  return { form, browser, os };
}

/** One error message as its family: numbers, ids, web and email addresses taken out, so the same fault groups together. */
export function errorFamily(msg: string): string {
  return msg.replace(/https?:\/\/\S+/g, '<address>').replace(/\S+@\S+\.\S+/g, '<email>').replace(/\b[0-9a-f]{8,}\b/gi, '<id>').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 160);
}
