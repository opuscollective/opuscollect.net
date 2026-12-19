/**
 * The admin dashboard's arithmetic (/account/access). Pure, so `node --test` covers it: tests/insights.test.ts.
 * Every figure the page shows is a count read from the database (src/server/insights.ts); nothing here estimates,
 * smooths or fills in. A day with nobody is drawn as an empty day.
 */

export const DAY = 86_400_000;
/** Days on the dashboard are Opus's home days (Birmingham, Alabama), so "today" matches the founder's clock. */
export const HOME_ZONE = 'America/Chicago';

/** How far a time zone is from UTC at a moment, in milliseconds (negative west of Greenwich). Follows daylight time. */
export function zoneOffsetMs(zone: string, at: number): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(at));
    const v = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const local = Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second'));
    return local - Math.floor(at / 1000) * 1000;
  } catch { return 0; }
}

/** Opus's home day number for a moment (days since 1970, Central Time). */
export const homeDay = (at: number) => Math.floor((at + zoneOffsetMs(HOME_ZONE, at)) / DAY);
/** When a home day begins, in UTC milliseconds. */
export function homeDayStart(at: number): number {
  const local = homeDay(at) * DAY;
  const guess = local - zoneOffsetMs(HOME_ZONE, local);
  return local - zoneOffsetMs(HOME_ZONE, guess);
}

/** The day number (days since 1970 in the zone) a moment falls on. The same sum SQL uses: (at + offset) / DAY. */
export const dayOf = (at: number, offset: number) => Math.floor((at + offset) / DAY);

export interface DayCount { day: number; n: number; label: string; weekday: string }
/**
 * The last `days` days ending today, oldest first, each with its real count. Days the database returned nothing for
 * are 0; rows outside the window or with odd values are ignored.
 */
export function daySeries(rows: readonly { day: number; n: number }[], today: number, days: number): DayCount[] {
  const by = new Map<number, number>();
  for (const r of rows) if (Number.isFinite(r.day) && Number.isFinite(r.n) && r.n > 0) by.set(Math.floor(r.day), (by.get(Math.floor(r.day)) ?? 0) + Math.floor(r.n));
  const out: DayCount[] = [];
  for (let d = today - days + 1; d <= today; d++) {
    const date = new Date(d * DAY);
    out.push({
      day: d, n: by.get(d) ?? 0,
      label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      weekday: date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
    });
  }
  return out;
}

/** A bar's height as a share of the tallest bar, 0 to 100. An empty series has no tall bar: every bar is 0. */
export function barHeights(series: readonly { n: number }[]): number[] {
  const max = Math.max(0, ...series.map((s) => s.n));
  return series.map((s) => (max > 0 ? Math.round((s.n / max) * 100) : 0));
}

/** A whole-number share, 0 when there is nothing to take a share of. Never above 100. */
export function share(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0;
  return Math.min(100, Math.round((part / whole) * 100));
}

export interface Step { key: string; label: string; n: number }
export interface StepRow extends Step { ofFirst: number; lost: number }
/**
 * The onboarding steps beside each other: each step's share of the first (accounts), and how many fewer people than
 * the step before. Steps are counted separately from their own tables, so a later step is never assumed from an
 * earlier one; a later step larger than the one before simply shows no loss.
 */
export function funnelRows(steps: readonly Step[]): StepRow[] {
  const first = steps[0]?.n ?? 0;
  return steps.map((s, i) => ({ ...s, ofFirst: i === 0 ? (first > 0 ? 100 : 0) : share(s.n, first), lost: i === 0 ? 0 : Math.max(0, steps[i - 1]!.n - s.n) }));
}

/** "just now", "12 min ago", "3 hr ago", "yesterday", "5 days ago", then the date. */
export function ago(at: number, now: number): string {
  const d = Math.max(0, now - at);
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return Math.floor(d / 60_000) + ' min ago';
  if (d < DAY) return Math.floor(d / 3_600_000) + ' hr ago';
  if (d < 2 * DAY) return 'yesterday';
  if (d < 14 * DAY) return Math.floor(d / DAY) + ' days ago';
  return new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** "+3 this week" beside a total; nothing when the week added nothing (no "+0"). */
export const weekNote = (n: number) => (n > 0 ? '+' + n + ' this week' : '');
