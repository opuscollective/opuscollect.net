/**
 * Demos (Bogo 2026-12-01): "Artists and other creatives post a demo/leftovers and others can comment on it and maybe
 * follow the demo til it's a finished product. Another man's trash is another's treasure." A demo is an audio file
 * (private in R2 under demo/, played only through the Worker, members only) or a link. Members comment and follow;
 * the owner moves it from Demo to In progress to Finished, and each move lands in the thread as an update.
 * Anyone who hears a vision in it can take it to the studio: that opens the existing Open a session checklist with
 * the demo attached (demo_sessions), not a second session system.
 * Every number is a count of rows. Everything checks `demosReady`, so it is safe before migration 0022 is applied.
 */
import { AUDIO_TYPES } from '@/lib/party';
import { DEMOS, DEMO_UPLOADS, STAGES, isStage, type DemoStage } from '@/lib/demos';
import { MEMBER_COLS, MEMBER_JOIN, NOT_BLOCKED, SHOWS_CITY, member, type FeedbackMember, type MemberRow } from './feedback';
import { limit } from './ratelimit';
import type { SessionUser } from './session';
import { HttpError, now, randomId, str } from './util';

let ready: Promise<boolean> | null = null;
/** Whether migration 0022 has reached this database. Previews and production get it only with Bogo's OK. */
export function demosReady(db: D1Database): Promise<boolean> {
  ready ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'demo_sessions'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}

export interface Demo {
  id: string; href: string; title: string; needs: string; url: string; host: string; hasAudio: boolean; durationMs: number;
  stage: DemoStage; finishedUrl: string; openToAll: boolean; at: number; updatedAt: number;
  by: FeedbackMember; mine: boolean; follows: number; following: boolean; notes: number; sessions: number;
}
export interface DemoNote { id: string; kind: 'comment' | 'update'; body: string; at: number; by: FeedbackMember; mine: boolean }

type Row = MemberRow & {
  id: string; user_id: string; title: string; needs: string; url: string; audio_key: string | null; duration_ms: number | null; stage: DemoStage; finished_url: string;
  open_to_all: number; created_at: number; updated_at: number; follows: number; following: number; notes: number; sessions: number;
};
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const httpsUrl = (v: unknown) => { try { const u = new URL(String(v).trim()); return u.protocol === 'https:' && u.hostname.includes('.') ? u.href.slice(0, 500) : ''; } catch { return ''; } };
const line = (v: unknown, n: number) => str(v, n * 2).replace(/\s+/g, ' ').trim().slice(0, n);
const view = (r: Row, viewer: string): Demo => ({
  id: r.id, href: '/demos/' + r.id, title: r.title, needs: r.needs, url: r.url, host: hostOf(r.url), hasAudio: !!r.audio_key, durationMs: r.duration_ms ?? 0,
  stage: r.stage, finishedUrl: r.finished_url, openToAll: !!r.open_to_all, at: r.created_at, updatedAt: r.updated_at,
  by: member(r), mine: r.user_id === viewer, follows: r.follows, following: !!r.following, notes: r.notes, sessions: r.sessions,
});
// ?1 is always the viewer ('' for a visitor).
const SELECT = `SELECT d.id, d.user_id, d.title, d.needs, d.url, d.audio_key, d.duration_ms, d.stage, d.finished_url, d.open_to_all, d.created_at, d.updated_at, ${MEMBER_COLS},
    (SELECT COUNT(*) FROM demo_follows f WHERE f.demo_id = d.id) AS follows,
    EXISTS (SELECT 1 FROM demo_follows f WHERE f.demo_id = d.id AND f.user_id = ?1) AS following,
    (SELECT COUNT(*) FROM demo_notes n WHERE n.demo_id = d.id AND n.status = 'visible' AND n.kind = 'comment') AS notes,
    (SELECT COUNT(*) FROM demo_sessions x JOIN open_sessions s ON s.id = x.session_id WHERE x.demo_id = d.id AND s.status = 'open') AS sessions
  FROM demos d ${MEMBER_JOIN('d.user_id')}`;

/** The Demos section, newest first. `metro` keeps one city; `following` keeps the viewer's follows, latest update first. */
export async function listDemos(db: D1Database, viewer: string | null, opts: { metro?: string | null; following?: boolean; max?: number } = {}): Promise<Demo[]> {
  const v = viewer ?? '';
  const max = Math.min(100, Math.max(1, (opts.max ?? 60) | 0));
  if (opts.following) {
    if (!v) return [];
    const { results } = await db.prepare(`${SELECT} WHERE d.status = 'open' AND ${NOT_BLOCKED('d.user_id')} AND EXISTS (SELECT 1 FROM demo_follows f WHERE f.demo_id = d.id AND f.user_id = ?1) ORDER BY d.updated_at DESC LIMIT ${max}`).bind(v).all<Row>();
    return results.map((r) => view(r, v));
  }
  const where = opts.metro ? `AND ${SHOWS_CITY} AND EXISTS (SELECT 1 FROM places pl WHERE pl.id = p.place_id AND coalesce(pl.metro_id, pl.id) = ?2)` : '';
  const { results } = await db.prepare(`${SELECT} WHERE d.status = 'open' AND ${NOT_BLOCKED('d.user_id')} ${where} ORDER BY d.created_at DESC LIMIT ${max}`)
    .bind(...(opts.metro ? [v, opts.metro] : [v])).all<Row>();
  return results.map((r) => view(r, v));
}

/** One member's demos, newest first, for their profile. Empty before the migration reaches the database. */
export async function demosBy(db: D1Database, ownerId: string, viewer: string | null, max = 8): Promise<Demo[]> {
  if (!(await demosReady(db))) return [];
  try {
    const { results } = await db.prepare(`${SELECT} WHERE d.user_id = ?2 AND d.status = 'open' ORDER BY d.created_at DESC LIMIT ${Math.min(20, Math.max(1, max | 0))}`).bind(viewer ?? '', ownerId).all<Row>();
    return results.map((r) => view(r, viewer ?? ''));
  } catch { return []; }
}

export interface DemoSession { id: string; href: string; title: string; startAt: number; timezone: string; host: string }
export async function getDemo(db: D1Database, id: string, viewerId: string | null): Promise<{ demo: Demo; notes: DemoNote[]; sessions: DemoSession[] } | null> {
  const v = viewerId ?? '';
  const r = await db.prepare(`${SELECT} WHERE d.id = ?2 AND d.status = 'open' AND ${NOT_BLOCKED('d.user_id')}`).bind(v, id).first<Row>();
  if (!r) return null;
  const { results } = await db.prepare(`SELECT n.id, n.user_id, n.kind, n.body, n.created_at, ${MEMBER_COLS} FROM demo_notes n ${MEMBER_JOIN('n.user_id')}
      WHERE n.demo_id = ?2 AND n.status = 'visible' AND ${NOT_BLOCKED('n.user_id')} ORDER BY n.created_at ASC LIMIT 200`)
    .bind(v, id).all<MemberRow & { id: string; user_id: string; kind: 'comment' | 'update'; body: string; created_at: number }>();
  // Sessions opened on this demo that are still ahead. Invite-only ones show only to their host and the demo's owner.
  const ses = await db.prepare(`SELECT s.id, s.title, s.start_at, s.timezone, hp.display_name AS host FROM demo_sessions x JOIN open_sessions s ON s.id = x.session_id
      JOIN profiles hp ON hp.owner_user_id = s.host_user_id AND hp.kind = 'musician' AND hp.status = 'published'
      WHERE x.demo_id = ?1 AND s.status = 'open' AND coalesce(s.end_at, s.start_at + 14400000) > ?2 AND (s.visibility = 'public' OR s.host_user_id = ?3 OR ?3 = ?4) ORDER BY s.start_at ASC LIMIT 10`)
    .bind(id, now(), v, r.user_id).all<{ id: string; title: string; start_at: number; timezone: string; host: string }>().catch(() => ({ results: [] as { id: string; title: string; start_at: number; timezone: string; host: string }[] }));
  return {
    demo: view(r, v),
    notes: results.map((n) => ({ id: n.id, kind: n.kind, body: n.body, at: n.created_at, by: member(n), mine: n.user_id === v })),
    sessions: ses.results.map((s) => ({ id: s.id, href: '/sessions/' + s.id, title: s.title, startAt: s.start_at, timezone: s.timezone, host: s.host })),
  };
}

/** Opus is real people: posting, following and commenting need a confirmed email and a live profile, like connecting. */
async function gate(db: D1Database, user: SessionUser, doing: string) {
  if (!(await demosReady(db))) throw new HttpError(503, 'Demos open here soon.');
  if (!user.emailVerified) throw new HttpError(403, `Confirm your email before ${doing}.`);
  const mine = await db.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first();
  if (!mine) throw new HttpError(403, `Publish your profile before ${doing}, so people can see who you are.`);
}

/** Posts a demo. With a link it is up at once; without one it waits (pending) for its file, sent next to /api/demos/:id/audio. */
export async function postDemo(db: D1Database, user: SessionUser, body: Record<string, unknown>) {
  await gate(db, user, 'posting a demo');
  const title = line(body.title, DEMOS.titleMax);
  if (!title) throw new HttpError(400, 'Name the demo.', 'title');
  const url = body.url ? httpsUrl(body.url) : '';
  if (body.url && !url) throw new HttpError(400, 'That doesn’t look like a link (it should start with https://).', 'url');
  if (!url && !DEMO_UPLOADS) throw new HttpError(400, 'Paste a link to the demo.', 'url');
  await limit(db, `demo-post:${user.id}`, DEMOS.perWeek, 7 * 86_400_000).catch(() => { throw new HttpError(429, `You can post ${DEMOS.perWeek} demos a week.`); });
  const id = randomId(9), t = now();
  await db.prepare('INSERT INTO demos (id, user_id, title, needs, url, open_to_all, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, title, line(body.needs, DEMOS.needsMax), url, body.openToAll === false ? 0 : 1, url ? 'open' : 'pending', t, t).run();
  return { id, href: '/demos/' + id, upload: !url };
}

/** Stores a demo's audio privately. The body is the file itself; the member says it is theirs to share with x-opus-rights: 1. */
export async function uploadDemoAudio(env: Env, user: SessionUser, id: string, request: Request) {
  const db = env.DB;
  await gate(db, user, 'posting a demo');
  if (!DEMO_UPLOADS) throw new HttpError(400, 'Demos are links for now.');
  const d = await db.prepare("SELECT id, audio_key FROM demos WHERE id = ? AND user_id = ? AND status = 'pending'").bind(id, user.id).first<{ id: string; audio_key: string | null }>();
  if (!d) throw new HttpError(404, 'Demo not found.');
  if (request.headers.get('x-opus-rights') !== '1') throw new HttpError(400, 'Confirm that this is yours to share.');
  const type = (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  const ext = AUDIO_TYPES[type];
  if (!ext) throw new HttpError(415, 'Upload an MP3, M4A, WAV, FLAC or OGG file.');
  const bytes = Number(request.headers.get('content-length') || 0);
  if (!bytes || !request.body) throw new HttpError(411, 'That file looks empty.');
  if (bytes > DEMOS.maxBytes) throw new HttpError(413, `That file is too large. Keep it under ${Math.floor(DEMOS.maxBytes / 1048576)} MB.`);
  const ms = Number(request.headers.get('x-opus-duration-ms'));
  const duration = Number.isFinite(ms) && ms >= 1000 ? Math.round(ms) : null;
  if (!duration) throw new HttpError(400, 'We couldn’t read that file’s length. Try an MP3 or M4A.');
  if (duration > DEMOS.maxMinutes * 60_000) throw new HttpError(400, `Keep a demo under ${DEMOS.maxMinutes} minutes.`);
  const key = `demo/${d.id}/${randomId(12)}.${ext}`;
  await env.MEDIA.put(key, request.body as never, { httpMetadata: { contentType: type } }).then(() => undefined);
  await db.prepare("UPDATE demos SET audio_key = ?, audio_type = ?, audio_bytes = ?, duration_ms = ?, status = 'open', updated_at = ? WHERE id = ?").bind(key, type, bytes, duration, now(), d.id).run();
  return { ok: true, href: '/demos/' + d.id };
}

/** Plays an uploaded demo, with byte ranges so a phone can seek. Members only, never cached, never offered as a download. */
export async function serveDemoAudio(env: Env, user: SessionUser | null, id: string, request: Request): Promise<Response> {
  const deny = (status: number, msg: string) => new Response(msg, { status, headers: { 'cache-control': 'no-store' } });
  if (!user) return deny(401, 'Sign in to listen.');
  if (!(await demosReady(env.DB))) return deny(404, 'Not found');
  const d = await env.DB.prepare(`SELECT d.audio_key, d.audio_type, d.audio_bytes FROM demos d WHERE d.id = ?2 AND d.status = 'open' AND ${NOT_BLOCKED('d.user_id')}`)
    .bind(user.id, id).first<{ audio_key: string | null; audio_type: string | null; audio_bytes: number | null }>();
  if (!d?.audio_key) return deny(404, 'Not found');
  const size = d.audio_bytes ?? (await env.MEDIA.head(d.audio_key))?.size ?? 0;
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  let start = 0, end = size - 1, partial = false;
  if (m && size && (m[1] || m[2])) {
    partial = true;
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); }
    else start = Math.max(0, size - Number(m[2]));
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}`, 'cache-control': 'no-store' } });
  }
  const obj = await env.MEDIA.get(d.audio_key, partial ? { range: { offset: start, length: end - start + 1 } } : undefined);
  if (!obj) return deny(404, 'Not found');
  const headers = new Headers({
    'content-type': d.audio_type ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'private, no-store', 'content-disposition': 'inline',
    'x-content-type-options': 'nosniff', 'content-length': String(partial ? end - start + 1 : size || obj.size),
  });
  if (partial) headers.set('content-range', `bytes ${start}-${end}/${size}`);
  return new Response(obj.body as unknown as ReadableStream, { status: partial ? 206 : 200, headers });
}

const openDemo = async (db: D1Database, user: SessionUser, id: string) => {
  const d = await db.prepare("SELECT user_id, stage, open_to_all, title FROM demos WHERE id = ? AND status = 'open'").bind(id).first<{ user_id: string; stage: DemoStage; open_to_all: number; title: string }>();
  if (!d) throw new HttpError(404, 'That demo is no longer up.');
  if (d.user_id !== user.id && await db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ?1 AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = ?1)').bind(user.id, d.user_id).first()) throw new HttpError(403, 'You can’t do that here.');
  return d;
};

/** Follow or unfollow, one tap. Returns the demo's real follower count. */
export async function setFollow(db: D1Database, user: SessionUser, id: string, on: unknown) {
  await gate(db, user, 'following a demo');
  const d = await openDemo(db, user, id);
  if (d.user_id === user.id) throw new HttpError(400, 'That’s your own demo.');
  await limit(db, `demo-follow:${user.id}`, 300, 3_600_000);
  if (on) await db.prepare('INSERT OR IGNORE INTO demo_follows (demo_id, user_id, created_at) VALUES (?, ?, ?)').bind(id, user.id, now()).run();
  else await db.prepare('DELETE FROM demo_follows WHERE demo_id = ? AND user_id = ?').bind(id, user.id).run();
  const c = await db.prepare('SELECT COUNT(*) AS n FROM demo_follows WHERE demo_id = ?').bind(id).first<{ n: number }>();
  return { following: !!on, follows: c?.n ?? 0 };
}

export async function postNote(db: D1Database, user: SessionUser, id: string, body: Record<string, unknown>) {
  await gate(db, user, 'commenting');
  await openDemo(db, user, id);
  const text = str(body.body, DEMOS.noteMax + 1).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n');
  if (text.length > DEMOS.noteMax) throw new HttpError(400, `Keep it to ${DEMOS.noteMax} characters.`, 'body');
  if (!text) throw new HttpError(400, 'Write something first.', 'body');
  await limit(db, `demo-note:${user.id}`, 30, 3_600_000);
  const nid = randomId(9);
  await db.prepare("INSERT INTO demo_notes (id, demo_id, user_id, kind, body, created_at) VALUES (?, ?, ?, 'comment', ?, ?)").bind(nid, id, user.id, text, now()).run();
  return { id: nid };
}

/** The owner moves the demo along (Demo, In progress, Finished) or changes what it needs. A new stage is an update in the thread, which is what followers come back for. */
export async function updateDemo(db: D1Database, user: SessionUser, id: string, body: Record<string, unknown>) {
  await gate(db, user, 'updating a demo');
  const d = await openDemo(db, user, id);
  if (d.user_id !== user.id) throw new HttpError(403, 'Only the member who posted it can update it.');
  const stage = isStage(body.stage) ? body.stage : d.stage;
  const finished = stage === 'finished' && body.finishedUrl ? httpsUrl(body.finishedUrl) : '';
  if (stage === 'finished' && body.finishedUrl && !finished) throw new HttpError(400, 'That doesn’t look like a link.', 'finishedUrl');
  const t = now();
  await db.prepare(`UPDATE demos SET stage = ?1, finished_url = CASE WHEN ?1 = 'finished' THEN ?2 ELSE '' END, needs = coalesce(?3, needs), open_to_all = coalesce(?4, open_to_all), updated_at = ?5 WHERE id = ?6`)
    .bind(stage, finished, typeof body.needs === 'string' ? line(body.needs, DEMOS.needsMax) : null, typeof body.openToAll === 'boolean' ? (body.openToAll ? 1 : 0) : null, t, id).run();
  const said = str(body.note, 300).replace(/\s+/g, ' ');
  if (stage !== d.stage || said) {
    await limit(db, `demo-update:${user.id}`, 40, 86_400_000);
    await db.prepare("INSERT INTO demo_notes (id, demo_id, user_id, kind, body, created_at) VALUES (?, ?, ?, 'update', ?, ?)")
      .bind(randomId(9), id, user.id, [stage !== d.stage ? STAGES[stage] : '', said].filter(Boolean).join(' · '), t).run();
  }
  return { ok: true, stage };
}

/** The member who posted a demo takes it down. Its file is deleted; its follows and comments go with it. */
export async function removeDemo(env: Env, user: SessionUser, id: string) {
  const d = await env.DB.prepare("SELECT audio_key FROM demos WHERE id = ? AND status IN ('open', 'pending') AND (user_id = ? OR ? = 'admin')").bind(id, user.id, user.role).first<{ audio_key: string | null }>();
  if (!d) throw new HttpError(404, 'Demo not found.');
  if (d.audio_key) await env.MEDIA.delete(d.audio_key).catch(() => undefined);
  await env.DB.prepare("UPDATE demos SET status = 'removed', audio_key = NULL WHERE id = ?").bind(id).run();
  return { ok: true };
}

/** A comment can be removed by whoever wrote it, or by the member whose demo it is on. */
export async function removeNote(db: D1Database, user: SessionUser, id: string, noteId: string) {
  const r = await db.prepare(`UPDATE demo_notes SET status = 'removed' WHERE id = ?1 AND demo_id = ?2 AND status = 'visible'
    AND (user_id = ?3 OR ?4 = 'admin' OR EXISTS (SELECT 1 FROM demos d WHERE d.id = ?2 AND d.user_id = ?3))`).bind(noteId, id, user.id, user.role).run();
  if (!r.meta.changes) throw new HttpError(404, 'Comment not found.');
  return { ok: true };
}

// ---------- Take it to the studio ----------

export interface DemoBrief { id: string; href: string; title: string; needs: string; ownerId: string; ownerHandle: string; ownerName: string; mine: boolean }
/** What Open a session needs to know about a demo, or null when this member can't take it to a session. */
export async function demoBrief(db: D1Database, id: string, viewerId: string): Promise<DemoBrief | null> {
  if (!id || !(await demosReady(db))) return null;
  const r = await db.prepare(`SELECT d.id, d.title, d.needs, d.user_id, d.open_to_all, p.handle, p.display_name FROM demos d ${MEMBER_JOIN('d.user_id')}
      WHERE d.id = ?2 AND d.status = 'open' AND ${NOT_BLOCKED('d.user_id')}`).bind(viewerId, id)
    .first<{ id: string; title: string; needs: string; user_id: string; open_to_all: number; handle: string | null; display_name: string | null }>().catch(() => null);
  if (!r || (r.user_id !== viewerId && !r.open_to_all)) return null;
  return { id: r.id, href: '/demos/' + r.id, title: r.title, needs: r.needs, ownerId: r.user_id, ownerHandle: r.handle ?? '', ownerName: r.display_name ?? 'Opus member', mine: r.user_id === viewerId };
}

/** Ties a new session to its demo. */
export async function attachSession(db: D1Database, brief: DemoBrief, sessionId: string, t = now()) {
  await db.prepare('INSERT OR IGNORE INTO demo_sessions (session_id, demo_id, created_at) VALUES (?, ?, ?)').bind(sessionId, brief.id, t).run();
}

/** The demo a session is working on, for the session's page. */
export async function demoOfSession(db: D1Database, sessionId: string, viewerId: string | null): Promise<Demo | null> {
  if (!(await demosReady(db))) return null;
  try {
    const r = await db.prepare(`${SELECT} JOIN demo_sessions x ON x.demo_id = d.id WHERE x.session_id = ?2 AND d.status = 'open'`).bind(viewerId ?? '', sessionId).first<Row>();
    return r ? view(r, viewerId ?? '') : null;
  } catch { return null; }
}
