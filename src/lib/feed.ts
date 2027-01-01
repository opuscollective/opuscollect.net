/**
 * The Opus feed's rules (Bogo 2026-12-21). Pure, so every rule here is tested (tests/feed.test.ts).
 *
 * Following is strictly newest first. For You is a few plain points, the same idea as Discover's ranking: nothing is
 * learned, nothing is stored about what a member looks at, and every post can say why it is there.
 *
 * For You, in words: take the next window of recent posts, give each one points for who made it (someone you follow,
 * a connection, the same specialty, a shared genre, the same city), for how people answered it weighed against the size
 * of its author's audience (so a small account's ten likes count for more than a large account's ten), and for how new
 * it is. Then lay them out so nobody appears more than twice in a row, and so one place in five goes to an emerging
 * creative when there is one to show.
 */

export const FEED = {
  /** Posts a page of Following returns. */
  page: 20,
  /** Recent posts one For You page weighs against each other. */
  window: 30,
  commentMax: 500,
  commentsPage: 30,
  /** One audio file on a post. Longer work belongs in Sounds and is shared by reference. */
  audioAccountBytes: 500 * 1024 * 1024, audioMaxBytes: 10 * 1024 * 1024,
  audioMaxMs: 5 * 60_000,
  audioTitleMax: 80,
  /** Emerging: joined in the last 30 days, or followed by fewer than this many people. */
  emergingDays: 30,
  emergingFollowers: 25,
  /** One place in this many is held for an emerging creative. */
  emergingEvery: 5,
  /** At most this many posts in a row from one person. */
  runMax: 2,
} as const;

export const FEED_TABS = ['for-you', 'following'] as const;
export type FeedTab = (typeof FEED_TABS)[number];
export const isFeedTab = (v: unknown): v is FeedTab => v === 'for-you' || v === 'following';

/* Cursor: the (time, id) of the last row a page ended on. Opaque to the page; never an offset. */
export interface Cursor { at: number; id: string }
export const encodeCursor = (c: Cursor): string => c.at.toString(36) + '.' + c.id;
export function decodeCursor(v: unknown): Cursor | null {
  if (typeof v !== 'string' || v.length > 80) return null;
  const m = /^([0-9a-z]{1,12})\.([\w-]{1,60})$/.exec(v);
  if (!m) return null;
  const at = parseInt(m[1]!, 36);
  return Number.isFinite(at) && at > 0 ? { at, id: m[2]! } : null;
}

/** What the ranking knows about one post. Nothing here is private to anyone but the viewer. */
export interface Candidate {
  id: string; authorId: string; at: number;
  likes: number; comments: number; reposts: number;
  /** People who follow the author. */
  audience: number;
  authorJoinedAt: number;
  mine: boolean; follows: boolean; connected: boolean;
  sameSpecialty: boolean; sharedGenres: number; sameCity: boolean;
  hasMedia: boolean;
}

export const isEmerging = (c: Pick<Candidate, 'audience' | 'authorJoinedAt'>, t: number): boolean =>
  c.audience < FEED.emergingFollowers || t - c.authorJoinedAt < FEED.emergingDays * 86_400_000;

export interface Scored<T> { item: T; score: number; why: string; emerging: boolean }

/** Points for one post, and the one true reason it is shown. */
export function scorePost(c: Candidate, t: number): { score: number; why: string } {
  let score = 0, why = '', top = 0;
  const add = (points: number, reason: string) => { score += points; if (points > top) { top = points; why = reason; } };
  if (c.follows) add(6, 'You follow them');
  if (c.connected) add(5, 'Your connection');
  if (c.sameSpecialty) add(2, 'Same specialty');
  if (c.sharedGenres > 0) add(Math.min(3, c.sharedGenres), 'Shares your sound');
  if (c.sameCity) add(2, 'In your city');
  // How people answered, against the size of the author's audience: the same response means more from a small account.
  const answers = c.likes + 2 * c.comments + 2 * c.reposts;
  if (answers > 0) add(Math.min(6, (3 * Math.log2(1 + answers)) / Math.log2(4 + c.audience)), 'People are responding');
  if (c.hasMedia) score += 0.5;
  // Recency: full points for the first hours, half after a day, little after a week. Never zero, so a quiet feed still fills.
  const hours = Math.max(0, (t - c.at) / 3_600_000);
  score += 8 / (1 + hours / 24);
  if (isEmerging(c, t) && !c.mine) { score += 1.5; if (!why) why = 'New voice'; }
  return { score, why: c.mine ? '' : why || 'New on Opus' };
}

/**
 * One For You window in the order it is shown: best first, nobody more than `runMax` times in a row, and every
 * `emergingEvery`th place held for an emerging creative when one is waiting.
 */
export function rankFeed<T extends Candidate>(cands: T[], t: number): Scored<T>[] {
  const pool: Scored<T>[] = cands.map((item) => ({ item, ...scorePost(item, t), emerging: isEmerging(item, t) && !item.mine }))
    .sort((a, b) => b.score - a.score || b.item.at - a.item.at || (a.item.id < b.item.id ? -1 : 1));
  const out: Scored<T>[] = [];
  const runOf = (authorId: string) => { let n = 0; for (let i = out.length - 1; i >= 0 && out[i]!.item.authorId === authorId; i--) n++; return n; };
  while (pool.length) {
    const fits = (s: Scored<T>) => runOf(s.item.authorId) < FEED.runMax;
    const slot = out.length + 1;
    let pick = -1;
    if (slot % FEED.emergingEvery === 0 && !out.slice(-(FEED.emergingEvery - 1)).some((s) => s.emerging)) pick = pool.findIndex((s) => s.emerging && fits(s));
    if (pick < 0) pick = pool.findIndex(fits);
    if (pick < 0) pick = 0; // only one person left to show
    out.push(pool.splice(pick, 1)[0]!);
  }
  return out;
}

/** "3m", "5h", "2d", then a date. */
export function shortAgo(at: number, t: number): string {
  const m = Math.max(1, Math.round((t - at) / 60_000));
  if (m < 60) return m + 'm';
  if (m < 1440) return Math.round(m / 60) + 'h';
  if (m < 7 * 1440) return Math.round(m / 1440) + 'd';
  const d = new Date(at), now = new Date(t);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]!;
  return mon + ' ' + d.getUTCDate() + (d.getUTCFullYear() === now.getUTCFullYear() ? '' : ', ' + d.getUTCFullYear());
}

/** A count as it is shown: nothing at zero, "1.2K" past a thousand. */
export const countLabel = (n: number): string => (n <= 0 ? '' : n < 1000 ? String(n) : n < 10_000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : n < 1_000_000 ? Math.round(n / 1000) + 'K' : (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M');

/** A moment a comment points at, kept inside the sound (whole milliseconds); null when it points nowhere real. */
export function momentIn(v: unknown, soundMs: number): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= soundMs && soundMs > 0 ? Math.round(v) : null;
}

/** Comment text: plain, line breaks kept, control characters dropped. */
export const cleanText = (v: unknown, max: number): string =>
  (typeof v === 'string' ? v : '').slice(0, max * 2).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

/**
 * Comments that point into a sound, as places under its waveform. Two that would stand closer than `room` pixels on a
 * waveform `width` pixels wide are one place, at the earliest of them, so no picture ever covers another.
 */
export function groupMoments(said: { id: string; ms: number }[], length: number, width: number, room: number): { ms: number; ids: string[] }[] {
  const out: { ms: number; ids: string[] }[] = [], x = (ms: number) => (length > 0 ? (Math.min(ms, length) / length) * width : 0);
  for (const s of [...said].sort((a, b) => a.ms - b.ms)) {
    const last = out[out.length - 1];
    if (last && x(s.ms) - x(last.ms) < room) last.ids.push(s.id); else out.push({ ms: s.ms, ids: [s.id] });
  }
  return out;
}
