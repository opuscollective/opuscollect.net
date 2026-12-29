/**
 * The Opus feed (Bogo 2026-12-21: "Make Home the primary social feed"). Reading, following and answering posts.
 * Writing a post (words, pictures, audio, a repost) stays in src/server/posts.ts; the rules are in src/lib/feed.ts.
 *
 * - Following is strictly newest first; For You orders one window of recent posts with `rankFeed`. Both page by a
 *   cursor (time, id), never an offset, and never count rows: likes, comments and reposts are stored on the post.
 * - Follow is one-way and needs no answer. It is independent of connections and grants nothing: not messaging, not
 *   access to anything private.
 * - Members only, published authors only. Blocked either way and members whose access ended are left out everywhere:
 *   posts, comments, counts of the viewer's own state, notifications.
 * - A shared Sound or release is a reference. The Sound comes back only through the public rule in demos.ts, so a
 *   Sound that goes private disappears from the post by itself.
 * - Nothing is stored about what a member looks at.
 * Safe before migration 0050 reaches a database (`socialReady`).
 */
import { FEED, cleanText, decodeCursor, encodeCursor, rankFeed, type Candidate, type Cursor, type FeedTab } from '@/lib/feed';
import { FEED_ENABLED } from '@/lib/features';
import { DEMO_AUDIO, parsePeaks } from '@/lib/demos';
import { isLiveActivity, activityLine, ACTIVITIES, type ActivityKey } from '@/lib/activity';
import { SPECIALTIES } from '@/data/specialties';

const labelOf = (k: string): string => (SPECIALTIES as Record<string, { label: string } | undefined>)[k]?.label ?? '';
import { MEMBER_COLS, MEMBER_JOIN, NOT_BLOCKED, member, type FeedbackMember, type MemberRow } from './feedback';
import { postsReady } from './posts';
import { attachablesOf, checkRef, resolveRefs, type Attachable, type FeedRef } from './feed-refs';
export { checkRef, type Attachable, type FeedRef };
import { revokedOwners } from './directory';
import { narrowed } from './identity';
import { maySee } from '@/lib/profile-identity';
import { mediaUrl } from './profiles';
import { notify } from './notify';
import { track } from './track';
import { limit } from './ratelimit';
import type { SessionUser } from './session';
import { HttpError, audit, now, randomId, str } from './util';

const DAY = 86_400_000;

let ready: Promise<boolean> | null = null;
/** Whether migration 0050 has reached this database and the feed is switched on. */
export function socialReady(db: D1Database): Promise<boolean> {
  if (!FEED_ENABLED) return Promise.resolve(false);
  ready ??= (async () => (await postsReady(db)) && !!(await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'post_comments'").first()) && !!(await db.prepare("SELECT 1 FROM pragma_table_info('posts') WHERE name = 'activity'").first()))().catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}

export interface FeedAuthor extends FeedbackMember { userId: string; pid: string; specialty: string }
export interface FeedAudio { src: string; ms: number; peaks: number[] | null; title: string }
export interface FeedPostView {
  id: string; href: string; body: string; at: number; by: FeedAuthor; pics: string[];
  audio: FeedAudio | null; ref: FeedRef | null;
  /** The quiet line over a post the product made for the member ("New release"); empty for their own posts. */
  activity: string;
  likes: number; comments: number; reposts: number;
  liked: boolean; saved: boolean; reposted: boolean; mine: boolean;
  /** Whether the viewer follows the author (never true for their own posts). */
  following: boolean;
}
export interface FeedEntry {
  /** Unique in a page: the post, or this person's repost of it. */
  key: string; post: FeedPostView;
  /** Who put it on their feed, when it is a repost. */
  via: FeedbackMember | null; viaMine: boolean;
  /** For You only: the one true reason it is shown. */
  why: string;
}
export interface FeedPage { items: FeedEntry[]; next: string | null }

export const postHref = (id: string) => '/p/' + id;
const marks = (n: number, from: number) => Array.from({ length: n }, (_, i) => `?${from + i}`).join(',');

type PostRow = MemberRow & {
  id: string; user_id: string; body: string; created_at: number; pid: string | null; primary_specialty: string | null;
  audio_key: string | null; audio_ms: number | null; audio_peaks: string | null; audio_title: string | null;
  ref_kind: string | null; ref_id: string | null; activity: string | null; like_count: number; comment_count: number; repost_count: number;
  liked: number; saved: number; reposted: number; following: number;
};
// ?1 is always the viewer.
const POST_SELECT = `SELECT o.id, o.user_id, o.body, o.created_at, o.audio_key, o.audio_ms, o.audio_peaks, o.audio_title, o.ref_kind, o.ref_id, o.activity,
    o.like_count, o.comment_count, o.repost_count, ${MEMBER_COLS}, p.id AS pid, p.primary_specialty,
    EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = o.id AND l.user_id = ?1) AS liked,
    EXISTS (SELECT 1 FROM post_saves s WHERE s.post_id = o.id AND s.user_id = ?1) AS saved,
    EXISTS (SELECT 1 FROM posts r WHERE r.repost_post = o.id AND r.user_id = ?1 AND r.status = 'visible') AS reposted,
    EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ?1 AND f.followee_id = o.user_id) AS following
  FROM posts o ${MEMBER_JOIN('o.user_id')}`;
/** A post anyone may be shown: up, on a feed, written by a member with a published profile, nobody blocked. */
const SHOWN = `o.status = 'visible' AND o.on_feed = 1 AND o.repost_post IS NULL AND o.repost_track IS NULL AND p.id IS NOT NULL AND ${NOT_BLOCKED('o.user_id')}`;
const BEFORE = (a: string, b: string) => `(o.created_at < ${a} OR (o.created_at = ${a} AND o.id < ${b}))`;
const AFTER = (a: string, b: string) => `(o.created_at > ${a} OR (o.created_at = ${a} AND o.id > ${b}))`;
const START: Cursor = { at: Number.MAX_SAFE_INTEGER, id: '\uffff' };

const author = (r: MemberRow & { user_id: string; pid: string | null; primary_specialty: string | null }): FeedAuthor =>
  ({ ...member(r), userId: r.user_id, pid: r.pid ?? '', specialty: r.primary_specialty ? labelOf(r.primary_specialty) : '' });
const audioOf = (r: Pick<PostRow, 'id' | 'audio_key' | 'audio_ms' | 'audio_peaks' | 'audio_title'>): FeedAudio | null =>
  r.audio_key ? { src: `/api/posts/${r.id}/audio`, ms: r.audio_ms ?? 0, peaks: parsePeaks(r.audio_peaks), title: r.audio_title ?? '' } : null;

/** Rows to what a page draws: pictures and shared things are read once for the whole page. */
async function hydrate(env: Env, viewer: SessionUser, rows: PostRow[]): Promise<FeedPostView[]> {
  if (!rows.length) return [];
  const db = env.DB;
  const [media, refOf] = await Promise.all([
    db.prepare(`SELECT post_id, key FROM post_media WHERE post_id IN (${marks(rows.length, 1)}) ORDER BY position, created_at`).bind(...rows.map((r) => r.id)).all<{ post_id: string; key: string }>().then((r) => r.results),
    resolveRefs(env, viewer, rows),
  ]);
  const pics = new Map<string, string[]>();
  for (const m of media) { const u = mediaUrl(m.key); if (u) (pics.get(m.post_id) ?? pics.set(m.post_id, []).get(m.post_id)!).push(u); }
  // An activity post is its pointer: when the thing it announced is no longer public to this viewer, the post is not shown.
  const kept = rows.filter((r) => !r.activity || (isLiveActivity(r.activity) && !!refOf(r.ref_kind, r.ref_id)));
  // A post whose only content was a pointer that no longer resolves (a Sound made private) has nothing to show.
  const some = (r: PostRow) => !!r.body || !!r.audio_key || (pics.get(r.id)?.length ?? 0) > 0 || !!refOf(r.ref_kind, r.ref_id);
  return kept.filter(some).map((r) => ({
    id: r.id, href: postHref(r.id), body: r.body, at: r.created_at, by: author(r), pics: pics.get(r.id) ?? [], audio: audioOf(r), ref: refOf(r.ref_kind, r.ref_id), activity: activityLine(r.activity),
    likes: Math.max(0, r.like_count), comments: Math.max(0, r.comment_count), reposts: Math.max(0, r.repost_count),
    liked: !!r.liked, saved: !!r.saved, reposted: !!r.reposted, mine: r.user_id === viewer.id, following: !!r.following && r.user_id !== viewer.id,
  }));
}

const entry = (post: FeedPostView, why = ''): FeedEntry => ({ key: post.id, post, via: null, viaMine: false, why });

/** Posts and reposts from a set of people, newest first: Following, and one member's profile. */
async function timeline(env: Env, viewer: SessionUser, who: string, binds: unknown[], cur: Cursor, size: number, /** The ones after the cursor instead: still drawn newest first, and `next` then leads further up. */ newer = false): Promise<FeedPage> {
  const db = env.DB;
  const n = binds.length;
  type Row = MemberRow & { id: string; user_id: string; created_at: number; repost_post: string | null };
  const [{ results }, gone] = await Promise.all([
    db.prepare(`SELECT o.id, o.user_id, o.created_at, o.repost_post, ${MEMBER_COLS} FROM posts o ${MEMBER_JOIN('o.user_id')}
      WHERE o.status = 'visible' AND o.on_feed = 1 AND o.repost_track IS NULL AND p.id IS NOT NULL AND ${NOT_BLOCKED('o.user_id')} AND ${who}
        AND ${(newer ? AFTER : BEFORE)('?' + (n + 2), '?' + (n + 3))}
      ORDER BY o.created_at ${newer ? 'ASC' : 'DESC'}, o.id ${newer ? 'ASC' : 'DESC'} LIMIT ${size + 1}`).bind(viewer.id, ...binds, cur.at, cur.id).all<Row>(),
    revokedOwners(env),
  ]);
  const page = results.slice(0, size);
  const last = page[page.length - 1];
  const next = results.length > size && last ? encodeCursor({ at: last.created_at, id: last.id }) : null;
  if (newer) page.reverse();
  const ids = [...new Set(page.map((r) => r.repost_post ?? r.id))];
  if (!ids.length) return { items: [], next };
  const rows = (await db.prepare(`${POST_SELECT} WHERE ${SHOWN} AND o.id IN (${marks(ids.length, 2)})`).bind(viewer.id, ...ids).all<PostRow>()).results.filter((r) => !gone.has(r.user_id));
  const posts = new Map((await hydrate(env, viewer, rows)).map((p) => [p.id, p]));
  const seen = new Set<string>(), items: FeedEntry[] = [];
  for (const r of page) {
    if (gone.has(r.user_id)) continue;
    const post = posts.get(r.repost_post ?? r.id);
    if (!post || seen.has(post.id)) continue; // the same post twice on one page is shown once, at its newest appearance
    seen.add(post.id);
    items.push(r.repost_post ? { key: r.id, post, via: member(r), viaMine: r.user_id === viewer.id, why: '' } : entry(post));
  }
  return { items, next };
}

/** One window of recent posts, ordered by the plain points in src/lib/feed.ts. */
async function forYou(env: Env, viewer: SessionUser, cur: Cursor, t: number): Promise<FeedPage> {
  const db = env.DB;
  type Row = PostRow & { audience: number; joined: number | null; connected: number; place_id: string | null; genres: string | null; pics: number };
  const [{ results }, me, gone] = await Promise.all([
    db.prepare(`${POST_SELECT.replace(' FROM posts o', `,
        (SELECT COUNT(*) FROM follows f WHERE f.followee_id = o.user_id) AS audience,
        (SELECT u.created_at FROM users u WHERE u.id = o.user_id) AS joined,
        EXISTS (SELECT 1 FROM connections c WHERE c.status = 'accepted' AND ((c.requester_id = ?1 AND c.addressee_id = o.user_id) OR (c.requester_id = o.user_id AND c.addressee_id = ?1))) AS connected,
        (SELECT group_concat(g.genre, '|') FROM profile_genres g WHERE g.profile_id = p.id) AS genres,
        (SELECT COUNT(*) FROM post_media m WHERE m.post_id = o.id) AS pics
      FROM posts o`)} WHERE ${SHOWN} AND ${BEFORE('?2', '?3')} ORDER BY o.created_at DESC, o.id DESC LIMIT ${FEED.window + 1}`).bind(viewer.id, cur.at, cur.id).all<Row>(),
    db.prepare(`SELECT p.primary_specialty, (SELECT coalesce(pl.metro_id, pl.id) FROM places pl WHERE pl.id = p.place_id) AS metro,
        (SELECT group_concat(g.genre, '|') FROM profile_genres g WHERE g.profile_id = p.id) AS genres
      FROM profiles p WHERE p.owner_user_id = ? AND p.kind = 'musician'`).bind(viewer.id).first<{ primary_specialty: string | null; metro: string | null; genres: string | null }>(),
    revokedOwners(env),
  ]);
  const windowRows = results.slice(0, FEED.window);
  const last = windowRows[windowRows.length - 1];
  const next = results.length > FEED.window && last ? encodeCursor({ at: last.created_at, id: last.id }) : null;
  const rows = windowRows.filter((r) => !gone.has(r.user_id));
  if (!rows.length) return { items: [], next };
  const myGenres = new Set((me?.genres ?? '').split('|').filter(Boolean));
  // The author's metro, read once for the page.
  const placeIds = [...new Set(rows.map((r) => r.place_id).filter((x): x is string => !!x))];
  const metros = new Map<string, string>();
  if (me?.metro && placeIds.length) {
    const { results: pl } = await db.prepare(`SELECT id, coalesce(metro_id, id) AS metro FROM places WHERE id IN (${marks(placeIds.length, 1)})`).bind(...placeIds).all<{ id: string; metro: string }>();
    for (const x of pl) metros.set(x.id, x.metro);
  }
  const showsCity = (r: Row) => ['city', 'metro'].includes(r.location_visibility ?? 'city');
  const cands: (Candidate & { row: Row })[] = rows.map((r) => ({
    row: r, id: r.id, authorId: r.user_id, at: r.created_at, likes: r.like_count, comments: r.comment_count, reposts: r.repost_count,
    audience: r.audience, authorJoinedAt: r.joined ?? 0, mine: r.user_id === viewer.id, follows: !!r.following, connected: !!r.connected,
    sameSpecialty: !!me?.primary_specialty && r.primary_specialty === me.primary_specialty,
    sharedGenres: (r.genres ?? '').split('|').filter((g) => myGenres.has(g)).length,
    sameCity: !!me?.metro && !!r.place_id && showsCity(r) && metros.get(r.place_id) === me.metro,
    hasMedia: r.pics > 0 || !!r.audio_key || !!r.ref_kind,
  }));
  const ranked = rankFeed(cands, t);
  const posts = new Map((await hydrate(env, viewer, ranked.map((s) => s.item.row))).map((p) => [p.id, p]));
  return { items: ranked.flatMap((s) => { const p = posts.get(s.item.id); return p ? [entry(p, s.why)] : []; }), next };
}

/** One page of Home's feed. */
export async function feedPage(env: Env, viewer: SessionUser, tab: FeedTab, cursor?: unknown, t = now()): Promise<FeedPage> {
  if (!viewer.emailVerified || !(await socialReady(env.DB))) return { items: [], next: null };
  const cur = decodeCursor(cursor) ?? START;
  if (tab === 'following') return timeline(env, viewer, '(o.user_id = ?1 OR o.user_id IN (SELECT f.followee_id FROM follows f WHERE f.follower_id = ?1))', [], cur, FEED.page);
  return forYou(env, viewer, cur, t);
}

/** A grid shows more at once than a feed does. */
export const GRID_PAGE = 24, GRID_MAX = 30;
/** One member's posts and reposts, newest first: the profile's Posts tab. */
export async function postsOf(env: Env, viewer: SessionUser, ownerId: string, cursor?: unknown, size: number = FEED.page): Promise<FeedPage> {
  if (!viewer.emailVerified || !(await socialReady(env.DB))) return { items: [], next: null };
  return timeline(env, viewer, 'o.user_id = ?2', [ownerId], decodeCursor(cursor) ?? START, Math.min(GRID_MAX, Math.max(1, size)));
}

/** The posts after a place in someone's posts: what stands above a post that was opened from their grid. */
export async function newerPostsOf(env: Env, viewer: SessionUser, ownerId: string, cursor: unknown): Promise<FeedPage> {
  const cur = decodeCursor(cursor);
  if (!cur || !viewer.emailVerified || !(await socialReady(env.DB))) return { items: [], next: null };
  return timeline(env, viewer, 'o.user_id = ?2', [ownerId], cur, FEED.page, true);
}
/** Someone's posts from one of them on, that one first (as their own post, else as their repost). Null when it isn't among them. */
export async function postsFrom(env: Env, viewer: SessionUser, ownerId: string, id: string): Promise<(FeedPage & { newer: string }) | null> {
  const at = await env.DB.prepare("SELECT id, created_at FROM posts WHERE user_id = ?1 AND (id = ?2 OR repost_post = ?2) AND status = 'visible' AND on_feed = 1 ORDER BY id = ?2 DESC LIMIT 1").bind(ownerId, id).first<{ id: string; created_at: number }>();
  if (!at) return null;
  // '~' sorts after every character an id is made of, so the post itself is the first one before the cursor.
  const page = await timeline(env, viewer, 'o.user_id = ?2', [ownerId], { at: at.created_at, id: at.id + '~' }, FEED.page);
  return page.items[0]?.post.id === id ? { ...page, newer: encodeCursor({ at: at.created_at, id: at.id }) } : null;
}

/** What the member saved, most recently saved first. Private to them. */
export async function savedPosts(env: Env, viewer: SessionUser, cursor?: unknown): Promise<FeedPage> {
  const db = env.DB;
  if (!viewer.emailVerified || !(await socialReady(db))) return { items: [], next: null };
  const cur = decodeCursor(cursor) ?? START;
  const { results } = await db.prepare(`SELECT s.post_id AS id, s.created_at FROM post_saves s WHERE s.user_id = ?1 AND (s.created_at < ?2 OR (s.created_at = ?2 AND s.post_id < ?3))
    ORDER BY s.created_at DESC, s.post_id DESC LIMIT ${FEED.page + 1}`).bind(viewer.id, cur.at, cur.id).all<{ id: string; created_at: number }>();
  const page = results.slice(0, FEED.page), last = page[page.length - 1];
  const next = results.length > FEED.page && last ? encodeCursor({ at: last.created_at, id: last.id }) : null;
  if (!page.length) return { items: [], next };
  const [rows, gone] = await Promise.all([db.prepare(`${POST_SELECT} WHERE ${SHOWN} AND o.id IN (${marks(page.length, 2)})`).bind(viewer.id, ...page.map((r) => r.id)).all<PostRow>().then((r) => r.results), revokedOwners(env)]);
  const posts = new Map((await hydrate(env, viewer, rows.filter((r) => !gone.has(r.user_id)))).map((p) => [p.id, p]));
  return { items: page.flatMap((r) => { const p = posts.get(r.id); return p ? [entry(p)] : []; }), next };
}

/** One post, for its own page. Null when it is gone or the viewer may not see it (the page answers 404 either way). */
export async function getPostView(env: Env, viewer: SessionUser, id: string): Promise<FeedPostView | null> {
  if (!viewer.emailVerified || !(await socialReady(env.DB))) return null;
  const r = await env.DB.prepare(`${POST_SELECT} WHERE ${SHOWN} AND o.id = ?2`).bind(viewer.id, str(id, 60)).first<PostRow>();
  if (!r || (await revokedOwners(env)).has(r.user_id)) return null;
  return (await hydrate(env, viewer, [r]))[0] ?? null;
}

/** Several posts at once, each only if this viewer may read it (the same rule as one post). Used by Online's "Listening". */
export async function postViews(env: Env, viewer: SessionUser, ids: string[]): Promise<Map<string, FeedPostView>> {
  const want = [...new Set(ids.map((i) => str(i, 60)).filter(Boolean))].slice(0, 90); // one statement holds 100 values
  if (!want.length || !viewer.emailVerified || !(await socialReady(env.DB))) return new Map();
  const marks = want.map((_, i) => '?' + (i + 2)).join(',');
  const [{ results }, revoked] = await Promise.all([
    env.DB.prepare(`${POST_SELECT} WHERE ${SHOWN} AND o.id IN (${marks})`).bind(viewer.id, ...want).all<PostRow>(),
    revokedOwners(env),
  ]);
  const views = await hydrate(env, viewer, results.filter((r) => !revoked.has(r.user_id)));
  return new Map(views.map((v) => [v.id, v]));
}

/**
 * Posts holding every typed word (in the post or its author's name), newest first, through the same rule as every other
 * list (SHOWN). A member who keeps their Posts to fewer people is not found through them. The words are not stored.
 */
export async function searchPosts(env: Env, viewer: SessionUser, q: string, max = 12): Promise<FeedPostView[]> {
  const words = str(q, 120).toLowerCase().replace(/[%_\\]/g, ' ').split(/\s+/).filter((w) => w.length > 1).slice(0, 6).map((w) => w.slice(0, 15)); // D1 refuses a LIKE pattern over 50 bytes
  if (!words.length || !viewer.emailVerified || !(await socialReady(env.DB))) return [];
  const [{ results }, gone, vis] = await Promise.all([
    env.DB.prepare(`${POST_SELECT} WHERE ${SHOWN} ${words.map((_, i) => `AND (LOWER(o.body) LIKE '%' || ?${i + 2} || '%' OR LOWER(p.display_name) LIKE '%' || ?${i + 2} || '%')`).join(' ')} ORDER BY o.created_at DESC LIMIT ${max}`).bind(viewer.id, ...words).all<PostRow>(),
    revokedOwners(env), narrowed(env.DB),
  ]);
  return hydrate(env, viewer, results.filter((r) => !gone.has(r.user_id) && (r.user_id === viewer.id || !r.pid || maySee(vis.get(r.pid) ?? {}, 'posts', 'all'))));
}

/* ---------- answering a post ---------- */

/** The post, when this member may answer it: it is up, its author is published, and nobody is blocked. */
export async function reachable(env: Env, viewer: SessionUser, id: unknown): Promise<{ id: string; user_id: string }> {
  const db = env.DB;
  if (!(await socialReady(db))) throw new HttpError(503, 'The feed isn’t available right now.');
  // Reading the feed is for confirmed members, the same bar as the public Sounds list.
  if (!viewer.emailVerified) throw new HttpError(404, 'That post isn’t available.');
  const p = await db.prepare(`SELECT o.id, o.user_id FROM posts o ${MEMBER_JOIN('o.user_id')} WHERE ${SHOWN} AND o.id = ?2`).bind(viewer.id, str(id, 60)).first<{ id: string; user_id: string }>();
  if (!p || (await revokedOwners(env)).has(p.user_id)) throw new HttpError(404, 'That post isn’t available.');
  return p;
}
/** Liking, commenting, following: a confirmed member with a published profile, the same bar as posting. */
async function actor(db: D1Database, user: SessionUser) {
  if (!user.emailVerified) throw new HttpError(403, 'Confirm your email first.');
  if (!(await db.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first())) throw new HttpError(403, 'Publish your profile first.');
}

const LIKES = (db: D1Database, postId: string) => db.prepare('UPDATE posts SET like_count = (SELECT COUNT(*) FROM post_likes WHERE post_id = ?1) WHERE id = ?1').bind(postId);
export const COMMENTS = (db: D1Database, postId: string) => db.prepare("UPDATE posts SET comment_count = (SELECT COUNT(*) FROM post_comments WHERE post_id = ?1 AND status = 'visible') WHERE id = ?1").bind(postId);

export async function setLike(env: Env, user: SessionUser, id: unknown, on: unknown) {
  const db = env.DB;
  const p = await reachable(env, user, id);
  if (on) {
    await actor(db, user);
    await limit(db, `like:${user.id}`, 1000, DAY);
    // The row and the stored count change together, and the count is counted, never stepped: two taps at once, or a
    // request that fails half-way, cannot leave it wrong.
    const [made] = await db.batch([db.prepare('INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').bind(p.id, user.id, now()), LIKES(db, p.id)]);
    if (made?.meta.changes) { await notify(env, p.user_id, 'post_like', user.id, p.id, { href: postHref(p.id) }, { once: true }); await track(env, user.id, 'post_liked'); }
  } else {
    await db.batch([db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').bind(p.id, user.id), LIKES(db, p.id)]);
  }
  const n = await db.prepare('SELECT like_count AS n FROM posts WHERE id = ?').bind(p.id).first<{ n: number }>();
  return { liked: !!on, likes: Math.max(0, n?.n ?? 0) };
}

export async function setSave(env: Env, user: SessionUser, id: unknown, on: unknown) {
  const db = env.DB;
  if (on) {
    const p = await reachable(env, user, id);
    await limit(db, `save:${user.id}`, 500, DAY);
    const made = await db.prepare('INSERT OR IGNORE INTO post_saves (user_id, post_id, created_at) VALUES (?, ?, ?)').bind(user.id, p.id, now()).run();
    if (made.meta.changes) await track(env, user.id, 'post_saved');
  } else {
    if (!(await socialReady(db))) throw new HttpError(503, 'The feed isn’t available right now.');
    await db.prepare('DELETE FROM post_saves WHERE user_id = ? AND post_id = ?').bind(user.id, str(id, 60)).run();
  }
  return { saved: !!on };
}

export interface FeedComment { id: string; parent: string | null; body: string; at: number; by: FeedbackMember; mine: boolean; canRemove: boolean }
type CommentRow = MemberRow & { id: string; user_id: string; parent_id: string | null; body: string; created_at: number };

/** A post's comments, oldest first, replies in the same list under their parent's id. */
export async function listComments(env: Env, viewer: SessionUser, postId: unknown, cursor?: unknown): Promise<{ comments: FeedComment[]; next: string | null }> {
  const db = env.DB;
  const p = await reachable(env, viewer, postId);
  const cur = decodeCursor(cursor) ?? { at: 0, id: '' };
  const [{ results }, gone] = await Promise.all([
    db.prepare(`SELECT c.id, c.user_id, c.parent_id, c.body, c.created_at, ${MEMBER_COLS} FROM post_comments c ${MEMBER_JOIN('c.user_id')}
      WHERE c.post_id = ?2 AND c.status = 'visible' AND ${NOT_BLOCKED('c.user_id')} AND (c.created_at > ?3 OR (c.created_at = ?3 AND c.id > ?4))
      ORDER BY c.created_at, c.id LIMIT ${FEED.commentsPage + 1}`).bind(viewer.id, p.id, cur.at, cur.id).all<CommentRow>(),
    revokedOwners(env),
  ]);
  const page = results.slice(0, FEED.commentsPage), last = page[page.length - 1];
  return {
    comments: page.filter((r) => !gone.has(r.user_id)).map((r) => ({ id: r.id, parent: r.parent_id, body: r.body, at: r.created_at, by: member(r), mine: r.user_id === viewer.id, canRemove: r.user_id === viewer.id || p.user_id === viewer.id })),
    next: results.length > FEED.commentsPage && last ? encodeCursor({ at: last.created_at, id: last.id }) : null,
  };
}

export async function addComment(env: Env, user: SessionUser, postId: unknown, body: { body?: unknown; parent?: unknown }) {
  const db = env.DB;
  const p = await reachable(env, user, postId);
  await actor(db, user);
  const words = cleanText(body.body, FEED.commentMax);
  if (!words) throw new HttpError(400, 'Write something first.', 'body');
  let parent: { id: string; user_id: string } | null = null;
  const parentId = str(body.parent, 60);
  if (parentId) {
    // One level: a reply to a reply hangs under the same top-level comment.
    const c = await db.prepare("SELECT id, user_id, parent_id FROM post_comments WHERE id = ? AND post_id = ? AND status = 'visible'").bind(parentId, p.id).first<{ id: string; user_id: string; parent_id: string | null }>();
    if (!c || (c.user_id !== user.id && (await db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ?1 AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = ?1)').bind(user.id, c.user_id).first()))) throw new HttpError(404, 'That comment isn’t there any more.');
    parent = { id: c.parent_id ?? c.id, user_id: c.user_id };
  }
  await limit(db, `comment:${user.id}`, 200, DAY);
  await limit(db, `comment:min:${user.id}`, 8, 60_000);
  const id = randomId(), at = now();
  await db.batch([
    db.prepare('INSERT INTO post_comments (id, post_id, user_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, p.id, user.id, parent?.id ?? null, words, at),
    COMMENTS(db, p.id),
  ]);
  const href = postHref(p.id);
  await notify(env, p.user_id, 'post_comment', user.id, p.id, { href });
  await track(env, user.id, 'post_commented');
  if (parent && parent.user_id !== p.user_id) await notify(env, parent.user_id, 'post_reply', user.id, p.id, { href });
  const me = await db.prepare(`SELECT ${MEMBER_COLS} FROM profiles p WHERE p.owner_user_id = ? AND p.kind = 'musician' AND p.status = 'published'`).bind(user.id).first<MemberRow>();
  const n = await db.prepare('SELECT comment_count AS n FROM posts WHERE id = ?').bind(p.id).first<{ n: number }>();
  const comment: FeedComment = { id, parent: parent?.id ?? null, body: words, at, by: member(me ?? { handle: null, display_name: null, photo_key: null, verification: null, place_id: null, location_visibility: null }), mine: true, canRemove: true };
  return { comment, comments: Math.max(0, n?.n ?? 0) };
}

/** Its author takes a comment down, or the post's author does. Its replies go with it. */
export async function removeComment(env: Env, user: SessionUser, postId: unknown, commentId: unknown) {
  const db = env.DB;
  if (!(await socialReady(db))) throw new HttpError(503, 'The feed isn’t available right now.');
  const c = await db.prepare(`SELECT c.id, c.user_id, c.post_id, o.user_id AS post_owner FROM post_comments c JOIN posts o ON o.id = c.post_id WHERE c.id = ? AND c.post_id = ? AND c.status = 'visible'`)
    .bind(str(commentId, 60), str(postId, 60)).first<{ id: string; user_id: string; post_id: string; post_owner: string }>();
  if (!c || (c.user_id !== user.id && c.post_owner !== user.id)) throw new HttpError(404, 'That comment isn’t there any more.');
  await db.batch([db.prepare("UPDATE post_comments SET status = 'removed', body = '' WHERE post_id = ?2 AND status = 'visible' AND (id = ?1 OR parent_id = ?1)").bind(c.id, c.post_id), COMMENTS(db, c.post_id)]);
  const n = await db.prepare('SELECT comment_count AS n FROM posts WHERE id = ?').bind(c.post_id).first<{ n: number }>();
  return { ok: true, comments: Math.max(0, n?.n ?? 0) };
}

/* ---------- following ---------- */

/** Follow or unfollow a member by handle. One-way; nothing is asked of the other person. */
export async function setFollow(env: Env, user: SessionUser, handle: unknown, on: unknown) {
  const db = env.DB;
  if (!(await socialReady(db))) throw new HttpError(503, 'Following isn’t available right now.');
  const target = await db.prepare("SELECT owner_user_id, status FROM profiles WHERE handle = ? AND kind = 'musician'").bind(str(handle, 40).replace(/^@/, '')).first<{ owner_user_id: string; status: string }>();
  if (!target) throw new HttpError(404, 'That profile isn’t available.');
  if (target.owner_user_id === user.id) throw new HttpError(400, 'That’s your own profile.');
  if (on && target.status !== 'published') throw new HttpError(404, 'That profile isn’t available.');
  if (!on) {
    await db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').bind(user.id, target.owner_user_id).run();
    return { following: false };
  }
  await actor(db, user);
  if (await db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ?1 AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = ?1)').bind(user.id, target.owner_user_id).first()) throw new HttpError(403, 'You can’t follow this member.');
  await limit(db, `follow:${user.id}`, 200, DAY);
  const r = await db.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)').bind(user.id, target.owner_user_id, now()).run();
  if (r.meta.changes) {
    const me = await db.prepare("SELECT handle FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first<{ handle: string }>();
    await notify(env, target.owner_user_id, 'follow', user.id, user.id, { href: me ? '/' + me.handle : undefined }, { once: true });
    await audit(db, user.id, 'follow.add');
    await track(env, user.id, 'follow_added');
  }
  return { following: true };
}

/** Whether the viewer follows this member, and whether they follow the viewer back. */
export async function followState(db: D1Database, viewerId: string, otherId: string): Promise<{ following: boolean; followsYou: boolean }> {
  if (viewerId === otherId || !(await socialReady(db))) return { following: false, followsYou: false };
  const { results } = await db.prepare('SELECT follower_id FROM follows WHERE (follower_id = ?1 AND followee_id = ?2) OR (follower_id = ?2 AND followee_id = ?1)').bind(viewerId, otherId).all<{ follower_id: string }>();
  return { following: results.some((r) => r.follower_id === viewerId), followsYou: results.some((r) => r.follower_id === otherId) };
}

/** A member's own numbers. Shown to them only: profiles carry no follower counts. */
export async function followCounts(db: D1Database, userId: string): Promise<{ followers: number; following: number }> {
  if (!(await socialReady(db))) return { followers: 0, following: 0 };
  const r = await db.prepare('SELECT (SELECT COUNT(*) FROM follows WHERE followee_id = ?1) AS a, (SELECT COUNT(*) FROM follows WHERE follower_id = ?1) AS b').bind(userId).first<{ a: number; b: number }>();
  return { followers: r?.a ?? 0, following: r?.b ?? 0 };
}

export interface FollowPerson extends FeedbackMember { specialty: string; following: boolean; me: boolean }
/** The member's own lists: who follows them, and who they follow. Newest first. */
export async function listFollows(env: Env, viewer: SessionUser, which: 'followers' | 'following', cursor?: unknown): Promise<{ people: FollowPerson[]; next: string | null }> {
  const db = env.DB;
  if (!(await socialReady(db))) return { people: [], next: null };
  const cur = decodeCursor(cursor) ?? START;
  const [mine, theirs] = which === 'followers' ? ['followee_id', 'follower_id'] : ['follower_id', 'followee_id'];
  const size = 40;
  const [{ results }, gone] = await Promise.all([
    db.prepare(`SELECT f.${theirs} AS user_id, f.created_at, ${MEMBER_COLS}, p.primary_specialty,
        EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = ?1 AND x.followee_id = f.${theirs}) AS following
      FROM follows f JOIN profiles p ON p.owner_user_id = f.${theirs} AND p.kind = 'musician' AND p.status = 'published'
      WHERE f.${mine} = ?1 AND ${NOT_BLOCKED('f.' + theirs)} AND (f.created_at < ?2 OR (f.created_at = ?2 AND f.${theirs} < ?3))
      ORDER BY f.created_at DESC, f.${theirs} DESC LIMIT ${size + 1}`).bind(viewer.id, cur.at, cur.id).all<MemberRow & { user_id: string; created_at: number; primary_specialty: string | null; following: number }>(),
    revokedOwners(env),
  ]);
  const page = results.slice(0, size), last = page[page.length - 1];
  return {
    people: page.filter((r) => !gone.has(r.user_id)).map((r) => ({ ...member(r), specialty: r.primary_specialty ? labelOf(r.primary_specialty) : '', following: !!r.following, me: false })),
    next: results.length > size && last ? encodeCursor({ at: last.created_at, id: last.user_id }) : null,
  };
}

/* ---------- audio on a post ---------- */

/**
 * A post's audio, served only here: the permission is read on every request, so a removed post or a block takes
 * effect at once. Members only. Range requests, so it seeks and starts quickly.
 */
export async function servePostAudio(env: Env, user: SessionUser | null, id: string, request: Request): Promise<Response> {
  const deny = (status: number, msg: string) => new Response(msg, { status, headers: { 'cache-control': 'no-store' } });
  if (!user) return deny(401, 'Sign in to listen.');
  const db = env.DB;
  if (!user.emailVerified || !(await socialReady(db))) return deny(404, 'Not found');
  const f = await db.prepare(`SELECT o.user_id, o.audio_key, o.audio_mime, o.audio_bytes FROM posts o ${MEMBER_JOIN('o.user_id')} WHERE ${SHOWN} AND o.id = ?2 AND o.audio_key IS NOT NULL`)
    .bind(user.id, str(id, 60)).first<{ user_id: string; audio_key: string; audio_mime: string | null; audio_bytes: number | null }>();
  if (!f || !f.audio_bytes || (await revokedOwners(env)).has(f.user_id)) return deny(404, 'Not found');
  const size = f.audio_bytes;
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  let start = 0, end = size - 1, partial = false;
  if (m && (m[1] || m[2])) {
    partial = true;
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); }
    else start = Math.max(0, size - Number(m[2]));
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}`, 'cache-control': 'no-store' } });
  }
  const obj = await env.MEDIA.get(f.audio_key, partial ? { range: { offset: start, length: end - start + 1 } } : undefined);
  if (!obj) return deny(404, 'Not found');
  const mime = f.audio_mime && DEMO_AUDIO[f.audio_mime] ? f.audio_mime : 'application/octet-stream';
  const headers = new Headers({
    'content-type': mime, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex',
    'content-disposition': 'inline', 'content-length': String(partial ? end - start + 1 : size),
  });
  if (partial) headers.set('content-range', `bytes ${start}-${end}/${size}`);
  return new Response(obj.body as unknown as ReadableStream, { status: partial ? 206 : 200, headers });
}

/* ---------- what a member can attach ---------- */

/** The member's own public sounds and published releases, newest first: what the composer offers to share. */
export async function attachables(env: Env, user: SessionUser): Promise<Attachable[]> {
  return (await socialReady(env.DB)) ? attachablesOf(env, user) : [];
}

/* ---------- activity from the rest of Opus ---------- */

/**
 * The one door for a feature to put something that happened into the feed ("New release", "Opened a Session"): a post
 * made for the member that carries only the pointer. Said once per member and thing (a unique index refuses a second),
 * refused for anything the member could not attach themselves, and a no-op for an activity that is not switched on in
 * src/lib/activity.ts. It never throws into the feature that called it. Nothing calls it yet (Bogo 2026-12-22: "Do not
 * build all of these integrations immediately").
 */
export async function postActivity(env: Env, user: SessionUser, activity: ActivityKey, refId: string, at = now()): Promise<string | null> {
  try {
    const db = env.DB;
    if (!isLiveActivity(activity) || !(await socialReady(db))) return null;
    const ref = await checkRef(db, user, { kind: ACTIVITIES[activity].ref, id: refId });
    if (!ref) return null;
    const pub = await db.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first();
    if (!pub) return null;
    const id = randomId();
    const r = await db.prepare("INSERT OR IGNORE INTO posts (id, user_id, body, session_id, on_feed, status, created_at, ref_kind, ref_id, activity) VALUES (?, ?, '', NULL, 1, 'visible', ?, ?, ?, ?)")
      .bind(id, user.id, at, ref.kind, ref.id, activity).run();
    return r.meta.changes ? id : null;
  } catch (e) { console.error('feed activity', activity, e); return null; }
}
