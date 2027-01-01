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
 * - connections who are not here are listed too (Bogo 2026-12-31), with a coarse "3h ago" for a week. The time is
 *   never read for someone who is invisible or who turned "Show when I was last active" off (`hide_seen`, 0057), and
 *   for nobody at all until that column is on the database.
 *
 * Nothing is inferred and nothing else is stored. Safe before 0051 reaches a database (`presenceReady`): Online and
 * Sessions still show, statuses are simply not offered.
 */
import { hiddenOwners } from './directory.ts';
import { marksFor } from './presence.ts';
import { invisibleUnsure, invisibleUsers, liveStatus, myStatus, type LiveStatus } from './status.ts';
import { mediaUrl } from './profiles.ts';
import { postViews } from './feed.ts';
import type { SessionUser } from './session.ts';
import { HttpError, now, str } from './util.ts';
import { alertsReady, announce, forgetAlerts } from './alerts.ts';
import { AWAY_AFTER_MS } from '../lib/alerts.ts';
import type { SessionMark } from '../lib/session-room.ts';
import { myDiscord } from './discord-link.ts';
import { studioOf, studioOffered } from './studio.ts';
import type { StudioShare } from '../lib/studio.ts';
import { SPECIALTIES } from '../data/specialties.ts';
import { AWAY_MAX, type Mode, UNKNOWN_LINE, cleanStatus, compose, composeAway, freshStatus, sortAway, sortOnline, type Listening, type OnlinePerson, type OnlineSession, type StatusDoc } from '../lib/online.ts';

export const ONLINE_MAX = 60;
/** A listening pointer outlives its sound by a little, and never more than this. */
const LISTEN_MAX_MS = 12 * 60_000;

let ready: Promise<boolean> | null = null;
/** Whether migration 0051 has reached this database. */
export function presenceReady(db: D1Database): Promise<boolean> {
  ready ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'member_presence'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}

let seenOk: Promise<boolean> | null = null;
/** Whether migration 0057 (the member's own choice about "last active") has reached this database. */
export function seenReady(db: D1Database): Promise<boolean> {
  seenOk ??= db.prepare('SELECT hide_seen FROM member_presence LIMIT 1').all().then(() => true).catch(() => false);
  return seenOk.then((ok) => { if (!ok) seenOk = null; return ok; });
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
  /** Do Not Disturb. Null = not on this database, so it isn't offered. */
  dnd: boolean | null;
  shareListening: boolean;
  /** "Show when I was last active". Null = not on this database, so nobody's time is shown. */
  showSeen: boolean | null;
  /** The live Session they host, so they can invite someone into it. */
  hosting: string | null;
  /** Whether statuses can be set on this database. */
  canSet: boolean;
  /** Automatic status: null = not offered on this build; else their own choice. `discord` = their Discord is connected. */
  studio: StudioShare | null;
  discord: boolean;
}
export interface OnlineNow {
  me: OnlineMe;
  /** Connections who are here, and how many. */
  people: OnlinePerson[]; total: number;
  /** Connections who are not. */
  away: OnlinePerson[];
  /** Presence could not be read: connections are listed with nothing said about any of them. */
  unknown: boolean;
}

/** Do Not Disturb, and Away: still beating, with Opus untouched for a while. No beat = nothing is claimed. */
const modeOf = (r: { dnd_until?: number | null; here_at?: number | null; used_at?: number | null }, t: number) =>
  ({ dnd: (r.dnd_until ?? 0) > t, idle: !!r.here_at && !!r.used_at && t - r.here_at < 6 * 60_000 && t - r.used_at > AWAY_AFTER_MS });
/** The same two facts for dots elsewhere (profiles, Messages, World): the viewer's accepted connections only. `here` = who may be shown online. */
export async function modesFor(env: Env, viewerId: string, here: string[], t = now()): Promise<Record<string, Mode>> {
  const db = env.DB;
  if (!here.length || !(await alertsReady(db))) return {};
  const { results } = await db.prepare(`SELECT p.id, m.dnd_until, h.here_at, h.used_at FROM connections c
      JOIN profiles p ON p.owner_user_id = (CASE WHEN c.requester_id = ?1 THEN c.addressee_id ELSE c.requester_id END) AND p.kind = 'musician' AND p.status = 'published'
      LEFT JOIN member_presence m ON m.user_id = p.owner_user_id LEFT JOIN presence_here h ON h.user_id = p.owner_user_id
      WHERE (c.requester_id = ?1 OR c.addressee_id = ?1) AND c.status = 'accepted' AND (m.dnd_until > ?2 OR h.used_at < ?3) LIMIT 5000`).bind(viewerId, t, t - AWAY_AFTER_MS)
    .all<{ id: string; dnd_until: number | null; here_at: number | null; used_at: number | null }>().catch(() => ({ results: [] }));
  const on = new Set(here), out: Record<string, Mode> = {};
  for (const r of results) { const m = modeOf(r, t); if (on.has(r.id) && (m.dnd || m.idle)) out[r.id] = m.dnd ? 'dnd' : 'idle'; }
  return out;
}

type MeFacts = { me: OnlineMe; status: LiveStatus | null; canSet: boolean; canSeen: boolean; canDnd: boolean };
/** The member's own presence, as only they see it. */
export async function myPresence(env: Env, viewer: SessionUser, t = now()): Promise<MeFacts> {
  const db = env.DB;
  const canSet = await presenceReady(db), canSeen = canSet && (await seenReady(db)), canDnd = canSet && (await alertsReady(db));
  const [status, mine, my, myPres, offered, dc, share] = await Promise.all([
    liveStatus(env, t).catch((e) => { console.error('presence', e); return null; }),
    db.prepare("SELECT id, handle, display_name, photo_key, status FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(viewer.id).first<{ id: string; handle: string; display_name: string; photo_key: string | null; status: string }>().catch(() => null),
    myStatus(env, viewer.id, null, t),
    canSet ? db.prepare(`SELECT kind, text, status_at, status_until, share_listening, listen_post, listen_until${canSeen ? ', hide_seen' : ''}${canDnd ? ', dnd_until' : ''} FROM member_presence WHERE user_id = ?`).bind(viewer.id).first<PresRow & { hide_seen?: number; dnd_until?: number | null }>().catch(() => undefined) : null,
    studioOffered(env).catch(() => false),
    myDiscord(env, viewer.id).catch(() => null),
    studioOf(env, viewer.id),
  ]);
  const all: Pick<LiveStatus, 'creating'> = status && !invisibleUnsure() ? status : { creating: {} };
  const myMark = mine ? all.creating[mine.id] : undefined;
  const me: OnlineMe = {
    pid: mine?.status === 'published' ? mine.id : null, handle: mine?.status === 'published' ? mine.handle : null, name: mine?.display_name ?? '',
    photo: mine?.photo_key ? mediaUrl(mine.photo_key) : null, status: statusOf(myPres, t), invisible: !my.showOnline, showSeen: canSeen && myPres !== undefined ? !myPres?.hide_seen : null, dnd: canDnd ? (myPres?.dnd_until ?? 0) > t : null, shareListening: !!myPres?.share_listening,
    hosting: myMark && myMark.h && myMark.u === viewer.id ? myMark.s : null, canSet: canSet && mine?.status === 'published',
    studio: offered && mine?.status === 'published' ? (dc ? share : 'off') : null, discord: !!dc,
  };
  return { me, status, canSet, canSeen, canDnd };
}

/** Everything the Online row needs for one viewer. */
export async function onlineNow(env: Env, viewer: SessionUser, t = now()): Promise<OnlineNow> {
  const db = env.DB;
  const { me, status, canSet, canSeen, canDnd } = await myPresence(env, viewer, t);
  const unknown = !status || invisibleUnsure(), all: Pick<LiveStatus, 'online' | 'creating'> = (unknown ? null : status) ?? { online: [], creating: {} };

  const online = new Set(all.online);
  const [marks, hide, unseen, rows] = await Promise.all([
    marksFor(db, all.creating, viewer.id),
    hiddenOwners(env, viewer.id),
    unknown ? new Set<string>() : invisibleUsers(env, t),
    db.prepare(`SELECT p.id, p.handle, p.display_name, p.photo_key, p.verification, p.primary_specialty AS spec, p.owner_user_id AS u
          ${canSet ? ', m.kind, m.text, m.status_at, m.status_until, m.share_listening, m.listen_post, m.listen_until, m.invisible' : ''}
          ${canDnd ? ', m.dnd_until, h.here_at, h.used_at' : ''}
          ${canSeen && !unknown ? ', CASE WHEN COALESCE(m.hide_seen, 0) = 0 AND COALESCE(m.invisible, 0) = 0 THEN (SELECT MAX(s.last_seen_at) FROM sessions s WHERE s.user_id = p.owner_user_id) END AS seen' : ''}
        FROM connections c
        JOIN profiles p ON p.owner_user_id = (CASE WHEN c.requester_id = ?1 THEN c.addressee_id ELSE c.requester_id END)
          AND p.kind = 'musician' AND p.status = 'published'
        ${canSet ? 'LEFT JOIN member_presence m ON m.user_id = p.owner_user_id' : ''}${canDnd ? ' LEFT JOIN presence_here h ON h.user_id = p.owner_user_id' : ''}
        WHERE (c.requester_id = ?1 OR c.addressee_id = ?1) AND c.status = 'accepted' LIMIT 5000`)
      .bind(viewer.id).all<{ id: string; handle: string; display_name: string; photo_key: string | null; verification: string | null; spec: string | null; u: string; seen?: number | null; invisible?: number | null; dnd_until?: number | null; here_at?: number | null; used_at?: number | null } & Partial<PresRow>>().then((r) => r.results),
  ]);
  // Invisible wins over everything: a member who turned Online off is not listed, even while in a public Session.
  const mayList = rows.filter((r) => r.u !== viewer.id && !hide.has(r.u));
  const isHere = (r: (typeof rows)[number]) => !r.invisible && !unseen.has(r.u) && (online.has(r.id) || !!marks[r.id]);
  const here = mayList.filter(isHere);
  const base = (r: (typeof rows)[number]) => ({ pid: r.id, handle: r.handle, name: r.display_name, photo: r.photo_key ? mediaUrl(r.photo_key) : null, verified: r.verification === 'verified', role: r.spec ? SPECIALTIES[r.spec]?.label ?? '' : '' });
  // An invisible member is listed like anyone who is away, with no time: that is also how a hidden or old time looks.
  const away = sortAway(mayList.filter((r) => !isHere(r)).map((r) => ({ r, name: r.display_name, seen: unseen.has(r.u) ? null : r.seen ?? null })), t)
    .slice(0, AWAY_MAX).map((x) => { const p = composeAway(base(x.r), x.seen, t); return unknown ? { ...p, long: UNKNOWN_LINE } : p; });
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
      base(r),
      { session: sessionOf(marks[r.id]), status: statusOf(r as PresRow, t), listening, ...modeOf(r, t) },
    );
  });
  const sorted = sortOnline(people);
  return { me, people: sorted.slice(0, ONLINE_MAX), total: sorted.length, away, unknown };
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
export async function setStatus(env: Env, user: SessionUser, body: { kind?: unknown; text?: unknown; mins?: unknown }, t = now(), later: (p: Promise<unknown>) => void = (p) => void p): Promise<StatusDoc | null> {
  await mayPublish(env, user);
  const s = cleanStatus(body, t);
  if (!s && body.kind != null && body.kind !== '') throw new HttpError(400, body.kind === 'custom' ? 'Write a few words for your status.' : 'That status isn’t one Opus knows.');
  const was = s?.k === 'available' ? await env.DB.prepare("SELECT 1 FROM member_presence WHERE user_id = ? AND kind = 'available' AND status_until > ?").bind(user.id, t).first() : null;
  await upsert(env.DB, user.id, { kind: s?.k ?? null, text: s?.t ?? '', status_at: s?.at ?? null, status_until: s?.until ?? null }, t);
  if (s?.k === 'available' && !was) later(announce(env, user.id, 'available', {}, t));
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

/** "Show when I was last active": off = nobody is told when they were last here. */
export async function setShowSeen(env: Env, user: SessionUser, on: boolean, t = now()) {
  if (!(await presenceReady(env.DB)) || !(await seenReady(env.DB))) throw new HttpError(503, 'That isn’t available right now.');
  await upsert(env.DB, user.id, { hide_seen: on ? 0 : 1 }, t);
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
  await forgetAlerts(db, userId);
  if (await presenceReady(db)) await db.prepare('DELETE FROM member_presence WHERE user_id = ?').bind(userId).run().catch(() => undefined);
}
