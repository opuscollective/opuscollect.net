/**
 * The one notification system (see CLAUDE.md, "Information architecture"). Every feature calls `notify`; the list is
 * drawn on Home under "For you". Wording per kind: src/lib/notice.ts. Never throws: a notification must not break
 * the action that caused it.
 */
import { NEEDS_ANSWER, NOTICE_KINDS, noticeActs, noticeText, safeHref, type NoticeAct, type NoticeData } from '@/lib/notice';
import { tellRoom } from './chat';
import { noticeMail, sendMail } from './email';
import { AUTHOR_COLS, AUTHOR_SQL, author, type AuthorRow } from './messages';
import { hasOpenNotifications } from './schema';
import { mediaUrl } from './profiles';
import { now, randomId } from './util';

const OLD_KINDS = new Set(['connection_request', 'connection_accepted']);
const SITE = 'https://opuscollect.net';
/** At most this many notification emails to one member in a day; the list on Home always has everything. */
const MAIL_PER_DAY = 6;

/** A member's switch for notification email (Settings). Sign-in codes and security email are never switched off. */
const MAIL_OFF = (userId: string) => `mailoff:${userId}`;
export const noticeMailOn = async (env: Env, userId: string) => !(await env.WAITLIST.get(MAIL_OFF(userId)).catch(() => null));
export async function setNoticeMail(env: Env, userId: string, on: boolean) { if (on) await env.WAITLIST.delete(MAIL_OFF(userId)); else await env.WAITLIST.put(MAIL_OFF(userId), '1'); }

export interface NotifyOpts { /** Also send an email (only the few that need an answer). */ mail?: boolean; /** The site's own address, for the email's button. */ origin?: string; /** Say it once ever for this person, kind, actor and thing (a like taken back and given again is not news). */ once?: boolean }

export async function notify(env: Env, userId: string, kind: string, actorId: string | null, refId: string | null, data: NoticeData = {}, opts: NotifyOpts = {}) {
  try {
    if (!userId || userId === actorId || !NOTICE_KINDS.includes(kind)) return;
    const db = env.DB;
    // Someone the member blocked can't reach them this way either.
    if (actorId) {
      const blocked = await db.prepare('SELECT 1 AS ok FROM blocks WHERE blocker_id = ? AND blocked_id = ?').bind(userId, actorId).first();
      if (blocked) return;
    }
    const payload = JSON.stringify({ title: typeof data.title === 'string' ? data.title.slice(0, 120) : undefined, href: safeHref(data.href) || undefined });
    if (await hasOpenNotifications(db)) {
      // The same thing from the same person, still unread, is one notification, not five.
      if (opts.once && (await db.prepare('SELECT 1 FROM notifications WHERE user_id = ? AND kind = ? AND actor_id IS ? AND ref_id IS ? LIMIT 1').bind(userId, kind, actorId, refId).first())) return;
      const dup = await db.prepare('SELECT id FROM notifications WHERE user_id = ? AND kind = ? AND actor_id IS ? AND ref_id IS ? AND read_at IS NULL').bind(userId, kind, actorId, refId).first<{ id: string }>();
      if (dup) await db.prepare('UPDATE notifications SET created_at = ?, data = ? WHERE id = ?').bind(now(), payload, dup.id).run();
      else await db.prepare('INSERT INTO notifications (id, user_id, kind, actor_id, ref_id, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(randomId(), userId, kind, actorId, refId, payload, now()).run();
    } else if (OLD_KINDS.has(kind)) {
      await db.prepare('INSERT INTO notifications (id, user_id, kind, actor_id, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(randomId(), userId, kind, actorId, refId, now()).run();
    } else return;
    await tellRoom(env, '/nudge', { uids: [userId], event: { kind } }).catch(() => {});
    if (opts.mail) await mailNotice(env, userId, kind, actorId, refId, data, opts.origin);
  } catch (e) { console.error('notify', kind, e); }
}

async function mailNotice(env: Env, userId: string, kind: string, actorId: string | null, refId: string | null, data: NoticeData, origin?: string) {
  if (!env.EMAIL && !env.RESEND_API_KEY) return;
  const text = noticeText(kind, data, refId);
  if (!text) return;
  if (await env.WAITLIST.get(MAIL_OFF(userId)).catch(() => null)) return;
  const db = env.DB;
  const day = Math.floor(now() / 86_400_000);
  const key = `mail:n:${userId}`;
  const c = await db.prepare('INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key, window_start) DO UPDATE SET count = count + 1 RETURNING count').bind(key, day * 86_400_000).first<{ count: number }>();
  if ((c?.count ?? 0) > MAIL_PER_DAY) return;
  const to = await db.prepare('SELECT email FROM users WHERE id = ? AND email_verified_at IS NOT NULL').bind(userId).first<{ email: string }>();
  if (!to) return;
  const who = actorId ? await db.prepare("SELECT display_name FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(actorId).first<{ display_name: string }>() : null;
  const name = who?.display_name ?? 'Someone on Opus';
  const line = `${name} ${text.line}.`;
  await sendMail(env, noticeMail(to.email, line, line, 'Open Opus to answer. Nothing happens until you do.', text.act, (origin || SITE) + text.href,
    'You’re receiving this because someone on Opus is waiting for your answer. You can turn these emails off in Settings.'));
}

export interface NoticeItem {
  id: string; kind: string; at: number; unread: boolean; who: ReturnType<typeof author>;
  line: string; act: string; href: string;
  /** Connection notices keep what the Messages panel already reads. */
  connectionId: string | null; note: string; state: string;
  /** What can be done about it now, and the quiet word when it is already done (src/lib/notice.ts). */
  acts: NoticeAct[]; done: string;
}

/**
 * Ids of "asked to join" and session-invitation notices that nobody waits on any more (QA-02): the request was approved,
 * declined or withdrawn, the invitation was taken up, or the session ended or was canceled. Read from the session's own
 * tables, so it holds however the notice was marked read (Messages marks every notice read when it opens).
 */
async function answeredSessionNotices(db: D1Database, me: string, rows: { id: string; kind: string; ref_id: string | null; actor_id: string | null }[]): Promise<{ gone: Set<string>; state: Map<string, 'live' | 'soon'> }> {
  const gone = new Set<string>(), state = new Map<string, 'live' | 'soon'>();
  // Notices that point at a session: once it has ended or been canceled they lead nowhere, so they leave (QA D6).
  const want = rows.filter((r) => (r.kind === 'session_request' || r.kind === 'session_invite' || r.kind === 'session_accepted' || r.kind === 'session_joined' || r.kind === 'session_host' || r.kind === 'session_soon') && r.ref_id);
  if (!want.length) return { gone, state };
  try {
    const ids = [...new Set(want.map((r) => r.ref_id!))];
    const q = ids.map(() => '?').join(',');
    const t = now();
    const open = (await db.prepare(`SELECT id, start_at FROM open_sessions WHERE id IN (${q}) AND status <> 'canceled' AND COALESCE(end_at, start_at + 14400000) >= ?`).bind(...ids, t).all<{ id: string; start_at: number }>()).results;
    for (const s of open) state.set(s.id, s.start_at <= t ? 'live' : 'soon');
    const joins = (await db.prepare(`SELECT session_id, user_id, status FROM open_session_joins WHERE session_id IN (${q})`).bind(...ids).all<{ session_id: string; user_id: string; status: string }>()).results;
    // Only an invitation that still stands can be taken up: one declined, taken back or used is over (no table = as before).
    const invited = await db.prepare(`SELECT session_id FROM open_session_invites WHERE user_id = ? AND session_id IN (${q})`).bind(me, ...ids).all<{ session_id: string }>().then((x) => new Set(x.results.map((i) => i.session_id)), () => null);
    const status = new Map(joins.map((j) => [j.session_id + ':' + j.user_id, j.status]));
    for (const r of want) {
      if (!state.has(r.ref_id!)) { gone.add(r.id); continue; }
      if (r.kind === 'session_request') { if (status.get(r.ref_id + ':' + r.actor_id) !== 'requested') gone.add(r.id); }
      // A reminder is for someone still in it (the host's own has no actor).
      else if (r.kind === 'session_soon' && r.actor_id && status.get(r.ref_id + ':' + me) !== 'accepted') gone.add(r.id);
      else if (r.kind === 'session_invite' && (status.get(r.ref_id + ':' + me) === 'accepted' || (invited && !invited.has(r.ref_id!)))) gone.add(r.id);
    }
  } catch (e) { console.error('answeredSessionNotices', e); }
  return { gone, state };
}

/** Nobody either side has blocked. */
const UNBLOCKED = 'NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.blocker_id = n.user_id AND k.blocked_id = n.actor_id) OR (k.blocker_id = n.actor_id AND k.blocked_id = n.user_id))';
/** A credit still waiting for this member's answer on the work the notice is about. */
const CREDIT_WAITS = "EXISTS (SELECT 1 FROM release_credits rc WHERE rc.release_id = n.ref_id AND rc.user_id = n.user_id AND rc.status = 'pending')";
const SESSION_KINDS = ['session_request', 'session_invite', 'session_accepted', 'session_joined', 'session_host', 'session_soon'];
const quoted = (kinds: string[]) => kinds.map((k) => "'" + k + "'").join(',');

/**
 * The number on Notifications: exactly what the list would show as new. Every connection request still waiting is counted
 * here and nowhere else; message requests are counted under Messages and nowhere else (see /api/messages/unread).
 */
export async function unreadNotices(db: D1Database, me: string): Promise<number> {
  const plain = NOTICE_KINDS.filter((k) => k !== 'connection_request' && !SESSION_KINDS.includes(k));
  const [r, ses] = await Promise.all([
    db.prepare(`SELECT
        (SELECT COUNT(*) FROM notifications n WHERE n.user_id = ?1 AND n.read_at IS NULL AND n.kind IN (${quoted(plain)}) AND ${UNBLOCKED}
          AND (n.kind <> 'connection_accepted' OR EXISTS (SELECT 1 FROM connections x WHERE x.id = n.ref_id AND x.status = 'accepted')) AND (n.kind <> 'credit_request' OR ${CREDIT_WAITS})) AS news,
        (SELECT COUNT(DISTINCT n.ref_id) FROM notifications n JOIN connections x ON x.id = n.ref_id AND x.status = 'pending' WHERE n.user_id = ?1 AND n.kind = 'connection_request' AND ${UNBLOCKED}) AS asks`)
      .bind(me).first<{ news: number; asks: number }>(),
    db.prepare(`SELECT n.id, n.kind, n.ref_id, n.actor_id FROM notifications n WHERE n.user_id = ? AND n.read_at IS NULL AND n.kind IN (${quoted(SESSION_KINDS)}) AND ${UNBLOCKED} ORDER BY n.created_at DESC LIMIT 60`)
      .bind(me).all<{ id: string; kind: string; ref_id: string | null; actor_id: string | null }>(),
  ]);
  const { gone } = ses.results.length ? await answeredSessionNotices(db, me, ses.results) : { gone: new Set<string>() };
  return (r?.news ?? 0) + (r?.asks ?? 0) + ses.results.filter((x) => !gone.has(x.id)).length;
}

/** A person is drawn with their photo, else their latest release's artwork, else the quiet mark (src/lib/person.ts). */
const withArt = (a: ReturnType<typeof author>, art: string | null) => (!a.photo && a.handle && art ? { ...a, photo: mediaUrl(art) } : a);

export async function listNotifications(db: D1Database, me: string, max = 50): Promise<NoticeItem[]> {
  const open = await hasOpenNotifications(db);
  const rows = await db.prepare(`SELECT n.id, n.kind, n.ref_id, n.actor_id, ${open ? 'n.data' : "'{}'"} AS data, n.created_at, n.read_at, ${AUTHOR_COLS('p')},
      (SELECT r.cover_key FROM releases r WHERE r.owner_user_id = n.actor_id AND r.status = 'published' AND r.cover_key IS NOT NULL
        ORDER BY COALESCE(r.release_date, '') DESC, r.updated_at DESC LIMIT 1) AS art_key,
      (SELECT status FROM connections x WHERE x.id = n.ref_id) AS conn_status,
      (SELECT message FROM connections x WHERE x.id = n.ref_id) AS conn_message,
      (n.kind = 'credit_request' AND NOT ${CREDIT_WAITS}) AS answered
    FROM notifications n ${AUTHOR_SQL('p', 'n.actor_id')}
    WHERE n.user_id = ? AND ${UNBLOCKED}
    ORDER BY ((n.kind = 'connection_request' AND conn_status = 'pending') OR (n.read_at IS NULL AND n.kind <> 'connection_request' AND n.kind IN (${quoted([...NEEDS_ANSWER])}))) DESC, n.created_at DESC LIMIT ?`).bind(me, max)
    .all<AuthorRow & { id: string; kind: string; ref_id: string | null; actor_id: string | null; art_key: string | null; data: string; created_at: number; read_at: number | null; conn_status: string | null; conn_message: string | null; answered: number }>();
  const out: NoticeItem[] = [];
  const { gone, state } = await answeredSessionNotices(db, me, rows.results);
  // Who among the new followers I already follow back. No table (before migration 0050) = nothing is offered.
  const fans = [...new Set(rows.results.filter((r) => r.kind === 'follow' && r.actor_id).map((r) => r.actor_id!))];
  const mine = !fans.length ? null : await db.prepare(`SELECT followee_id FROM follows WHERE follower_id = ? AND followee_id IN (${fans.map(() => '?').join(',')})`).bind(me, ...fans)
    .all<{ followee_id: string }>().then((x) => new Set(x.results.map((f) => f.followee_id)), () => null);
  const said = new Set<string>();
  for (const r of rows.results) {
    if (gone.has(r.id) || r.answered) continue;
    const conn = OLD_KINDS.has(r.kind);
    // Answered, withdrawn or ended: that notice is about nothing any more. Asked twice over time: one row.
    if (conn && (r.conn_status !== (r.kind === 'connection_request' ? 'pending' : 'accepted') || said.has(r.kind + r.ref_id))) continue;
    if (conn) said.add(r.kind + r.ref_id);
    let data: NoticeData = {};
    try { data = JSON.parse(r.data || '{}'); } catch { /* an unreadable payload falls back to the kind's own words */ }
    const text = noticeText(r.kind, data, r.ref_id);
    if (!text) continue;
    let who = withArt(author(r), r.art_key);
    // A reminder about the member's own Session comes from nobody: the Session itself is what it is about.
    if (r.kind === 'session_soon') {
      const live = state.get(r.ref_id ?? '') === 'live';
      if (!r.actor_id) { who = { ...who, name: data.title || 'Your Session' }; text.line = live ? 'has started' : 'starts soon'; } else if (live) text.line = `started ${data.title || 'the session'}`;
    }
    out.push({
      // A request to connect counts until it is answered, whether or not its row was opened.
      id: r.id, kind: r.kind, at: r.created_at, unread: !r.read_at || r.kind === 'connection_request', who, ...text,
      // "Accepted your connection" leads to writing to that person (a connection never makes an empty conversation by itself).
      ...(r.kind === 'connection_accepted' && who.handle ? { href: '/messages?to=' + encodeURIComponent(who.handle) } : {}),
      connectionId: conn ? r.ref_id : null,
      note: r.kind === 'connection_request' ? (r.conn_message ?? '').slice(0, 300) : '',
      state: conn ? r.conn_status! : '',
      ...noticeActs(r.kind, { conn: r.conn_status ?? undefined, connId: r.ref_id, following: mine && r.actor_id ? mine.has(r.actor_id) : undefined, session: state.get(r.ref_id ?? ''), handle: who.handle }, text),
    });
  }
  return out;
}

/** Kinds whose answer is known to Opus: they stay unread, and counted, until they are answered (`settleNotice`), however often they are opened. */
const UNTIL_ANSWERED = ['connection_request', 'credit_request', 'session_invite', 'session_request'];

export async function readNotifications(db: D1Database, me: string, id?: string) {
  const open = `read_at IS NULL AND kind NOT IN (${quoted(UNTIL_ANSWERED)})`;
  if (id) await db.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND id = ? AND ${open}`).bind(now(), me, id).run();
  else await db.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND ${open}`).bind(now(), me).run();
}

/** A request that was answered no longer waits: clear its notice (for example when a host answers a request). */
export async function settleNotice(db: D1Database, userId: string, kind: string, refId: string, actorId?: string) {
  try {
    await db.prepare(`UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE user_id = ? AND kind = ? AND ref_id = ?${actorId ? ' AND actor_id = ?' : ''}`)
      .bind(...(actorId ? [now(), userId, kind, refId, actorId] : [now(), userId, kind, refId])).run();
  } catch (e) { console.error('settleNotice', e); }
}

/** Home was opened: informational notices are read; requests and invitations stay until they are answered. */
export async function seenNotifications(db: D1Database, me: string) {
  const keep = [...NEEDS_ANSWER];
  await db.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND kind NOT IN (${keep.map(() => '?').join(',')})`).bind(now(), me, ...keep).run();
  // A request to join or an invitation to a session that is over (canceled, or past its end, else four hours) waits on nobody.
  await db.prepare(`UPDATE notifications SET read_at = ?1 WHERE user_id = ?2 AND read_at IS NULL AND kind IN ('session_request', 'session_invite', 'session_accepted', 'session_joined', 'session_host')
      AND ref_id IN (SELECT id FROM open_sessions WHERE status = 'canceled' OR COALESCE(end_at, start_at + 14400000) < ?1)`).bind(now(), me).run().catch(() => undefined);
}
