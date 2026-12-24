/**
 * Online (Bogo 2026-12-23): the viewer's own connections who are on Opus right now, and what each has chosen to say.
 * Rules and words: src/lib/online.ts. This file only gathers facts that already exist and cuts them down for one viewer:
 *
 * - who is online and who is in a Session come from `liveStatus` (status.ts), already minus everyone who turned
 *   "Show when I'm online" off (invisible), then through `marksFor` (presence.ts: each member's own audience setting,
 *   private Sessions masked);
 * - the list is the viewer's ACCEPTED connections only (never followers, never people they merely follow), minus
 *   blocked and revoked members (`hiddenOwners`);
 * - a creative status is the member's own row in `member_presence` (migration 0051), ignored once it has ended and
 *   shown only while they are online;
 * - listening is opt-in (`share_listening`), kept as a pointer to a post and re-read for every viewer through the
 *   post's own visibility rule (`postViews`), so nobody is told the name of something they could not open.
 *
 * Nothing is inferred and nothing else is stored. Safe before 0051 reaches a database (`presenceReady`): Online and
 * Sessions still show, statuses are simply not offered.
 */
import { hiddenOwners } from './directory.ts';
import { marksFor } from './presence.ts';
import { invisibleUsers, liveStatus, myStatus } from './status.ts';
import { mediaUrl } from './profiles.ts';
import { postViews } from './feed.ts';
import type { SessionUser } from './session.ts';
import { HttpError, now, str } from './util.ts';
import type { SessionMark } from '../lib/session-room.ts';
import { myDiscord } from './discord-link.ts';
import { studioOf, studioOffered } from './studio.ts';
import type { StudioShare } from '../lib/studio.ts';
import { cleanStatus, compose, freshStatus, sortOnline, type Listening, type OnlinePerson, type OnlineSession, type StatusDoc } from '../lib/online.ts';

export const ONLINE_MAX = 60;
/** A listening pointer outlives its sound by a little, and never more than this. */
const LISTEN_MAX_MS = 12 * 60_000;

let ready: Promise<boolean> | null = null;
/** Whether migration 0051 has reached this database. */
export function presenceReady(db: D1Database): Promise<boolean> {
  ready ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'member_presence'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}

interface PresRow { kind: string | null; text: string; status_at: number | null; status_until: number | null; share_listening: number; listen_post: string | null; listen_until: number | null }
const statusOf = (r: PresRow | null | undefined, t: number): StatusDoc | null => (r ? freshStatus({ k: r.kind, t: r.text, at: r.status_at, until: r.status_until }, t) : null);
const sessionOf = (m: SessionMark | undefined): OnlineSession | null => (m ? { id: m.s, title: m.t, hosting: !!m.h, people: m.n, private: !!m.p, locked: !!m.k } : null);

export interface OnlineMe {
  pid: string | null; handle: string | null; name: string; photo: string | null;
  /** Their own status, if one is running. */
  status: StatusDoc | null;
  /** "Show when I'm online" is off: they are listed nowhere. */
  invisible: boolean;
  shareListening: boolean;
  /** The live Session they host, so they can invite someone into it. */
  hosting: string | null;
  /** Whether statuses can be set on this database. */
  canSet: boolean;
  /** Automatic status: null = not offered on this build; else their own choice. `discord` = their Discord is connected. */
  studio: StudioShare | null;
  discord: boolean;
}
export interface OnlineNow { me: OnlineMe; people: OnlinePerson[]; total: number }

/** Everything the Online row needs for one viewer. */
export async function onlineNow(env: Env, viewer: SessionUser, t = now()): Promise<OnlineNow> {
  const db = env.DB;
  const canSet = await presenceReady(db);
  const [all, mine, my, myPres, offered, dc, share] = await Promise.all([
    liveStatus(env, t),
    db.prepare("SELECT id, handle, display_name, photo_key, status FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(viewer.id).first<{ id: string; handle: string; display_name: string; photo_key: string | null; status: string }>().catch(() => null),
    myStatus(env, viewer.id, null, t),
    canSet ? db.prepare('SELECT kind, text, status_at, status_until, share_listening, listen_post, listen_until FROM member_presence WHERE user_id = ?').bind(viewer.id).first<PresRow>().catch(() => null) : null,
    studioOffered(env).catch(() => false),
    myDiscord(env, viewer.id).catch(() => null),
    studioOf(env, viewer.id),
  ]);
  const myMark = mine ? all.creating[mine.id] : undefined;
  const me: OnlineMe = {
    pid: mine?.status === 'published' ? mine.id : null, handle: mine?.status === 'published' ? mine.handle : null, name: mine?.display_name ?? '',
    photo: mine?.photo_key ? mediaUrl(mine.photo_key) : null, status: statusOf(myPres, t), invisible: !my.showOnline, shareListening: !!myPres?.share_listening,
    hosting: myMark && myMark.h && myMark.u === viewer.id ? myMark.s : null, canSet: canSet && mine?.status === 'published',
    studio: offered && mine?.status === 'published' ? (dc ? share : 'off') : null, discord: !!dc,
  };

  const online = new Set(all.online);
  if (!online.size && !Object.keys(all.creating).length) return { me, people: [], total: 0 };
  const [marks, hide, unseen, rows] = await Promise.all([
    marksFor(db, all.creating, viewer.id),
    hiddenOwners(env, viewer.id),
    invisibleUsers(env, t),
    db.prepare(`SELECT p.id, p.handle, p.display_name, p.photo_key, p.verification, p.owner_user_id AS u
          ${canSet ? ', m.kind, m.text, m.status_at, m.status_until, m.share_listening, m.listen_post, m.listen_until' : ''}
        FROM connections c
        JOIN profiles p ON p.owner_user_id = (CASE WHEN c.requester_id = ?1 THEN c.addressee_id ELSE c.requester_id END)
          AND p.kind = 'musician' AND p.status = 'published'
        ${canSet ? 'LEFT JOIN member_presence m ON m.user_id = p.owner_user_id' : ''}
        WHERE (c.requester_id = ?1 OR c.addressee_id = ?1) AND c.status = 'accepted' LIMIT 5000`)
      .bind(viewer.id).all<{ id: string; handle: string; display_name: string; photo_key: string | null; verification: string | null; u: string } & Partial<PresRow>>().then((r) => r.results),
  ]);
  // Invisible wins over everything: a member who turned Online off is not listed, even while in a public Session.
  const here = rows.filter((r) => r.u !== viewer.id && !hide.has(r.u) && !unseen.has(r.u) && (online.has(r.id) || !!marks[r.id]));
  const wantPosts = here.filter((r) => r.share_listening && r.listen_post && (r.listen_until ?? 0) > t).map((r) => r.listen_post!);
  const posts = wantPosts.length ? await postViews(env, viewer, wantPosts).catch(() => new Map()) : new Map();
  const people = here.map((r) => {
    let listening: Listening | null = null;
    if (r.share_listening && r.listen_post && (r.listen_until ?? 0) > t) {
      const v = posts.get(r.listen_post);
      // Only a sound: a post with audio of its own, or a shared sound that still resolves for this viewer.
      const title = v ? (v.audio?.title || v.ref?.title || '') : '';
      if (v && (v.audio || v.ref?.audio)) listening = { href: v.href, title: title || 'A sound by ' + v.by.name, by: v.by.name, cover: v.ref?.cover ?? null, src: (v.audio ?? v.ref!.audio)!.src, ms: (v.audio ?? v.ref!.audio)!.ms };
    }
    return compose(
      { pid: r.id, handle: r.handle, name: r.display_name, photo: r.photo_key ? mediaUrl(r.photo_key) : null, verified: r.verification === 'verified' },
      { session: sessionOf(marks[r.id]), status: statusOf(r as PresRow, t), listening },
    );
  });
  const sorted = sortOnline(people);
  return { me, people: sorted.slice(0, ONLINE_MAX), total: sorted.length };
}

const upsert = (db: D1Database, userId: string, cols: Record<string, string | number | null>, t: number) => {
  const names = Object.keys(cols);
  return db.prepare(`INSERT INTO member_presence (user_id, ${names.join(', ')}, updated_at) VALUES (?1, ${names.map((_, i) => '?' + (i + 2)).join(', ')}, ?${names.length + 2})
    ON CONFLICT (user_id) DO UPDATE SET ${names.map((n) => `${n} = excluded.${n}`).join(', ')}, updated_at = excluded.updated_at`).bind(userId, ...names.map((n) => cols[n]), t).run();
};

async function mayPublish(env: Env, user: SessionUser) {
  if (!(await presenceReady(env.DB))) throw new HttpError(503, 'Status isn’t available right now.');
  if (!user.emailVerified) throw new HttpError(403, 'Confirm your email first.');
  if (!(await env.DB.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first())) throw new HttpError(403, 'Publish your profile first.');
}

/** The member's own status: `{ kind, text?, mins? }` sets it, `{ kind: null }` clears it. Only they can write their row. */
export async function setStatus(env: Env, user: SessionUser, body: { kind?: unknown; text?: unknown; mins?: unknown }, t = now()): Promise<StatusDoc | null> {
  await mayPublish(env, user);
  const s = cleanStatus(body, t);
  if (!s && body.kind != null && body.kind !== '') throw new HttpError(400, body.kind === 'custom' ? 'Write a few words for your status.' : 'That status isn’t one Opus knows.');
  await upsert(env.DB, user.id, { kind: s?.k ?? null, text: s?.t ?? '', status_at: s?.at ?? null, status_until: s?.until ?? null }, t);
  return s;
}

/** When the member's own running status ends, or 0. */
export async function statusUntil(env: Env, userId: string, t = now()): Promise<number> {
  if (!(await presenceReady(env.DB))) return 0;
  // An automatic status is kept alive by its own check, not by this (it must not hold a page "here" by itself).
  const r = await env.DB.prepare("SELECT status_until AS u FROM member_presence WHERE user_id = ? AND kind IS NOT NULL AND kind <> 'studio'").bind(userId).first<{ u: number | null }>();
  return (r?.u ?? 0) > t ? r!.u! : 0;
}

/** Opt in to (or out of) sharing what they listen to. Turning it off forgets the current sound at once. */
export async function setShareListening(env: Env, user: SessionUser, on: boolean, t = now()) {
  await mayPublish(env, user);
  await upsert(env.DB, user.id, on ? { share_listening: 1 } : { share_listening: 0, listen_post: null, listen_until: null }, t);
}

/**
 * What the shell player is playing, told by the member's own browser: the address of a post (`/p/<id>`) or nothing.
 * Kept only when they opted in, only as a pointer, and only for a post they can read themselves. Returns whether it was kept.
 */
export async function setListening(env: Env, user: SessionUser, href: unknown, ms: unknown, t = now()): Promise<boolean> {
  if (!(await presenceReady(env.DB))) return false;
  const row = await env.DB.prepare('SELECT share_listening, listen_post FROM member_presence WHERE user_id = ?').bind(user.id).first<{ share_listening: number; listen_post: string | null }>();
  if (!row?.share_listening) return false;
  const id = /^\/p\/([A-Za-z0-9_-]{6,60})$/.exec(str(href, 80))?.[1] ?? null;
  if (!id) { if (row.listen_post) await upsert(env.DB, user.id, { listen_post: null, listen_until: null }, t); return false; }
  const v = (await postViews(env, user, [id])).get(id);
  if (!v || !(v.audio || v.ref?.audio)) return false;
  const len = typeof ms === 'number' && ms > 0 ? Math.min(ms + 30_000, LISTEN_MAX_MS) : LISTEN_MAX_MS;
  await upsert(env.DB, user.id, { listen_post: id, listen_until: t + len }, t);
  return true;
}

/** Account deletion: the member's row goes with them. */
export async function forgetPresence(db: D1Database, userId: string) {
  if (await presenceReady(db)) await db.prepare('DELETE FROM member_presence WHERE user_id = ?').bind(userId).run().catch(() => undefined);
}
