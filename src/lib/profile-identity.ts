/**
 * Profile identity (Bogo 2026-12-24): the optional facts a member shares about themselves, who may see each one, and the
 * numbers in the header. Pure rules only: nothing here reads a database (src/server/identity.ts does), so every rule is
 * tested in tests/profile-identity.test.ts.
 *
 * Privacy, in one place:
 * - every fact has one audience: everyone on Opus, connections, or only the member;
 * - age and birthday start as "only me", are for signed-in members only, and are never part of any list, search, card,
 *   filter, metadata or structured data;
 * - a birth year never leaves the server. Showing the age sends a number; showing the birthday sends a month and a day.
 *   Someone who is shown both can work out the year, and the editor says so before the second one is switched on;
 * - Opus is for people of 18 and over (LEGAL.minAge), so a date that says otherwise is refused and not stored.
 */
import { PLACE_BY_ID } from '../data/places.ts';
import { DEFAULT_LOOK, cleanLook, type Look } from './profile-look.ts';
export { DEFAULT_LOOK, bannerStyle, cleanLook, type Look } from './profile-look.ts';

/* ---------- who may see it ---------- */

export type Audience = 'all' | 'connections' | 'me';
export const AUDIENCES: { key: Audience; label: string }[] = [
  { key: 'all', label: 'Everyone' }, { key: 'connections', label: 'Connections' }, { key: 'me', label: 'Only me' },
];
export const isAudience = (v: unknown): v is Audience => v === 'all' || v === 'connections' || v === 'me';

/** Who is looking. `public` = signed out (only while PUBLIC_PROFILE_LINKS is on). */
export type Viewer = 'me' | 'connections' | 'all' | 'public' | 'blocked';

/** Everything with an audience. Facts and stats first, then the parts of the page (the keys of PAGE_SECTIONS). */
export const FACT_KEYS = ['age', 'birthday', 'location', 'hometown', 'since', 'genres', 'languages', 'roles', 'orgs', 'tools', 'influences', 'rotation', 'workingOn', 'lookingFor', 'philosophy', 'joined', 'links', 'sound', 'worksCount', 'followers'] as const;
export const SECTION_KEYS = ['works', 'credits', 'demos', 'photos', 'about', 'posts', 'availability', 'connections', 'collaborators'] as const;
export type FactKey = (typeof FACT_KEYS)[number];
export type SectionKey = (typeof SECTION_KEYS)[number];
export type VisKey = FactKey | SectionKey;
export const VIS_KEYS: readonly VisKey[] = [...FACT_KEYS, ...SECTION_KEYS];
export const isVisKey = (v: unknown): v is VisKey => typeof v === 'string' && (VIS_KEYS as readonly string[]).includes(v);
/** Never shown to someone who is signed out, whatever the member chose. */
export const MEMBERS_ONLY: readonly VisKey[] = ['age', 'birthday', 'followers', 'connections', 'collaborators', 'availability', 'posts', 'demos'];

export type VisMap = Partial<Record<VisKey, Audience>>;
export const defaultAudience = (k: VisKey): Audience => (k === 'age' || k === 'birthday' ? 'me' : 'all');
export const audienceOf = (vis: VisMap, k: VisKey): Audience => vis[k] ?? defaultAudience(k);

/** Only known keys and known audiences; a key at its default is not kept. */
export function cleanVis(raw: unknown): VisMap {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, out: VisMap = {};
  for (const k of VIS_KEYS) if (isAudience(o[k]) && o[k] !== defaultAudience(k)) out[k] = o[k] as Audience;
  return out;
}

/** The one rule. The member always sees their own; the narrowest reading wins everywhere else. */
export function maySee(vis: VisMap, k: VisKey, viewer: Viewer): boolean {
  if (viewer === 'me') return true;
  if (viewer === 'blocked') return false;
  const a = audienceOf(vis, k);
  if (a === 'me') return false;
  if (viewer === 'public') return a === 'all' && !MEMBERS_ONLY.includes(k);
  return a === 'all' || viewer === 'connections';
}

/* ---------- birthday and age ---------- */

export interface Birth { month: number; day: number; year: number | null }
export const MIN_AGE = 18;
const MAX_AGE = 120;
export interface Day { y: number; m: number; d: number }

export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Days in a month; February is 29 when the year is not known. */
export const daysIn = (month: number, year: number | null = null) => (month === 2 ? (year === null || isLeap(year) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31);

/** Today's date where the member lives, so an age changes at their midnight and not at the server's. */
export function dayIn(tz: string | null | undefined, at: number): Day {
  const read = (timeZone: string) => {
    const p = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(at);
    const n = (t: string) => Number(p.find((x) => x.type === t)?.value);
    return { y: n('year'), m: n('month'), d: n('day') };
  };
  try { return read(tz || 'UTC'); } catch { return read('UTC'); }
}

/** Whole years lived on `today`. Someone born on 29 February turns a year older on 1 March when there is no 29th. */
export function ageOn(b: Birth, today: Day): number | null {
  if (b.year === null) return null;
  const n = today.y - b.year - (today.m < b.month || (today.m === b.month && today.d < b.day) ? 1 : 0);
  return n >= 0 && n <= MAX_AGE ? n : null;
}

export type BirthResult = { ok: true; birth: Birth | null } | { ok: false; error: string; field: 'birth' };
/** What the member typed. An empty month and day clears it. The year is optional. */
export function cleanBirth(raw: unknown, today: Day): BirthResult {
  if (raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) return { ok: false, error: 'Choose a month and a day.', field: 'birth' };
  const o = (raw ?? {}) as Record<string, unknown>;
  const int = (v: unknown) => { if (v === null || v === undefined || v === '') return null; const n = typeof v === 'boolean' ? NaN : Number(v); return Number.isInteger(n) ? n : NaN; };
  const month = int(o.month), day = int(o.day), year = int(o.year);
  const bad = (error: string): BirthResult => ({ ok: false, error, field: 'birth' });
  if (month === null && day === null) return year === null ? { ok: true, birth: null } : bad('Add the month and day too.');
  if (month === null || day === null) return bad('Add both the month and the day.');
  if (!(month >= 1 && month <= 12)) return bad('Choose a month.');
  if (year !== null && !(year >= today.y - MAX_AGE && year <= today.y)) return bad('Check the year.');
  if (!(day >= 1 && day <= daysIn(month, year))) return bad(month === 2 && day === 29 ? 'There was no 29 February that year.' : 'That month doesn’t have that day.');
  const birth: Birth = { month, day, year };
  if (year !== null) {
    const age = ageOn(birth, today);
    if (age === null) return bad('Check the date.');
    if (age < MIN_AGE) return bad(`Opus is for people ${MIN_AGE} and over. Nothing was saved.`);
  }
  return { ok: true, birth };
}

/** "March 14" the way the reader writes dates. 2024 is a leap year, so 29 February is always a real day. */
export function birthdayLabel(b: Pick<Birth, 'month' | 'day'>, locale = 'en-US'): string {
  const f = (l: string) => new Intl.DateTimeFormat(l, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2024, b.month - 1, b.day));
  try { return f(locale); } catch { return f('en-US'); }
}

export interface BirthView { age: number | null; birthday: string | null; isToday: boolean }
/** What this viewer is told. Never the year, and nothing at all about anyone who would be under 18. */
export function birthFor(b: Birth | null, vis: VisMap, viewer: Viewer, today: Day, locale?: string): BirthView {
  const none: BirthView = { age: null, birthday: null, isToday: false };
  if (!b) return none;
  const age = ageOn(b, today);
  if (b.year !== null && (age === null || age < MIN_AGE)) return none;
  const showAge = maySee(vis, 'age', viewer) && audienceOf(vis, 'age') !== 'me';
  const showDay = maySee(vis, 'birthday', viewer) && audienceOf(vis, 'birthday') !== 'me';
  return {
    age: showAge ? age : null,
    birthday: showDay ? birthdayLabel(b, locale) : null,
    isToday: showDay && today.m === b.month && today.d === b.day,
  };
}
/** Whether showing both lets the same people work out the year. */
export const yearIsImplied = (b: Birth | null, vis: VisMap) => !!b && b.year !== null && audienceOf(vis, 'age') !== 'me' && audienceOf(vis, 'birthday') !== 'me';

/** English pages, the reader's own order of day and month. Anything that is not a valid English locale reads as en-US. */
export function readerLocale(accept: string | null | undefined): string {
  for (const part of (accept ?? '').split(',')) {
    const tag = part.split(';')[0]!.trim();
    if (!/^en(-[A-Za-z0-9]{2,8})*$/.test(tag)) continue;
    try { return Intl.getCanonicalLocales(tag)[0] ?? 'en-US'; } catch { /* next */ }
  }
  return 'en-US';
}

/* ---------- the other facts ---------- */

export const LANGUAGES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'nl', 'sv', 'no', 'da', 'fi', 'is', 'pl', 'cs', 'sk', 'hu', 'ro', 'bg', 'el', 'sr', 'hr', 'sq', 'uk', 'ru', 'tr', 'ar', 'he', 'fa', 'ur', 'hi', 'bn', 'pa', 'gu', 'ta', 'te', 'ml', 'mr', 'ne', 'si', 'zh', 'yue', 'ja', 'ko', 'vi', 'th', 'id', 'ms', 'fil', 'sw', 'am', 'so', 'yo', 'ig', 'ha', 'zu', 'xh', 'af', 'sn', 'ln', 'rw', 'wo', 'tw', 'ht', 'jam', 'ga', 'cy', 'eu', 'ca', 'gl', 'ase'] as const;
const LANG_NAMES: Record<string, string> = { ase: 'American Sign Language', jam: 'Jamaican Patois', tw: 'Twi', fil: 'Filipino', yue: 'Cantonese' };
export const languageName = (code: string): string => {
  if (LANG_NAMES[code]) return LANG_NAMES[code]!;
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code; } catch { return code; }
};
export const TOOL_IDEAS = ['Ableton Live', 'Logic Pro', 'Pro Tools', 'FL Studio', 'Cubase', 'Studio One', 'Reaper', 'GarageBand', 'MPC', 'Maschine', 'Serato', 'Rekordbox', 'Photoshop', 'Illustrator', 'Lightroom', 'Premiere Pro', 'DaVinci Resolve', 'Final Cut Pro', 'After Effects', 'Blender', 'Figma'];
export const LOOKING_IDEAS = ['Producers', 'Vocalists', 'Songwriters', 'Engineers', 'Musicians', 'Visual artists', 'Videographers', 'Studio time', 'Live shows', 'Management', 'Feedback'];

/** Short bio in the header: three natural lines at most. The long one is `profiles.bio`. */
export const TAGLINE_MAX = 160;
export const cleanTagline = (v: unknown) => String(v ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 3).join('\n').slice(0, TAGLINE_MAX).trim();

export interface Facts {
  hometown: string; languages: string[]; tools: string[]; influences: string[]; rotation: string[]; lookingFor: string[];
  workingOn: string; philosophy: string;
  /** What plays from the header: `demo:<id>` (a public Sound of theirs) or a release id. '' = none. */
  sound: string;
  look: Look;
}
export type FactInput = keyof Facts;
export const EMPTY_FACTS: Facts = { hometown: '', languages: [], tools: [], influences: [], rotation: [], lookingFor: [], workingOn: '', philosophy: '', sound: '', look: DEFAULT_LOOK };
export const FACT_MAX: Record<'languages' | 'tools' | 'influences' | 'rotation' | 'lookingFor', number> = { languages: 8, tools: 12, influences: 12, rotation: 5, lookingFor: 6 };
export const TEXT_MAX = { workingOn: 100, philosophy: 160, tag: 48, song: 90 };

const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');
const tags = (v: unknown, max: number, len: number) => {
  const seen = new Set<string>(), out: string[] = [];
  for (const x of Array.isArray(v) ? v : []) { const t = line(x, len), k = t.toLowerCase(); if (t && !seen.has(k) && out.length < max) { seen.add(k); out.push(t); } }
  return out;
};

export function cleanFacts(raw: unknown): Facts {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    hometown: typeof o.hometown === 'string' && o.hometown.length <= 120 && PLACE_BY_ID.get(o.hometown) ? o.hometown : '',
    languages: tags(o.languages, FACT_MAX.languages, 8).filter((x) => (LANGUAGES as readonly string[]).includes(x)),
    tools: tags(o.tools, FACT_MAX.tools, TEXT_MAX.tag), influences: tags(o.influences, FACT_MAX.influences, TEXT_MAX.tag),
    rotation: tags(o.rotation, FACT_MAX.rotation, TEXT_MAX.song), lookingFor: tags(o.lookingFor, FACT_MAX.lookingFor, TEXT_MAX.tag),
    workingOn: line(o.workingOn, TEXT_MAX.workingOn), philosophy: line(o.philosophy, TEXT_MAX.philosophy),
    sound: typeof o.sound === 'string' && /^(demo:)?[\w-]{1,40}$/.test(o.sound) ? o.sound : '',
    look: cleanLook(o.look),
  };
}
/* ---------- the numbers in the header ---------- */

/**
 * Works = the published works on Opus this member really has a part in, each counted once:
 *   1. their own published releases (an album is one work, never its track count), and
 *   2. published releases of others where they hold a credit they confirmed.
 * Drafts, declined or unanswered credits, sounds, posts and hand-typed credits (which point at nothing on Opus) are
 * not counted. The same title by the same artist entered twice is one work: several members can each have added it.
 */
export interface CountedWork { id: string; title: string; artist?: string | null }
export const workKey = (w: CountedWork) => (w.title.trim() + '|' + (w.artist ?? '').trim()).toLowerCase().replace(/\s+/g, ' ');
export const countWorks = (list: CountedWork[]) => new Set(list.map((w) => (w.title.trim() ? workKey(w) : w.id))).size;

/** 980 · 12.4K · 1.2M: exact up to 9,999, then short. The full number stays in the label for screen readers. */
export function shortCount(n: number, locale = 'en-US'): string {
  const f = (o: Intl.NumberFormatOptions) => { try { return new Intl.NumberFormat(locale, o).format(n); } catch { return new Intl.NumberFormat('en-US', o).format(n); } };
  return n < 10_000 ? f({}) : f({ notation: 'compact', maximumFractionDigits: 1, roundingMode: 'trunc' } as Intl.NumberFormatOptions);
}
export const plural = (n: number, one: string, many = one + 's') => (n === 1 ? one : many);

/** "Connected with Jabba, Meaditorial and 8 others you know". `names` are the ones that can be named. */
export function mutualLine(names: string[], total: number): string {
  if (total <= 0) return '';
  const shown = names.slice(0, 2);
  if (!shown.length) return `${total} ${plural(total, 'mutual connection')}`;
  const rest = Math.max(0, total - shown.length);
  if (!rest) return 'Connected with ' + shown.join(' and ');
  return `Connected with ${shown.join(', ')} and ${rest} ${plural(rest, 'other')} you know`;
}

/** Roles on one line: the main one, up to `max` in all, and how many more. */
export const roleLine = (roles: string[], max = 4) => ({ shown: roles.slice(0, max), more: Math.max(0, roles.length - max) });

/* ---------- the order of the page ---------- */

/** Parts a member can arrange. Each stands in its own column on wide screens; phones read them in this one order. */
export const ORDER_KEYS = ['works', 'demos', 'credits', 'posts', 'about', 'photos', 'availability', 'collaborators', 'connections'] as const;
export const SECTION_LABEL: Record<SectionKey, string> = { works: 'Discography', demos: 'Sounds', credits: 'Credits', posts: 'Recent posts', about: 'Highlights', photos: 'Gallery', availability: 'Availability', collaborators: 'Works with', connections: 'Connections' };
export const cleanOrder = (raw: unknown): SectionKey[] => {
  const given = (Array.isArray(raw) ? raw : []).filter((k): k is SectionKey => (ORDER_KEYS as readonly unknown[]).includes(k));
  return [...new Set([...given, ...ORDER_KEYS])];
};
