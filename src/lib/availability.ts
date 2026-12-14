/**
 * Published availability for creative-to-creative sessions (Bogo 2026-12-14). Pure rules, shared by the server, the
 * pages and the tests. A member keeps one private document (weekly hours, extra dates, blocked days, durations,
 * notice, time zone, status); other people only ever see the free start times computed from it.
 * No payments, deposits or fees anywhere in this feature.
 */
import { zoneName } from './place-tz.ts';
import { DAY_MS, SLOT_MS, addDays, cells, isDay, isTimeZone, weekdayOf, zonedToUtc } from './booking-time.ts';

export const SESSION_TYPES: readonly (readonly [string, string])[] = [
  ['recording', 'Recording'], ['production', 'Production'], ['songwriting', 'Songwriting'],
  ['mixing', 'Mixing'], ['mastering', 'Mastering'], ['general', 'General session'],
];
export const SESSION_TYPE_KEYS = SESSION_TYPES.map((t) => t[0]);
export const typeLabel = (k: string) => SESSION_TYPES.find((t) => t[0] === k)?.[1] ?? 'Session';

export type AvailStatus = 'open' | 'connections' | 'inquiry' | 'off';
export const AVAIL_STATUS: Record<AvailStatus, string> = { open: 'Open to sessions', connections: 'Connections only', inquiry: 'By inquiry', off: 'Unavailable' };
export const AVAIL_STATUS_HINT: Record<AvailStatus, string> = {
  open: 'Anyone signed in can request a time you publish.',
  connections: 'Only your connections can request a time you publish.',
  inquiry: 'Anyone can ask for a time; no hours are shown.',
  off: 'Nobody can request a session.',
};

export interface Rule { weekday: number; start_min: number; end_min: number }
export interface DateRule { day: string; start_min: number; end_min: number }
export interface Availability {
  status: AvailStatus;
  types: string[];
  remote: boolean;
  inPerson: boolean;
  tz: string;
  weekly: Rule[];
  dates: DateRule[];
  blocked: string[];
  durations: number[];
  noticeHours: number;
  horizonDays: number;
  placeId: string;
}

export const DURATION_CHOICES = [30, 60, 90, 120, 180, 240, 360, 480];
export const NOTICE_CHOICES = [0, 12, 24, 48, 168];
export const HORIZON_CHOICES = [14, 30, 60, 90];
export const DEFAULT_AVAILABILITY: Availability = {
  status: 'off', types: [], remote: true, inPerson: false, tz: 'UTC', weekly: [], dates: [], blocked: [],
  durations: [60, 120, 180], noticeHours: 24, horizonDays: 30, placeId: '',
};

const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : NaN);
const range = (s: unknown, e: unknown): [number, number] | null => {
  const a = int(s), b = int(e);
  if (!(a >= 0 && b <= 1440 && b > a) || a % 15 || b % 15) return null;
  return [a, b];
};

/** Validates and clamps everything; anything unknown falls back to the default. Never throws. */
export function cleanAvailability(raw: unknown): Availability {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_AVAILABILITY;
  const status = (['open', 'connections', 'inquiry', 'off'] as const).find((s) => s === r.status) ?? d.status;
  const types = Array.isArray(r.types) ? [...new Set(r.types.filter((t): t is string => typeof t === 'string' && SESSION_TYPE_KEYS.includes(t)))] : [];
  const tz = typeof r.tz === 'string' && r.tz.length <= 60 && isTimeZone(r.tz) ? r.tz : d.tz;
  const perDay = new Map<number, number>();
  const weekly: Rule[] = [];
  for (const w of Array.isArray(r.weekly) ? r.weekly.slice(0, 40) : []) {
    const x = w as Record<string, unknown>, wd = int(x?.weekday), rg = range(x?.start_min, x?.end_min);
    if (!(wd >= 0 && wd <= 6) || !rg) continue;
    if ((perDay.get(wd) ?? 0) >= 4) continue;
    perDay.set(wd, (perDay.get(wd) ?? 0) + 1);
    weekly.push({ weekday: wd, start_min: rg[0], end_min: rg[1] });
  }
  weekly.sort((a, b) => a.weekday - b.weekday || a.start_min - b.start_min);
  const dates: DateRule[] = [];
  for (const w of Array.isArray(r.dates) ? r.dates.slice(0, 120) : []) {
    const x = w as Record<string, unknown>, rg = range(x?.start_min, x?.end_min);
    if (typeof x?.day !== 'string' || !isDay(x.day) || !rg) continue;
    if (dates.filter((q) => q.day === x.day).length >= 4 || dates.length >= 60) continue;
    dates.push({ day: x.day, start_min: rg[0], end_min: rg[1] });
  }
  dates.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.start_min - b.start_min));
  const blocked = [...new Set((Array.isArray(r.blocked) ? r.blocked : []).filter((x): x is string => typeof x === 'string' && isDay(x)))].sort().slice(0, 120);
  const durs = [...new Set((Array.isArray(r.durations) ? r.durations : []).map(int).filter((m) => m >= 30 && m <= 480 && m % 15 === 0))].sort((a, b) => a - b).slice(0, 8);
  const notice = int(r.noticeHours), horizon = int(r.horizonDays);
  return {
    status, types, remote: r.remote === undefined ? d.remote : r.remote === true, inPerson: r.inPerson === true, tz, weekly, dates, blocked,
    durations: durs.length ? durs : [...d.durations],
    noticeHours: notice >= 0 && notice <= 720 ? notice : d.noticeHours,
    horizonDays: horizon >= 7 && horizon <= 180 ? horizon : d.horizonDays,
    placeId: typeof r.placeId === 'string' ? r.placeId.slice(0, 80) : '',
  };
}

/** What a viewer may do with this member's availability. `slots` = pick a published time; `inquiry` = propose any time; null = nothing. */
export function mayRequest(status: AvailStatus, o: { isConnection: boolean }): 'slots' | 'inquiry' | null {
  if (status === 'open') return 'slots';
  if (status === 'connections') return o.isConnection ? 'slots' : null;
  if (status === 'inquiry') return 'inquiry';
  return null;
}

export const STEP_MIN = 30;

/**
 * Free start times per local day (in the member's zone). A start is offered only when it is inside that day's hours
 * (weekly rules plus extra dates), the whole session fits, no occupied 15-minute cell is touched, it is past the
 * minimum notice and inside the horizon, and the day is not blocked. The reason a time is missing is never returned.
 */
export function freeSlots(q: { avail: Availability; taken: Set<number>; now: number; fromDay: string; days: number; minutes: number }): { day: string; starts: number[] }[] {
  const { avail: a } = q;
  const earliest = q.now + a.noticeHours * 3_600_000;
  const latest = q.now + a.horizonDays * DAY_MS;
  const blocked = new Set(a.blocked);
  const out: { day: string; starts: number[] }[] = [];
  for (let i = 0; i < Math.min(q.days, 120); i++) {
    const day = addDays(q.fromDay, i);
    const starts = new Set<number>();
    if (!blocked.has(day)) {
      const wd = weekdayOf(day);
      const rules = [...a.weekly.filter((r) => r.weekday === wd), ...a.dates.filter((r) => r.day === day)];
      for (const r of rules) {
        for (let m = r.start_min; m + q.minutes <= r.end_min; m += STEP_MIN) {
          const at = zonedToUtc(day, m, a.tz);
          if (at < earliest || at > latest) continue;
          if (cells(at, q.minutes).some((c) => q.taken.has(c))) continue;
          starts.add(at);
        }
      }
    }
    out.push({ day, starts: [...starts].sort((x, y) => x - y) });
  }
  return out;
}

export { SLOT_MS };

/**
 * The zone a member's hours are in (Bogo 2026-12-14 QA D3). Never silently UTC: a member opening availability for the
 * first time gets their city's zone, else their browser's. A saved zone is never changed here; when it differs from
 * the city's (older saves defaulted to UTC) the page asks once, in one line, whether to switch (`confirm`).
 */
export function defaultZone(o: { saved: string; fresh: boolean; cityTz?: string | null; browserTz?: string | null }): { tz: string; source: 'saved' | 'city' | 'browser' | 'utc'; confirm: boolean } {
  const valid = (z?: string | null) => !!z && isTimeZone(z);
  if (!o.fresh) return { tz: o.saved, source: 'saved', confirm: valid(o.cityTz) && zoneName(o.cityTz!) !== zoneName(o.saved) };
  if (valid(o.cityTz)) return { tz: o.cityTz!, source: 'city', confirm: false };
  if (valid(o.browserTz)) return { tz: o.browserTz!, source: 'browser', confirm: false };
  return { tz: 'UTC', source: 'utc', confirm: false };
}

/** The first session kind that fits what the member does, so "Open to sessions" can be saved without hunting for one. */
export function defaultSessionType(specialty: string | null | undefined): string {
  const k = specialty ?? '';
  if (/mastering/.test(k)) return 'mastering';
  if (/mixing/.test(k)) return 'mixing';
  if (/producer|dj|arranger|composer/.test(k)) return 'production';
  if (/songwriter/.test(k)) return 'songwriting';
  if (/recording-artist|vocalist|audio-engineer|instrumentalist/.test(k)) return 'recording';
  return 'general';
}
