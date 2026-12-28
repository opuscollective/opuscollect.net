/**
 * The rules of picking a day and a time (the one scheduler, src/scripts/when.ts): the words for a day, what someone
 * typed as a time, how long, where it ends, sensible first choices, and the same moment on other people's clocks.
 * Pure. A choice is wall time in one zone: `day` + `start` minutes, lasting `len` minutes, which may pass midnight.
 */
import { addDays, localDay, partsIn, weekdayOf, zonedToUtc } from './booking-time.ts';
import { daysBetween, minutesApart, skyAt, timeAt } from './clock.ts';

export interface When { day: string; start: number; len: number }
export const LENGTHS = [30, 60, 120] as const;
export const LEN_MIN = 15, LEN_MAX = 720;
/** How far ahead a Session can be opened (the server's own limit). */
export const AHEAD_DAYS = 120;

const pad = (n: number) => String(n).padStart(2, '0');
const utc = (day: string) => new Date(day + 'T12:00Z');
const f = (day: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o }).format(utc(day));

/** "Today", "Tomorrow", "Friday, December 25" (with the year when it isn't this one). */
export function dayName(day: string, today: string, short = false): string {
  const n = daysBetween(today, day);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  const other = day.slice(0, 4) !== today.slice(0, 4) && Math.abs(n) > 60;
  return f(day, short ? { weekday: 'short', month: 'short', day: 'numeric', ...(other ? { year: 'numeric' } : {}) } : { weekday: 'long', month: 'long', day: 'numeric', ...(other ? { year: 'numeric' } : {}) });
}
export const fullDay = (day: string) => f(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
export const monthName = (day: string) => f(day, { month: 'long', year: 'numeric' });

export const hhmm = (min: number) => { const m = ((min % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
export const minOf = (t: string): number | null => { const m = /^(\d{1,2}):(\d{2})$/.exec(t); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** "7:00 PM" for minutes after midnight. */
export function clockText(min: number): string {
  const m = ((min % 1440) + 1440) % 1440, h = Math.floor(m / 60);
  return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`;
}
/** "7:00 – 9:00 PM", "11:00 PM – 1:00 AM": AM and PM are said twice only when they differ. */
export function rangeText(start: number, len: number): string {
  const a = clockText(start), b = clockText(start + len);
  return `${a.slice(-2) === b.slice(-2) && len < 720 ? a.slice(0, -3) : a} – ${b}`;
}
export function lengthText(len: number): string {
  const h = Math.floor(len / 60), m = len % 60;
  return [h ? `${h} ${h === 1 ? 'hr' : 'hrs'}` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

/** What someone typed as a time: 7, 7p, 7:30 pm, 730, 19:30, noon. A bare hour keeps the half of the day already chosen. */
export function readTime(text: string, near = 1140): number | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, '').replace(/\./g, '');
  if (s === 'noon') return 720;
  if (s === 'midnight') return 0;
  const m = /^(\d{1,2})(?::?(\d{2}))?(am?|pm?)?$/.exec(s);
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2] ?? 0), half = m[3]?.[0];
  if (min > 59 || h > 23 || (half && (h < 1 || h > 12))) return null;
  if (half) h = (h % 12) + (half === 'p' ? 12 : 0);
  else if (h >= 1 && h <= 12 && !/^0/.test(s)) h = (h % 12) + (near >= 720 ? 12 : 0);
  return h * 60 + min;
}

/** Where to begin: this evening at 7 while that is still a while off, else the next full hour, else tomorrow evening. Two hours. */
export function firstWhen(now: number, tz: string, len = 120): When {
  const p = partsIn(now, tz), today = localDay(now, tz);
  if (p.h < 18) return { day: today, start: 1140, len };
  if (p.h < 21) return { day: today, start: (p.h + 2) * 60, len };
  return { day: addDays(today, 1), start: 1140, len };
}
export const instants = (w: When, tz: string): { start: number; end: number } => {
  const end = w.start + w.len, start = zonedToUtc(w.day, w.start, tz);
  return { start, end: zonedToUtc(addDays(w.day, Math.floor(end / 1440)), end % 1440, tz) };
};
/** "Ends 1:00 AM Saturday": the day is named only when it is the next one. */
export function endsText(w: When): string {
  const end = w.start + w.len;
  return `Ends ${clockText(end)}${end >= 1440 ? ' ' + f(addDays(w.day, 1), { weekday: 'long' }) : ''}`;
}

/** Six weeks at most: the days a month shows, Sunday first, with the neighbours that fill its corners. */
export function monthDays(month: string): string[] {
  const first = month.slice(0, 7) + '-01', from = addDays(first, -weekdayOf(first)), next = addMonths(first, 1), out: string[] = [];
  for (let d = from; d < next || weekdayOf(d) !== 0; d = addDays(d, 1)) out.push(d);
  return out;
}
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number], t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(Math.min(d, last))}`;
}

/** Someone whose clock matters. `you` is the person looking; `names` are people who chose to show their city. */
export interface Zone { tz: string; place?: string | null; name?: string; you?: boolean }
export interface ZoneLine { who: string; place: string; time: string; day: string; sky: 'sun' | 'sunLow' | 'moon' }
/**
 * The same moment on everyone else's clock, one line per different time. Zones that read the same as the Session's
 * own say nothing: a list only appears when it has something to tell.
 */
export function zoneLines(w: When, tz: string, others: Zone[]): ZoneLine[] {
  const { start, end } = instants(w, tz), by = new Map<number, { zones: Zone[]; tz: string }>();
  for (const o of others) { const a = minutesApart(o.tz, tz, start); if (!a) continue; const g = by.get(a); if (g) g.zones.push(o); else by.set(a, { zones: [o], tz: o.tz }); }
  return [...by.values()].sort((a, b) => Number(b.zones.some((z) => z.you)) - Number(a.zones.some((z) => z.you))).map((g) => {
    const you = g.zones.some((z) => z.you), names = [...new Set(g.zones.filter((z) => !z.you && z.name).map((z) => z.name!))], all = [...(you ? ['You'] : []), ...names];
    const day = localDay(start, g.tz), d = daysBetween(w.day, day);
    const who = all.length > 2 ? `${all[0]}, ${all[1]} and ${all.length - 2} more` : all.join(' and ');
    return { who, place: [...new Set(g.zones.map((z) => z.place).filter((x): x is string => !!x))].slice(0, 2).join(', '), time: w.len ? spanAt(start, end, g.tz) : timeAt(start, g.tz), day: d ? f(day, { weekday: 'long' }) : '', sky: skyAt(start, g.tz) };
  });
}
/** "1:00 – 3:00 AM" for two instants in a zone. */
export function spanAt(start: number, end: number, tz: string): string {
  const a = timeAt(start, tz), b = timeAt(end, tz);
  return `${a.slice(-2) === b.slice(-2) && end - start < 43_200_000 ? a.slice(0, -3) : a} – ${b}`;
}
/** A saved moment on the reader's own clock: "1:00 – 3:00 AM, Sat, Dec 26". Null when it reads the same as the Session's zone. */
export function yourTime(start: number, end: number | null, tz: string, mine: string): string | null {
  if (!minutesApart(mine, tz, start)) return null;
  const a = localDay(start, tz), b = localDay(start, mine);
  return (end ? spanAt(start, end, mine) : timeAt(start, mine)) + (a === b ? '' : `, ${f(b, { weekday: 'short', month: 'short', day: 'numeric' })}`);
}
