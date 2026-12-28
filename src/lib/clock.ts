/**
 * Local time, anywhere: what time it is in a city, how far ahead or behind that is, and what part of the day.
 * Pure (Intl knows daylight saving), shared by World, Sessions, the scheduler and the tests. Which zone a city is in:
 * src/lib/tz-any.ts. No location of a person is worked out here; callers pass only a place that is already public.
 */
import { DAY_MS, localDay, offsetAt, partsIn } from './booking-time.ts';
import { sunAt, sunlight } from './sun.ts';
import { ZONE_NAMES } from './place-tz.ts';

const MINUS = '\u2212';
const timeFmt = new Map<string, Intl.DateTimeFormat>();
/** "7:36 AM" on that city's wall. */
export function timeAt(ts: number, tz: string): string {
  let f = timeFmt.get(tz);
  if (!f) timeFmt.set(tz, (f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })));
  return f.format(new Date(ts)).replace(/\u202f/g, ' ');
}

/** Minutes `tz` is ahead of `from` at that moment (negative = behind). */
export const minutesApart = (tz: string, from: string, ts: number): number => Math.round((offsetAt(ts, tz) - offsetAt(ts, from)) / 60_000);

const QUARTER: Record<number, string> = { 15: '¼', 30: '½', 45: '¾' };
const hours = (min: number) => { const m = Math.abs(min), h = Math.floor(m / 60), q = QUARTER[m % 60] ?? ''; return `${h || (q ? '' : '0')}${q}`; };
/** "6 hours ahead", "5½ hours behind", "Same time as you". */
export function apartWords(min: number): string {
  if (!min) return 'Same time as you';
  return `${hours(min)} ${Math.abs(min) <= 60 ? 'hour' : 'hours'} ${min > 0 ? 'ahead' : 'behind'}`;
}
/** "+6 hrs", "−2 hrs", "+1 hr"; "Same time" at zero. */
export const apartShort = (min: number): string => (min ? `${min > 0 ? '+' : MINUS}${hours(min)} ${Math.abs(min) <= 60 ? 'hr' : 'hrs'}` : 'Same time');

/** Whole days between two calendar days. */
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / DAY_MS);
/** The day it is there, seen from here: Today, Yesterday or Tomorrow. */
export function dayThere(ts: number, tz: string, from: string): 'Today' | 'Yesterday' | 'Tomorrow' {
  const d = daysBetween(localDay(ts, from), localDay(ts, tz));
  return d > 0 ? 'Tomorrow' : d < 0 ? 'Yesterday' : 'Today';
}

export type Part = 'Morning' | 'Afternoon' | 'Evening' | 'Night';
export const partOfDay = (hour: number): Part => (hour >= 5 && hour < 12 ? 'Morning' : hour >= 12 && hour < 17 ? 'Afternoon' : hour >= 17 && hour < 21 ? 'Evening' : 'Night');
/** The sky over a point: day, low sun, or night. Without a point, the hour decides. */
export function skyAt(ts: number, tz: string, at?: { lat: number; lng: number } | null): 'sun' | 'sunLow' | 'moon' {
  if (at) { const l = sunlight(at.lat, at.lng, sunAt(new Date(ts))); return l > 0.1 ? 'sun' : l > -0.1 ? 'sunLow' : 'moon'; }
  const h = partsIn(ts, tz).h;
  return h >= 7 && h < 18 ? 'sun' : h === 6 || h === 18 ? 'sunLow' : 'moon';
}

const names = new Map(ZONE_NAMES);
/** A zone by the name people use: "Central Time", "UK Time", "Singapore Standard Time". */
export function zoneLabel(tz: string): string {
  const known = names.get(tz); if (known) return known;
  try {
    const n = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longGeneric' }).formatToParts(0).find((p) => p.type === 'timeZoneName')?.value;
    if (n && !/^GMT/.test(n)) return n;
  } catch { /* an older browser: the id below */ }
  return tz.replace(/^.*\//, '').replace(/_/g, ' ') + ' time';
}

export interface Clock { time: string; apart: number; words: string; short: string; day: 'Today' | 'Yesterday' | 'Tomorrow'; part: Part; sky: 'sun' | 'sunLow' | 'moon' }
/** Everything a clock can say about a place, for someone whose own zone is `from`. */
export function clockFor(ts: number, tz: string, from: string, at?: { lat: number; lng: number } | null): Clock {
  const apart = minutesApart(tz, from, ts);
  return { time: timeAt(ts, tz), apart, words: apartWords(apart), short: apartShort(apart), day: dayThere(ts, tz, from), part: partOfDay(partsIn(ts, tz).h), sky: skyAt(ts, tz, at) };
}

export interface ZoneOf { tz: string }
/**
 * The hours that are waking hours (by default 9 AM to 11 PM) in every one of the zones, over the 24 hours from `from`,
 * as [start, end] instants. An empty list means there is no such hour, which is said rather than hidden.
 */
export function sharedHours(zones: string[], from: number, open = 9, close = 23): [number, number][] {
  const step = 1_800_000, out: [number, number][] = [], t0 = Math.ceil(from / step) * step;
  const ok = (t: number) => zones.every((z) => { const p = partsIn(t, z), m = p.h * 60 + p.min; return m >= open * 60 && m < close * 60; });
  for (let i = 0; i < 48; i++) { const t = t0 + i * step; if (!ok(t)) continue; const last = out[out.length - 1]; if (last && last[1] === t) last[1] = t + step; else out.push([t, t + step]); }
  return out;
}
