/**
 * Feed posts (Bogo 2026-11-29, "a Twitter for music"): words and pictures a member posts, on their own or from a
 * session. A session post lives in the session's folder, seen by the host and the people in it; its author can put
 * it on their feed. A repost puts someone else's post or song on your feed, once per thing. Songs themselves stay in
 * feedback_tracks (src/server/feedback.ts). Everything is a row: no counts are stored, nothing is ranked.
 * Pictures go to R2 under po/<post>/pic-…, shrunk in the browser first and stripped of metadata here.
 * Every reader checks `postsReady`, so the site is safe before migration 0020 reaches a database.
 */
import { imageSize } from '@/lib/image-size';
import { POSTS } from '@/lib/posts';
import { REF_KINDS } from '@/lib/activity';
import { FEED } from '@/lib/feed';
import { DEMO_AUDIO, parsePeaks, sniffAudio } from '@/lib/demos';
import { MEMBER_COLS, MEMBER_JOIN, NOT_BLOCKED, SHOWS_CITY, TRACK_SELECT, feedbackReady, listTracks, member, track, type FeedbackMember, type FeedbackTrack, type MemberRow, type TrackRow } from './feedback';
import { cleanUpload, mediaUrl } from './profiles';
import { limit } from './ratelimit';
import type { SessionUser } from './session';
import { notify } from './notify';
import { track as countEvent } from './track';
import { HttpError, now, randomId, readCapped, str } from './util';

/** Whether migration 0050 (audio, references, stored counts) has reached this database. */
let social: Promise<boolean> | null = null;
function hasSocial(db: D1Database): Promise<boolean> {
  social ??= db.prepare('PRAGMA table_info(posts)').all<{ name: string }>().then((r) => r.results.some((c) => c.name === 'repost_count')).catch(() => false);
  return social.then((ok) => { if (!ok) social = null; return ok; });
}

let ready: Promise<boolean> | null = null;
export function postsReady(db: D1Database): Promise<boolean> {
  ready ??= db.prepare('PRAGMA table_info(posts)').all<{ name: string }>().then((r) => r.results.length > 0).catch(() => false);
  return ready;
}

export interface FeedPost {
  id: string; body: string; at: number; by: FeedbackMember; pics: string[];
  session: { id: string; title: string } | null; onFeed: boolean; mine: boolean; reposts: number; reposted: boolean;
}
export type FeedItem =
  | { kind: 'post'; at: number; post: FeedPost; via: FeedbackMember | null; viaMine: boolean }
  | { kind: 'song'; at: number; track: FeedbackTrack; via: FeedbackMember | null; viaMine: boolean; reposted: boolean };

type PostRow = MemberRow & { id: string; user_id: string; body: string; session_id: string | null; session_title: string | null; on_feed: number; created_at: number; reposts: number; reposted: number };
const POST_SELECT = `SELECT o.id, o.user_id, o.body, o.session_id, o.on_feed, o.created_at, ${MEMBER_COLS},
    (SELECT s.title FROM open_sessions s WHERE s.id = o.session_id) AS session_title,
    (SELECT COUNT(*) FROM posts r WHERE r.repost_post = o.id AND r.status = 'visible') AS reposts,
    (SELECT COUNT(*) FROM posts r WHERE r.repost_post = o.id AND r.status = 'visible' AND r.user_id = ?1) AS reposted
  FROM posts o ${MEMBER_JOIN('o.user_id')}`;
const ORIGINAL = "o.status = 'visible' AND o.repost_post IS NULL AND o.repost_track IS NULL";
const IN_METRO = `AND ${SHOWS_CITY} AND EXISTS (SELECT 1 FROM places pl WHERE pl.id = p.place_id AND coalesce(pl.metro_id, pl.id) = ?2)`;
const marks = (n: number, from: number) => Array.from({ length: n }, (_, i) => `?${from + i}`).join(',');

async function withPics(db: D1Database, rows: PostRow[], viewer: string): Promise<FeedPost[]> {
  if (!rows.length) return [];
  const { results } = await db.prepare(`SELECT post_id, key FROM post_media WHERE post_id IN (${marks(rows.length, 1)}) ORDER BY position, created_at`).bind(...rows.map((r) => r.id)).all<{ post_id: string; key: string }>();
  const pics = new Map<string, string[]>();
  for (const m of results) { const u = mediaUrl(m.key); if (u) (pics.get(m.post_id) ?? pics.set(m.post_id, []).get(m.post_id)!).push(u); }
  return rows.map((r) => ({
    id: r.id, body: r.body, at: r.created_at, by: member(r), pics: pics.get(r.id) ?? [], onFeed: r.on_feed !== 0, mine: r.user_id === viewer,
    session: r.session_id && r.session_title ? { id: r.session_id, title: r.session_title } : null, reposts: r.reposts, reposted: r.reposted > 0,
  }));
}

type RepostRow = MemberRow & { user_id: string; repost_post: string | null; repost_track: string | null; created_at: number };
/** Reposts (newest first) turned into feed items: the original, with who put it on their feed. */
async function repostItems(db: D1Database, viewer: string, where: string, binds: unknown[], max: number): Promise<FeedItem[]> {
  const { results } = await db.prepare(`SELECT o.user_id, o.repost_post, o.repost_track, o.created_at, ${MEMBER_COLS} FROM posts o ${MEMBER_JOIN('o.user_id')}
      WHERE o.status = 'visible' AND (o.repost_post IS NOT NULL OR o.repost_track IS NOT NULL) AND ${NOT_BLOCKED('o.user_id')} ${where} ORDER BY o.created_at DESC LIMIT ${max}`)
    .bind(viewer, ...binds).all<RepostRow>();
  if (!results.length) return [];
  const postIds = [...new Set(results.map((r) => r.repost_post).filter((x): x is string => !!x))];
  const trackIds = [...new Set(results.map((r) => r.repost_track).filter((x): x is string => !!x))];
  const posts = postIds.length ? await withPics(db, (await db.prepare(`${POST_SELECT} WHERE ${ORIGINAL} AND o.on_feed = 1 AND ${NOT_BLOCKED('o.user_id')} AND o.id IN (${marks(postIds.length, 2)})`).bind(viewer, ...postIds).all<PostRow>()).results, viewer) : [];
  const tracks = trackIds.length && (await feedbackReady(db)) ? (await db.prepare(`${TRACK_SELECT} WHERE t.status = 'open' AND ${NOT_BLOCKED('t.user_id')} AND t.id IN (${marks(trackIds.length, 2)})`).bind(viewer, ...trackIds).all<TrackRow>()).results.map((r) => track(r, viewer)) : [];
  const out: FeedItem[] = [];
  for (const r of results) {
    const via = member(r), viaMine = r.user_id === viewer;
    const p = r.repost_post ? posts.find((x) => x.id === r.repost_post) : null;
    const t = r.repost_track ? tracks.find((x) => x.id === r.repost_track) : null;
    if (p) out.push({ kind: 'post', at: r.created_at, post: p, via, viaMine });
    else if (t) out.push({ kind: 'song', at: r.created_at, track: t, via, viaMine, reposted: false });
  }
  return out;
}

/** Marks which songs the viewer has reposted, and keeps one row per thing (its newest appearance). */
async function finish(db: D1Database, items: FeedItem[], viewer: string, max: number): Promise<FeedItem[]> {
  items.sort((a, b) => b.at - a.at);
  const seen = new Set<string>();
  const out = items.filter((i) => { const k = i.kind === 'post' ? 'p' + i.post.id : 's' + i.track.id; return !seen.has(k) && !!seen.add(k); }).slice(0, max);
  const songs = out.filter((i): i is Extract<FeedItem, { kind: 'song' }> => i.kind === 'song');
  if (viewer && songs.length && (await postsReady(db))) {
    const { results } = await db.prepare(`SELECT repost_track AS id FROM posts WHERE user_id = ?1 AND status = 'visible' AND repost_track IN (${marks(songs.length, 2)})`).bind(viewer, ...songs.map((s) => s.track.id)).all<{ id: string }>();
    const mine = new Set(results.map((r) => r.id));
    for (const s of songs) s.reposted = mine.has(s.track.id);
  }
  return out;
}

/** The feed, newest first: songs, posts and reposts in one stream. Global, or one city (members who show that city). */
export async function listFeed(db: D1Database, viewerId: string | null, metro: string | null = null, max = 60): Promise<FeedItem[]> {
  const viewer = viewerId ?? '';
  const songs: FeedItem[] = (await feedbackReady(db)) ? (await listTracks(db, viewerId, metro, max)).map((t) => ({ kind: 'song', at: t.at, track: t, via: null, viaMine: false, reposted: false })) : [];
  if (!(await postsReady(db))) return songs;
  const where = metro ? IN_METRO : '', binds = metro ? [metro] : [];
  const rows = (await db.prepare(`${POST_SELECT} WHERE ${ORIGINAL} AND o.on_feed = 1 AND ${NOT_BLOCKED('o.user_id')} ${where} ORDER BY o.created_at DESC LIMIT ${max}`).bind(viewer, ...binds).all<PostRow>()).results;
  const posts: FeedItem[] = (await withPics(db, rows, viewer)).map((p) => ({ kind: 'post', at: p.at, post: p, via: null, viaMine: false }));
  return finish(db, [...songs, ...posts, ...(await repostItems(db, viewer, where, binds, max))], viewer, max);
}

/** One member's posts and reposts, newest first, for their profile. Their songs are listed beside these (tracksBy). */
export async function postsBy(db: D1Database, ownerId: string, viewerId: string | null, max = 12): Promise<FeedItem[]> {
  if (!(await postsReady(db))) return [];
  const viewer = viewerId ?? '';
  const rows = (await db.prepare(`${POST_SELECT} WHERE ${ORIGINAL} AND o.on_feed = 1 AND o.user_id = ?2 ORDER BY o.created_at DESC LIMIT ${max}`).bind(viewer, ownerId).all<PostRow>()).results;
  const posts: FeedItem[] = (await withPics(db, rows, viewer)).map((p) => ({ kind: 'post', at: p.at, post: p, via: null, viaMine: false }));
  return finish(db, [...posts, ...(await repostItems(db, viewer, 'AND o.user_id = ?2', [ownerId], max))], viewer, max);
}

/** Whether this member is in the session: its host, or someone the host accepted. */
async function inSession(db: D1Database, sessionId: string, userId: string): Promise<boolean> {
  return !!(await db.prepare(`SELECT 1 FROM open_sessions s WHERE s.id = ?1 AND (s.host_user_id = ?2 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?2 AND j.status = 'accepted'))`).bind(sessionId, userId).first());
}

/** A session's folder: every post made in it. The host and the people in it see all of it; anyone else sees what its authors put on their feeds. */
export async function sessionPosts(db: D1Database, sessionId: string, viewerId: string | null, max = 60): Promise<{ posts: FeedPost[]; member: boolean }> {
  if (!(await postsReady(db))) return { posts: [], member: false };
  const viewer = viewerId ?? '';
  const isIn = !!viewerId && (await inSession(db, sessionId, viewerId));
  const rows = (await db.prepare(`${POST_SELECT} WHERE ${ORIGINAL} AND o.session_id = ?2 ${isIn ? '' : 'AND o.on_feed = 1'} AND ${NOT_BLOCKED('o.user_id')} ORDER BY o.created_at DESC LIMIT ${max}`).bind(viewer, sessionId).all<PostRow>()).results;
  return { posts: await withPics(db, rows, viewer), member: isIn };
}

export async function getPost(db: D1Database, id: string, viewerId: string | null): Promise<FeedPost | null> {
  if (!(await postsReady(db))) return null;
  const viewer = viewerId ?? '';
  const r = await db.prepare(`${POST_SELECT} WHERE ${ORIGINAL} AND o.id = ?2 AND ${NOT_BLOCKED('o.user_id')}`).bind(viewer, id).first<PostRow>();
  if (!r) return null;
  if (r.on_feed === 0 && !(viewerId && r.session_id && (await inSession(db, r.session_id, viewerId)))) return null;
  return (await withPics(db, [r], viewer))[0] ?? null;
}

async function poster(db: D1Database, user: SessionUser) {
  if (!(await postsReady(db))) throw new HttpError(503, 'Posts aren’t open here yet.');
  if (!user.emailVerified) throw new HttpError(403, 'Confirm your email first.');
  if (!(await db.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first())) throw new HttpError(403, 'Publish your profile first.');
}
const text = (v: unknown) => str(v, POSTS.bodyMax * 2).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, POSTS.bodyMax);

/**
 * POST { body, pics, audio?: { ms, peaks, title }, ref?: { kind, id } }: with pictures or audio to come the post waits
 * as a draft until they are in (`publishPost`). A shared sound or release is a reference, checked here.
 */
/** A post that was started and never finished (the tab closed mid-upload) is cleared the next time its author posts. */
async function sweepDrafts(env: Env, user: SessionUser) {
  const db = env.DB;
  const { results } = await db.prepare("SELECT id FROM posts WHERE user_id = ? AND status = 'draft' AND created_at < ? LIMIT 10").bind(user.id, now() - 86_400_000).all<{ id: string }>();
  for (const d of results) {
    const media = await db.prepare('SELECT key FROM post_media WHERE post_id = ?').bind(d.id).all<{ key: string }>();
    for (const m of media.results) await env.MEDIA.delete(m.key);
    if (await hasSocial(db)) { const au = await db.prepare('SELECT audio_key FROM posts WHERE id = ?').bind(d.id).first<{ audio_key: string | null }>(); if (au?.audio_key) await env.MEDIA.delete(au.audio_key); }
    await db.prepare("DELETE FROM posts WHERE id = ? AND status = 'draft'").bind(d.id).run();
  }
}

export async function createPost(env: Env, user: SessionUser, body: Record<string, unknown>) {
  const db = env.DB;
  await poster(db, user);
  await sweepDrafts(env, user).catch((e) => console.error('post drafts', e));
  const words = text(body.body);
  const pics = Math.max(0, Math.min(POSTS.picsMax, Number(body.pics) | 0));
  const sessionId = str(body.sessionId, 40) || null;
  // Sessions are rooms, not feeds (Bogo 2026-12-15): nothing new is posted into one. Posts made before stay in the table.
  if (sessionId) throw new HttpError(410, 'Sessions no longer take posts.');
  const rich = await hasSocial(db);
  // Audio: the browser measured its length and waveform; the bytes follow in their own request (`addAudio`).
  const a = rich && body.audio && typeof body.audio === 'object' ? (body.audio as { ms?: unknown; peaks?: unknown; title?: unknown }) : null;
  const audioMs = a ? Math.round(Number(a.ms)) : 0;
  if (a && (!Number.isFinite(audioMs) || audioMs <= 0)) throw new HttpError(400, 'That audio couldn’t be read. Try an MP3, M4A or WAV.', 'audio');
  if (a && audioMs > FEED.audioMaxMs) throw new HttpError(400, 'Audio on a post can be up to 5 minutes. Longer work belongs in Sounds.', 'audio');
  if (a && pics) throw new HttpError(400, 'A post carries pictures or audio, not both.', 'audio');
  const peaks = a && parsePeaks(a.peaks) ? String(a.peaks).slice(0, 2000) : null;
  const ref = rich ? await (await import('./feed')).checkRef(db, user, body.ref) : null;
  // Only kinds a member may attach by hand; the rest arrive through `postActivity`.
  if (ref && !REF_KINDS[ref.kind].attach) throw new HttpError(400, 'That can’t be shared in a post.', 'ref');
  if (ref && (a || pics)) throw new HttpError(400, 'Share a sound or a release on its own, with your words.', 'ref');
  if (!words && !pics && !a && !ref) throw new HttpError(400, 'Write something or add a picture.', 'body');
  await limit(db, `post:${user.id}`, 30, 86_400_000);
  await limit(db, `post:min:${user.id}`, 4, 60_000);
  const id = randomId();
  const draft = pics > 0 || !!a;
  if (rich) {
    await db.prepare('INSERT INTO posts (id, user_id, body, session_id, on_feed, status, created_at, audio_ms, audio_peaks, audio_title, ref_kind, ref_id) VALUES (?, ?, ?, NULL, 1, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, user.id, words, draft ? 'draft' : 'visible', now(), a ? audioMs : null, peaks, a ? str(a.title, FEED.audioTitleMax) : null, ref?.kind ?? null, ref?.id ?? null).run();
  } else {
    await db.prepare('INSERT INTO posts (id, user_id, body, session_id, on_feed, status, created_at) VALUES (?, ?, ?, NULL, 1, ?, ?)').bind(id, user.id, words, draft ? 'draft' : 'visible', now()).run();
  }
  // Words alone, or a shared thing, are up at once; a post waiting for a file is counted when it is published.
  if (!draft) await countEvent(env, user.id, 'post_published');
  return { id, draft };
}

async function mine(db: D1Database, user: SessionUser, id: string) {
  const p = await db.prepare("SELECT id, user_id, status, session_id, body FROM posts WHERE id = ? AND status != 'removed'").bind(id).first<{ id: string; user_id: string; status: string; session_id: string | null; body: string }>();
  if (!p || p.user_id !== user.id) throw new HttpError(404, 'That post isn’t available.');
  return p;
}

/** One picture for a draft post: the image bytes as the request body (JPEG or WebP). */
export async function addPicture(env: Env, user: SessionUser, id: string, request: Request) {
  const db = env.DB;
  const p = await mine(db, user, id);
  if (p.status !== 'draft') throw new HttpError(400, 'This post is already up.');
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM post_media WHERE post_id = ?').bind(id).first<{ n: number }>())?.n ?? 0;
  if (n >= POSTS.picsMax) throw new HttpError(400, `Up to ${POSTS.picsMax} pictures on a post.`);
  await limit(db, `postpic:${user.id}`, 80, 3_600_000);
  const { clean, ext, type } = await cleanUpload(request);
  // Its size goes in its name, so the feed keeps the right room for it before it loads (no column needed).
  const size = imageSize(clean);
  const key = `po/${id}/pic-${randomId(12)}${size ? `-${size.w}x${size.h}` : ''}.${ext}`;
  await env.MEDIA.put(key, clean, { httpMetadata: { contentType: type, cacheControl: 'private, max-age=300' } }).then(() => undefined);
  await db.prepare('INSERT INTO post_media (id, post_id, key, position, created_at) VALUES (?, ?, ?, ?, ?)').bind(randomId(), id, key, n, now()).run();
  return { ok: true };
}

/**
 * The audio for a draft post: the file's bytes as the request body. Audio only (type, size and the first bytes are
 * checked); stored privately and served only by `servePostAudio`. A failed upload leaves nothing behind.
 */
export async function addAudio(env: Env, user: SessionUser, id: string, request: Request) {
  const db = env.DB;
  if (!(await hasSocial(db))) throw new HttpError(503, 'Audio on posts isn’t available right now.');
  const p = await mine(db, user, id);
  if (p.status !== 'draft') throw new HttpError(400, 'This post is already up.');
  const row = await db.prepare('SELECT audio_ms, audio_key FROM posts WHERE id = ?').bind(id).first<{ audio_ms: number | null; audio_key: string | null }>();
  if (!row?.audio_ms || row.audio_key) throw new HttpError(400, 'This post isn’t waiting for audio.');
  const mime = (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  const ext = DEMO_AUDIO[mime];
  if (!ext) throw new HttpError(415, 'Audio only: MP3, M4A, WAV, FLAC, AIFF or OGG.');
  const tooBig = 'Audio on a post can be up to 10 MB. Longer work belongs in Sounds.';
  await limit(db, `postaudio:${user.id}`, 30, 86_400_000);
  // Read with a ceiling: a file over the limit is dropped whether or not it declared its length.
  const buf = await readCapped(request, FEED.audioMaxBytes, tooBig);
  if (!buf.byteLength) throw new HttpError(400, 'That file is empty.');
  // One allowance for all the audio a member keeps on posts, like the one for Sounds; counted from the real size.
  // A post a moderator hid keeps its file for the record and no longer counts.
  const held = (await db.prepare("SELECT COALESCE(SUM(audio_bytes), 0) AS n FROM posts WHERE user_id = ? AND audio_key IS NOT NULL AND status != 'removed'").bind(user.id).first<{ n: number }>())?.n ?? 0;
  if (held + buf.byteLength > FEED.audioAccountBytes) throw new HttpError(413, 'You’ve reached the audio allowance for posts. Delete an older audio post to add another.');
  if (!sniffAudio(buf.subarray(0, 64), ext)) throw new HttpError(415, 'That file isn’t audio we can play.');
  const key = `po/${id}/audio-${randomId(12)}.${ext}`;
  await env.MEDIA.put(key, buf, { httpMetadata: { contentType: mime, cacheControl: 'private, no-store' } });
  const done = await db.prepare("UPDATE posts SET audio_key = ?, audio_mime = ?, audio_bytes = ? WHERE id = ? AND status = 'draft' AND audio_key IS NULL").bind(key, mime, buf.byteLength, id).run();
  if (!done.meta.changes) { await env.MEDIA.delete(key); throw new HttpError(409, 'This post changed. Try again.'); }
  return { ok: true };
}

export async function publishPost(env: Env, user: SessionUser, id: string) {
  const db = env.DB;
  const p = await mine(db, user, id);
  if (p.status === 'draft') {
    const n = (await db.prepare('SELECT COUNT(*) AS n FROM post_media WHERE post_id = ?').bind(id).first<{ n: number }>())?.n ?? 0;
    const au = (await hasSocial(db)) ? await db.prepare('SELECT audio_ms, audio_key FROM posts WHERE id = ?').bind(id).first<{ audio_ms: number | null; audio_key: string | null }>() : null;
    if (au?.audio_ms && !au.audio_key) { await removePost(env, user, id); throw new HttpError(400, 'The audio didn’t upload. Try again.'); }
    if (!n && !p.body && !au?.audio_key) { await removePost(env, user, id); throw new HttpError(400, 'The picture didn’t upload. Try again.'); }
    await db.prepare("UPDATE posts SET status = 'visible', created_at = ? WHERE id = ?").bind(now(), id).run();
    // Only what goes to the feed is counted: a note kept inside a Session is not participation in the feed.
    if (!p.session_id) await countEvent(env, user.id, 'post_published');
  }
  return { ok: true, id, fresh: p.status === 'draft' && !p.session_id };
}

/** The author puts a session post on their feed, or takes it back into the folder only. */
export async function setOnFeed(db: D1Database, user: SessionUser, id: string, on: unknown) {
  const p = await mine(db, user, id);
  if (!p.session_id) throw new HttpError(400, 'This post is already on your feed.');
  await db.prepare('UPDATE posts SET on_feed = ? WHERE id = ?').bind(on ? 1 : 0, id).run();
  return { ok: true, onFeed: !!on };
}

/** Repost a post or a song: a second call takes it back. Never your own, and only what is on a feed. */
const REPOSTS = (db: D1Database, postId: string) => db.prepare("UPDATE posts SET repost_count = (SELECT COUNT(*) FROM posts r WHERE r.repost_post = ?1 AND r.status = 'visible') WHERE id = ?1").bind(postId);

/** `on` says which way (true repost, false take it back), so the same request sent twice ends in the same place; without it, it toggles. */
export async function toggleRepost(env: Env, user: SessionUser, target: { post?: unknown; track?: unknown; on?: unknown }) {
  const db = env.DB;
  await poster(db, user);
  const rich = await hasSocial(db);
  const count = async (postId: string) => (rich ? Math.max(0, (await db.prepare('SELECT repost_count AS n FROM posts WHERE id = ?').bind(postId).first<{ n: number }>())?.n ?? 0) : undefined);
  const postId = str(target.post, 40), trackId = str(target.track, 40);
  const col = postId ? 'repost_post' : 'repost_track', id = postId || trackId;
  if (!id) throw new HttpError(400, 'Nothing to repost.');
  const had = await db.prepare(`SELECT id FROM posts WHERE user_id = ? AND ${col} = ?`).bind(user.id, id).first<{ id: string }>();
  const want = typeof target.on === 'boolean' ? target.on : !had;
  if (!want) {
    // The row and the stored count change together; the count is counted, never stepped.
    const off = db.prepare(`DELETE FROM posts WHERE user_id = ? AND ${col} = ?`).bind(user.id, id);
    if (rich && postId) await db.batch([off, REPOSTS(db, postId)]); else await off.run();
    return { reposted: false, reposts: postId ? await count(postId) : undefined };
  }
  if (had) return { reposted: true, reposts: postId ? await count(postId) : undefined };
  // With the feed on, a post can be reposted only by someone who may see it: the same rule as every other action
  // (visible, its author published and not revoked, nobody blocked either way).
  const owner = postId
    ? (await (await import('./feed')).socialReady(db)) ? await (await import('./feed')).reachable(env, user, id)
      : await db.prepare(`SELECT o.user_id FROM posts o WHERE o.id = ? AND ${ORIGINAL} AND o.on_feed = 1`).bind(id).first<{ user_id: string }>()
    : (await feedbackReady(db)) ? await db.prepare("SELECT user_id FROM feedback_tracks WHERE id = ? AND status = 'open'").bind(id).first<{ user_id: string }>() : null;
  if (!owner) throw new HttpError(404, 'That isn’t available.');
  if (owner.user_id === user.id) throw new HttpError(400, 'It’s already on your feed.');
  if (await db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ?1 AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = ?1)').bind(user.id, owner.user_id).first()) throw new HttpError(404, 'That isn’t available.');
  await limit(db, `repost:${user.id}`, 60, 86_400_000);
  const ins = db.prepare(`INSERT OR IGNORE INTO posts (id, user_id, ${col}, status, created_at) VALUES (?, ?, ?, 'visible', ?)`).bind(randomId(), user.id, id, now());
  if (rich && postId) {
    const [made] = await db.batch([ins, REPOSTS(db, postId)]);
    if (made?.meta.changes) { await notify(env, owner.user_id, 'post_repost', user.id, postId, { href: '/p/' + postId }, { once: true }); await countEvent(env, user.id, 'post_reposted'); }
  } else await ins.run();
  return { reposted: true, reposts: postId ? await count(postId) : undefined };
}

/** The author takes a post down: its pictures leave storage, and reposts of it go with it. */
export async function removePost(env: Env, user: SessionUser, id: string) {
  const db = env.DB;
  await mine(db, user, id);
  // A repost is only a pointer: it is deleted outright (never left behind as a removed row), and the original's
  // count goes down once, only if the row was there.
  const rp = await db.prepare('SELECT repost_post, repost_track FROM posts WHERE id = ?').bind(id).first<{ repost_post: string | null; repost_track: string | null }>();
  if (rp?.repost_post || rp?.repost_track) {
    const gone = db.prepare('DELETE FROM posts WHERE id = ? AND user_id = ?').bind(id, user.id);
    if (rp.repost_post && (await hasSocial(db))) await db.batch([gone, REPOSTS(db, rp.repost_post)]); else await gone.run();
    return { ok: true };
  }
  const { results } = await db.prepare('SELECT key FROM post_media WHERE post_id = ?').bind(id).all<{ key: string }>();
  for (const m of results) await env.MEDIA.delete(m.key);
  if (await hasSocial(db)) {
    const au = await db.prepare('SELECT audio_key FROM posts WHERE id = ?').bind(id).first<{ audio_key: string | null }>();
    if (au?.audio_key) { await env.MEDIA.delete(au.audio_key); await db.prepare('UPDATE posts SET audio_key = NULL, audio_bytes = NULL WHERE id = ?').bind(id).run(); }
    // What people left on it goes with it: nothing of a deleted post is kept, their words included.
    await db.prepare("DELETE FROM notifications WHERE kind = 'conn_post' AND ref_id = ?").bind(id).run().catch(() => undefined);
    await db.batch([db.prepare('DELETE FROM post_likes WHERE post_id = ?').bind(id), db.prepare('DELETE FROM post_saves WHERE post_id = ?').bind(id), db.prepare('DELETE FROM post_comments WHERE post_id = ?').bind(id),
      db.prepare('UPDATE posts SET like_count = 0, comment_count = 0, repost_count = 0 WHERE id = ?').bind(id)]);
  }
  await db.batch([db.prepare('DELETE FROM post_media WHERE post_id = ?').bind(id), db.prepare('DELETE FROM posts WHERE repost_post = ?').bind(id), db.prepare("UPDATE posts SET status = 'removed', body = '' WHERE id = ?").bind(id)]);
  return { ok: true };
}
