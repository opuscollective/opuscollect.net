/**
 * Private messages between two members, and each member's own view of them.
 *
 * - Connections may write to each other. Removing the connection or blocking stops new messages.
 * - With migration 0052 (`messagesPlus`), somebody you are not connected with may send ONE message that waits under
 *   Requests until you accept it. A message request is not a connection request: accepting one never accepts the other.
 * - No fixed cooldown, only a generous flood limit.
 * - Unread state lives on the conversation (each side's read time), so it's the same on every device.
 * - New messages and connection events are pushed to the member's open sockets through the
 *   Global Chat room; if no socket is open the page catches up by polling.
 */
import { HttpError, audit, now, randomId } from './util';
import { limit } from './ratelimit';
import { isBlockedEitherWay, relationship } from './connections';
import { followState, socialReady } from './feed';
import { cleanBody } from '@/lib/chat-rules';
import { mediaUrl } from './profiles';
import { tellRoom, type ChatAuthor } from './chat';
import { trackDaily } from './track';
import { cardsFor } from './dm-refs';
import { hiddenOwners, revokedOwners } from './directory';
import { hasInWorld, hasTable } from './schema';
import type { SessionUser } from './session';
import { MAX_PINS, REQUESTS_A_DAY, isReaction, matches, previewLine, type Counts, type Filter, type InboxRow, type Msg, type Relation, type Who } from '@/lib/chat';

export const DM_MAX = 2000;
const PAGE = 50;

const sorted = (x: string, y: string) => (x < y ? [x, y] : [y, x]) as [string, string];

export const AUTHOR_SQL = (alias: string, uidExpr: string) => `
  LEFT JOIN profiles ${alias} ON ${alias}.owner_user_id = ${uidExpr} AND ${alias}.kind = 'musician'
  LEFT JOIN places ${alias}pl ON ${alias}pl.id = ${alias}.place_id
  LEFT JOIN places ${alias}m ON ${alias}m.id = ${alias}pl.metro_id`;
export const AUTHOR_COLS = (a: string) => `${a}.handle AS handle, ${a}.display_name AS display_name, ${a}.photo_key AS photo_key, ${a}.verification AS verification, ${a}.status AS pstatus, ${a}.id AS pid,
  CASE WHEN COALESCE(${a}.location_visibility, 'city') IN ('city', 'metro') THEN ${a}m.name ELSE NULL END AS city`;
export interface AuthorRow { handle: string | null; display_name: string | null; photo_key: string | null; verification: string | null; pstatus: string | null; city: string | null; pid?: string | null }
/** `pid` is the profile id of a published member (live status draws on it); never set for anyone else. */
export const author = (r: AuthorRow): ChatAuthor & { pid?: string } => (r.handle && r.pstatus === 'published'
  ? { ...(r.pid ? { pid: r.pid } : {}), handle: r.handle, name: r.display_name ?? 'Opus member', photo: mediaUrl(r.photo_key), city: r.city, verified: r.verification === 'verified' }
  : { handle: '', name: r.display_name ?? 'Opus member', photo: null, city: null, verified: false });

export async function areConnected(db: D1Database, a: string, b: string) {
  return !!(await db.prepare(`SELECT 1 FROM connections WHERE status = 'accepted' AND
      ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`).bind(a, b, b, a).first());
}

/** Accepted connections only. Never padded, never estimated. */
export async function connectionCount(db: D1Database, userId: string) {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM connections WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)").bind(userId, userId).first<{ n: number }>();
  return r?.n ?? 0;
}

/** Whether migration 0052 is on this database: requests, replies, reactions, and each member's own view of a thread. */
export const messagesPlus = (db: D1Database) => hasTable(db, 'chat_prefs');

const memberRow = (db: D1Database, handle: unknown) => db.prepare(`SELECT p.owner_user_id AS id, u.email_verified_at AS ok, p.status FROM profiles p JOIN users u ON u.id = p.owner_user_id WHERE p.handle = ? AND p.kind = 'musician'`)
  .bind(typeof handle === 'string' ? handle.trim().replace(/^@/, '').slice(0, 40) : '').first<{ id: string; ok: number | null; status: string }>();

const NOT_YET = 'You can message people once you’re connected.';

/**
 * May `me` write a first message to someone they are not connected with? Only once migration 0052 is here, only
 * between two members who are really in (email confirmed, profile published), and only if the other takes requests.
 */
async function mayRequest(env: Env, me: SessionUser, other: string): Promise<boolean> {
  const db = env.DB;
  if (!me.emailVerified || !(await messagesPlus(db))) return false;
  const r = await db.prepare(`SELECT
      (SELECT 1 FROM profiles p WHERE p.owner_user_id = ?1 AND p.kind = 'musician' AND p.status = 'published') AS mine,
      (SELECT 1 FROM profiles p JOIN users u ON u.id = p.owner_user_id WHERE p.owner_user_id = ?2 AND p.kind = 'musician' AND p.status = 'published' AND u.email_verified_at IS NOT NULL) AS theirs,
      (SELECT 1 FROM chat_prefs f WHERE f.user_id = ?2 AND f.thread = 'requests' AND f.muted = 1) AS closed`).bind(me.id, other).first<{ mine: number | null; theirs: number | null; closed: number | null }>();
  return !!r?.mine && !!r.theirs && !r.closed && !(await revokedOwners(env)).has(other);
}

/** Opens (or finds) the conversation with a member, by their handle. */
export async function openConversation(env: Env, user: SessionUser, handle: unknown) {
  const db = env.DB, me = user.id;
  const target = await memberRow(db, handle);
  if (!target || target.id === me) throw new HttpError(404, 'Member not found.');
  if (await isBlockedEitherWay(db, me, target.id)) throw new HttpError(403, 'You can’t message this member.');
  const [a, b] = sorted(me, target.id);
  const find = () => db.prepare('SELECT id, last_message_at FROM conversations WHERE a_id = ? AND b_id = ?').bind(a, b).first<{ id: string; last_message_at: number | null }>();
  const had = await find();
  // Something was already said: it can always be read again, whether or not more can be sent.
  if (had?.last_message_at) return { id: had.id };
  if (!(await areConnected(db, me, target.id)) && !(await mayRequest(env, user, target.id))) throw new HttpError(403, NOT_YET);
  await db.prepare('INSERT OR IGNORE INTO conversations (id, a_id, b_id, created_at) VALUES (?, ?, ?, ?)').bind(randomId(), a, b, now()).run();
  return { id: (await find())!.id };
}

interface ConvRow { id: string; a_id: string; b_id: string; last_message_at: number | null; last_sender_id: string | null; last_preview: string; a_read_at: number; b_read_at: number; request_by?: string | null; request_state?: string | null }

async function conversationFor(db: D1Database, me: string, id: string) {
  const c = await db.prepare('SELECT * FROM conversations WHERE id = ?').bind(id).first<ConvRow>();
  if (!c || (c.a_id !== me && c.b_id !== me)) throw new HttpError(404, 'Conversation not found.');
  return { c, other: c.a_id === me ? c.b_id : c.a_id, mine: c.a_id === me ? 'a' : 'b' as 'a' | 'b' };
}

// ---------- the inbox ----------
const OTHER = '(CASE WHEN c.a_id = ?1 THEN c.b_id ELSE c.a_id END)';
const MY_READ = '(CASE WHEN c.a_id = ?1 THEN c.a_read_at ELSE c.b_read_at END)';
const MINE = `(c.a_id = ?1 OR c.b_id = ?1) AND c.last_message_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM blocks k WHERE k.blocker_id = ?1 AND k.blocked_id = ${OTHER})`;
const UNREAD = `(c.last_sender_id <> ?1 AND c.last_message_at > ${MY_READ})`;
/** A request somebody sent me lives under Requests until I accept it; one I sent is an ordinary row of mine. */
const NOT_REQUEST = "(c.request_state IS NULL OR c.request_state = 'accepted' OR c.request_by = ?1)";
const IS_REQUEST = "(c.request_state = 'pending' AND c.request_by <> ?1)";
const KEPT = '(f.cleared_at IS NULL OR c.last_message_at > f.cleared_at)';
const ARCHIVED = '(f.archived_at IS NOT NULL AND c.last_message_at <= f.archived_at)';
const PREFS = "LEFT JOIN chat_prefs f ON f.user_id = ?1 AND f.thread = 'dm:' || c.id";
export const INBOX_PAGE = 40;

type InRow = ConvRow & AuthorRow & { my_read: number; muted?: number; pinned_at?: number | null; archived?: number };
const toRow = (r: InRow, me: string): InboxRow => {
  const w = author(r), fromMe = r.last_sender_id === me;
  return {
    key: 'dm:' + r.id, kind: 'dm', id: r.id, href: '/messages/' + r.id, name: w.name, photo: w.photo, pid: w.pid, handle: w.handle, verified: w.verified, tag: '',
    preview: r.last_preview ? previewLine(r.last_preview, fromMe) : 'Message removed', fromMe, at: r.last_message_at,
    unread: !fromMe && (r.last_message_at ?? 0) > r.my_read, pinned: !!r.pinned_at, muted: !!r.muted, archived: !!r.archived,
  };
};
const selectInbox = (plus: boolean) => `SELECT c.*, ${AUTHOR_COLS('p')}, ${MY_READ} AS my_read${plus ? `, f.muted, f.pinned_at, ${ARCHIVED} AS archived` : ''}
  FROM conversations c ${AUTHOR_SQL('p', OTHER)} ${plus ? PREFS : ''} WHERE ${MINE} ${plus ? 'AND ' + KEPT : ''}`;

/** One page of the inbox, newest first. Pinned conversations and groups come with the first page. */
export async function inbox(env: Env, user: SessionUser, o: { filter?: Filter; cursor?: string | null } = {}): Promise<{ rows: InboxRow[]; next: string | null; counts: Counts; plus: boolean }> {
  const db = env.DB, me = user.id, plus = await messagesPlus(db), filter = o.filter ?? 'all';
  const [, at, id] = /^(\d{1,15})\.([\w-]{1,64})$/.exec(o.cursor ?? '') ?? [];
  if (!plus && (filter === 'requests' || filter === 'archived')) return { rows: [], next: null, counts: await inboxCounts(db, me), plus };
  const where = [
    filter === 'unread' ? UNREAD : '',
    plus ? (filter === 'requests' ? IS_REQUEST : NOT_REQUEST) : '',
    plus && filter !== 'requests' ? (filter === 'archived' ? ARCHIVED : `NOT COALESCE(${ARCHIVED}, 0)`) : '',
    at ? '(c.last_message_at < ?2 OR (c.last_message_at = ?2 AND c.id < ?3))' : '',
  ].filter(Boolean);
  const pins = plus && filter === 'all';
  const page = db.prepare(`${selectInbox(plus)} ${where.concat(pins ? ['f.pinned_at IS NULL'] : []).map((w) => 'AND ' + w).join(' ')} ORDER BY c.last_message_at DESC, c.id DESC LIMIT ${INBOX_PAGE + 1}`)
    .bind(...(at ? [me, Number(at), id] : [me])).all<InRow>();
  const first = !at;
  const [rows, pinned, groups, counts] = await Promise.all([
    page,
    pins && first ? db.prepare(`${selectInbox(true)} AND ${NOT_REQUEST} AND f.pinned_at IS NOT NULL ORDER BY f.pinned_at LIMIT 20`).bind(me).all<InRow>().then((r) => r.results) : [],
    first && filter !== 'requests' ? groupRows(db, me, plus, filter) : [],
    inboxCounts(db, me),
  ]);
  const list = rows.results.slice(0, INBOX_PAGE), last = list[list.length - 1];
  return {
    rows: [...[...pinned, ...list].map((r) => toRow(r, me)), ...groups],
    next: rows.results.length > INBOX_PAGE && last ? last.last_message_at + '.' + last.id : null, counts, plus,
  };
}

async function groupRows(db: D1Database, me: string, plus: boolean, filter: Filter): Promise<InboxRow[]> {
  const { listGroupRooms } = await import('./group-chat');
  const rooms = await listGroupRooms(db, me).catch(() => []);
  if (!rooms.length) return [];
  const prefs = new Map(plus ? (await db.prepare("SELECT thread, muted, pinned_at, archived_at FROM chat_prefs WHERE user_id = ? AND thread LIKE 'grp:%'").bind(me).all<{ thread: string; muted: number; pinned_at: number | null; archived_at: number | null }>()).results.map((r) => [r.thread, r]) : []);
  return rooms.map((g) => {
    const f = prefs.get('grp:' + g.id);
    return {
      key: 'grp:' + g.id, kind: 'grp' as const, id: g.id, href: '/messages/g/' + g.id, name: g.name, photo: g.photo, handle: g.handle, verified: false, tag: 'Group',
      preview: g.preview ? previewLine(g.preview, g.fromMe, g.by) : 'No messages yet', fromMe: g.fromMe, at: g.at, unread: g.unread,
      pinned: !!f?.pinned_at, muted: !!f?.muted, archived: !!f?.archived_at && (g.at ?? 0) <= f.archived_at,
    };
  }).filter((g) => (filter === 'unread' ? g.unread && !g.archived : filter === 'archived' ? g.archived : !g.archived));
}

/** What the filters say. Muted and archived conversations never ask for attention; a waiting request is only counted as a request. */
async function inboxCounts(db: D1Database, me: string): Promise<Counts> {
  const u = await unreadSummary(db, me);
  const { groupUnread } = await import('./group-chat');
  return { unread: u.dm + await groupUnread(db, me).catch(() => 0), requests: u.messageRequests };
}

/** Names in my conversations, then connections (and, where requests exist, other members) I could write to. */
export async function searchInbox(env: Env, user: SessionUser, raw: unknown): Promise<{ rows: InboxRow[]; people: (Who & { connected: boolean })[] }> {
  const db = env.DB, me = user.id, plus = await messagesPlus(db);
  const q = (typeof raw === 'string' ? raw : '').trim().replace(/^@/, '').slice(0, 60);
  // D1 refuses a LIKE pattern over 50 bytes: a long search is matched on its beginning.
  const words = new TextEncoder().encode(q).length > 46 ? [...q].slice(0, 11).join('') : q;
  const like = '%' + words.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  const named = "(p.display_name LIKE ?2 ESCAPE '\\' OR p.handle LIKE ?2 ESCAPE '\\')";
  const [mine, groups, linked] = await Promise.all([
    q ? db.prepare(`${selectInbox(plus)} ${plus ? 'AND ' + NOT_REQUEST : ''} AND ${named} AND p.status = 'published' ORDER BY c.last_message_at DESC LIMIT 20`).bind(me, like).all<InRow>().then((r) => r.results.map((x) => toRow(x, me))) : [],
    q ? groupRows(db, me, plus, 'all').then((g) => g.filter((x) => matches(q, x.name, x.handle))) : [],
    db.prepare(`SELECT ${AUTHOR_COLS('p')} FROM connections x ${AUTHOR_SQL('p', '(CASE WHEN x.requester_id = ?1 THEN x.addressee_id ELSE x.requester_id END)')}
      WHERE x.status = 'accepted' AND (x.requester_id = ?1 OR x.addressee_id = ?1) AND p.status = 'published' AND ${q ? named : '?2 = ?2'}
        AND NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.blocker_id = ?1 AND k.blocked_id = p.owner_user_id) OR (k.blocker_id = p.owner_user_id AND k.blocked_id = ?1))
      ORDER BY p.display_name COLLATE NOCASE LIMIT 40`).bind(me, like).all<AuthorRow>().then((r) => r.results.map((x) => ({ ...author(x), connected: true }))),
  ]);
  let others: (Who & { connected: boolean })[] = [];
  if (q.length > 1 && plus && user.emailVerified) {
    const hidden = await hiddenOwners(env, me);
    // "Show me in World" off: only their connections find them.
    const listed = (await hasInWorld(db)) ? 'AND p.in_world = 1' : '';
    others = (await db.prepare(`SELECT ${AUTHOR_COLS('p')}, u.id AS uid FROM users u ${AUTHOR_SQL('p', 'u.id')}
      WHERE u.id <> ?1 AND u.email_verified_at IS NOT NULL AND p.status = 'published' ${listed} AND ${named}
        AND NOT EXISTS (SELECT 1 FROM chat_prefs f WHERE f.user_id = u.id AND f.thread = 'requests' AND f.muted = 1)
      ORDER BY p.display_name COLLATE NOCASE LIMIT 20`).bind(me, like).all<AuthorRow & { uid: string }>()).results
      .filter((r) => !hidden.has(r.uid) && !linked.some((l) => l.handle === r.handle)).slice(0, 8).map((r) => ({ ...author(r), connected: false }));
  }
  const open = new Set(mine.map((r) => r.handle));
  return { rows: [...mine, ...groups], people: [...linked, ...others].filter((p) => p.handle && !open.has(p.handle)) };
}

// ---------- one conversation ----------
type MsgRow = { id: number; sender_id: string; body: string; created_at: number; reply_to?: number | null; deleted_at?: number | null };
export interface ThreadView {
  key: string; kind: 'dm'; id: string; with: Who; messages: Msg[]; more: boolean;
  canSend: boolean; /** Why not, in words, when they can't. */ closed: string;
  theirReadAt: number; /** When I last read it, before this visit: the first message after it opens "New". */ readAt: number; request: null | 'from-them' | 'from-me'; muted: boolean; pinned: boolean; plus: boolean; connected: boolean;
  /** Where I stand with them outside this conversation, while we aren't connected. Messaging, following and connecting stay three separate things. */ rel: Relation | null;
}

/** Bodies are cut and links are not opened while a request waits: a preview, not a delivery. */
const REQUEST_PREVIEW = 300;

async function decorate(env: Env, user: SessionUser, rows: MsgRow[], plus: boolean, waiting: boolean): Promise<Msg[]> {
  const db = env.DB, me = user.id, ids = rows.map((r) => r.id);
  const marks = (n: number) => Array.from({ length: n }, () => '?').join(',');
  const replies = [...new Set(rows.map((r) => r.reply_to).filter((x): x is number => !!x))];
  const [cards, reacts, quoted] = await Promise.all([
    waiting ? rows.map(() => null) : cardsFor(env, user, rows.map((r) => (r.deleted_at ? '' : r.body))),
    plus && ids.length ? db.prepare(`SELECT message_id, emoji, user_id FROM dm_reactions WHERE message_id IN (${marks(ids.length)}) ORDER BY created_at`).bind(...ids).all<{ message_id: number; emoji: string; user_id: string }>().then((r) => r.results) : [],
    plus && replies.length ? db.prepare(`SELECT d.id, d.body, d.sender_id, d.deleted_at FROM dm_messages d WHERE d.id IN (${marks(replies.length)})`).bind(...replies).all<MsgRow>().then((r) => new Map(r.results.map((x) => [x.id, x]))) : new Map<number, MsgRow>(),
  ]);
  return rows.map((r, i) => {
    if (r.deleted_at) return { id: r.id, body: '', at: r.created_at, mine: r.sender_id === me, removed: true };
    const m: Msg = { id: r.id, body: waiting ? r.body.slice(0, REQUEST_PREVIEW) : r.body, at: r.created_at, mine: r.sender_id === me, card: cards[i] };
    const q = r.reply_to ? quoted.get(r.reply_to) : null;
    if (q) m.reply = { id: q.id, body: q.deleted_at ? 'Message removed' : previewLine(q.body, false) || q.body.slice(0, 140), mine: q.sender_id === me };
    for (const x of reacts) if (x.message_id === r.id) {
      m.reactions ??= [];
      const e = m.reactions.find((y) => y.emoji === x.emoji);
      if (e) { e.n++; e.mine ||= x.user_id === me; } else m.reactions.push({ emoji: x.emoji, n: 1, mine: x.user_id === me });
    }
    return m;
  });
}

const prefOf = (db: D1Database, me: string, thread: string) => db.prepare('SELECT muted, pinned_at, archived_at, cleared_at FROM chat_prefs WHERE user_id = ? AND thread = ?').bind(me, thread)
  .first<{ muted: number; pinned_at: number | null; archived_at: number | null; cleared_at: number | null }>();

/** Can this member write here now? One rule for the page and for sending. */
async function standing(env: Env, user: SessionUser, c: ConvRow, other: string) {
  const [connected, blocked] = await Promise.all([areConnected(env.DB, user.id, other), isBlockedEitherWay(env.DB, user.id, other)]);
  const state = c.request_state ?? null, byMe = c.request_by === user.id;
  if (blocked) return { connected, canSend: false, first: false, closed: 'You can’t message this member.' };
  if (connected || state === 'accepted') return { connected, canSend: true, first: false, closed: '' };
  // They wrote to me first: answering is accepting.
  if (state === 'pending' && !byMe) return { connected, canSend: true, first: false, closed: '' };
  // Declined reads the same as unanswered: nobody is told they were turned down.
  if (state && byMe) return { connected, canSend: false, first: false, closed: 'Request sent. You can write more once they accept.' };
  if (!state && !c.last_message_at && await mayRequest(env, user, other)) return { connected, canSend: true, first: true, closed: '' };
  return { connected, canSend: false, first: false, closed: state === 'declined' ? 'You declined this request.' : NOT_YET };
}

/** A connection request between us (either way), and following (either way). Each is answered through its own existing route. */
async function relationTo(db: D1Database, me: string, other: string): Promise<Relation | null> {
  const [c, f, up] = await Promise.all([relationship(db, me, other), followState(db, me, other), socialReady(db)]);
  if (c.state === 'blocked' || c.state === 'unavailable' || c.state === 'self') return null;
  return { conn: c.state, connId: 'id' in c ? c.id ?? '' : '', following: up ? f.following : null, followsYou: f.followsYou };
}

export async function conversationMessages(env: Env, user: SessionUser, id: string, before?: number): Promise<ThreadView> {
  const db = env.DB, me = user.id, plus = await messagesPlus(db);
  const { c, other, mine } = await conversationFor(db, me, id);
  const pref = plus ? await prefOf(db, me, 'dm:' + id) : null;
  const waiting = c.request_state === 'pending' && c.request_by !== me;
  const [rows, who, may] = await Promise.all([
    db.prepare(`SELECT * FROM dm_messages WHERE conversation_id = ?1 AND created_at > ?2 ${before ? 'AND id < ?3' : ''} ORDER BY id DESC LIMIT ${PAGE + 1}`)
      .bind(...(before ? [id, pref?.cleared_at ?? 0, before] : [id, pref?.cleared_at ?? 0])).all<MsgRow>().then((r) => r.results),
    db.prepare(`SELECT ${AUTHOR_COLS('p')} FROM users u ${AUTHOR_SQL('p', 'u.id')} WHERE u.id = ?`).bind(other).first<AuthorRow>(),
    standing(env, user, c, other),
  ]);
  // Looking at a request is not answering it: it stays unread and its sender is told nothing.
  if (!before && !waiting) {
    await markRead(db, me, id, mine);
    await db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND actor_id = ? AND kind = 'connection_accepted' AND read_at IS NULL").bind(now(), me, other).run();
  }
  const page = rows.slice(0, PAGE).reverse();
  const rel = before || may.connected ? null : await relationTo(db, me, other);
  return {
    key: 'dm:' + id, kind: 'dm', id, with: author(who ?? { handle: null, display_name: null, photo_key: null, verification: null, pstatus: null, city: null }),
    messages: await decorate(env, user, page, plus, waiting), more: rows.length > PAGE,
    canSend: may.canSend, closed: may.closed, connected: may.connected, rel,
    // The other side's read time, so "Seen" can be shown on my last message. Never while my request waits.
    theirReadAt: c.request_by === me && c.request_state !== 'accepted' ? 0 : mine === 'a' ? c.b_read_at : c.a_read_at,
    readAt: mine === 'a' ? c.a_read_at : c.b_read_at,
    request: waiting ? 'from-them' : c.request_by === me && !!c.request_state && c.request_state !== 'accepted' ? 'from-me' : null,
    muted: !!pref?.muted, pinned: !!pref?.pinned_at, plus,
  };
}

async function markRead(db: D1Database, me: string, id: string, side?: 'a' | 'b') {
  const s = side ?? (await conversationFor(db, me, id)).mine;
  await db.prepare(`UPDATE conversations SET ${s}_read_at = ? WHERE id = ?`).bind(now(), id).run();
}
export async function markConversationRead(db: D1Database, me: string, id: string) {
  const { c, mine } = await conversationFor(db, me, id);
  if (!(c.request_state === 'pending' && c.request_by !== me)) await markRead(db, me, id, mine);
}

export async function sendDm(env: Env, user: SessionUser, id: string, raw: unknown, cid: unknown, replyTo?: unknown) {
  const db = env.DB, me = user.id, plus = await messagesPlus(db);
  const { c, other } = await conversationFor(db, me, id);
  const body = cleanBody(raw);
  if (!body) throw new HttpError(400, 'Write something first.');
  if (body.length > DM_MAX) throw new HttpError(400, `Keep it under ${DM_MAX} characters.`);
  const clientId = typeof cid === 'string' ? cid.slice(0, 40) : null;
  const out = async (m: MsgRow) => ({ message: (await decorate(env, user, [m], plus, false))[0]! });
  // The same tap sent twice (a retry after a lost answer) is one message, whatever changed since.
  const again = () => (clientId ? db.prepare('SELECT * FROM dm_messages WHERE sender_id = ? AND client_id = ?').bind(me, clientId).first<MsgRow>() : null);
  const prev = await again();
  if (prev) return out(prev);

  const may = await standing(env, user, c, other);
  if (!may.canSend) throw new HttpError(403, may.closed);
  // No fixed cooldown in private messages; this only stops floods.
  await limit(db, `dm:${me}`, 60, 60_000);
  if (may.first) {
    await limit(db, `dmreq:${me}`, REQUESTS_A_DAY, 86_400_000);
    // Two tabs can't both open the request: only the one that turns the empty state into "pending" goes on.
    const took = await db.prepare("UPDATE conversations SET request_by = ?1, request_state = 'pending' WHERE id = ?2 AND request_state IS NULL AND last_message_at IS NULL RETURNING id").bind(me, id).first();
    if (!took) throw new HttpError(403, 'Request sent. You can write more once they accept.');
  } else if (plus && c.request_state === 'pending' && c.request_by !== me) await answerRequest(env, user, id, true);
  else if (plus && c.request_state === 'declined' && may.connected) await db.prepare('UPDATE conversations SET request_state = NULL, request_by = NULL WHERE id = ?').bind(id).run();

  const reply = plus && Number(replyTo) > 0 && await db.prepare('SELECT 1 FROM dm_messages WHERE id = ? AND conversation_id = ? AND deleted_at IS NULL').bind(Number(replyTo), id).first() ? Number(replyTo) : null;
  const t = now();
  // A request whose words never arrived was never sent: the next try is the first one again.
  const undo = async () => { if (may.first) await db.prepare("UPDATE conversations SET request_by = NULL, request_state = NULL WHERE id = ? AND request_state = 'pending' AND last_message_at IS NULL").bind(id).run().catch(() => undefined); };
  const ins = await db.prepare(`INSERT OR IGNORE INTO dm_messages (conversation_id, sender_id, body, client_id, created_at${plus ? ', reply_to' : ''}) VALUES (?, ?, ?, ?, ?${plus ? ', ?' : ''}) RETURNING *`)
    .bind(...[id, me, body, clientId, t], ...(plus ? [reply] : [])).first<MsgRow>().catch(async (e) => { await undo(); throw e; });
  if (!ins) {
    const p = await again();
    if (p) return out(p);
    await undo();
    throw new HttpError(500, 'Couldn’t send. Try again.');
  }
  const side = me < other ? 'a' : 'b';
  await db.prepare(`UPDATE conversations SET last_message_at = ?, last_sender_id = ?, last_preview = ?, ${side}_read_at = ? WHERE id = ?`)
    .bind(t, me, body.slice(0, 200), t, id).run();
  await tellRoom(env, '/nudge', { uids: [other, me], event: { kind: 'dm', conversation: id } });
  await trackDaily(env, me, 'message_sent');
  return out(ins);
}

/** The answer to a message request. Accepting opens the conversation; declining says nothing to its sender. */
export async function answerRequest(env: Env, user: SessionUser, id: string, accept: boolean) {
  const db = env.DB, { c, other, mine } = await conversationFor(db, user.id, id);
  if (c.request_state !== 'pending' || c.request_by === user.id) throw new HttpError(409, 'This request was already answered.');
  if (accept && await isBlockedEitherWay(db, user.id, other)) throw new HttpError(403, 'You can’t message this member.');
  await db.prepare("UPDATE conversations SET request_state = ? WHERE id = ? AND request_state = 'pending'").bind(accept ? 'accepted' : 'declined', id).run();
  if (accept) { await markRead(db, user.id, id, mine); await tellRoom(env, '/nudge', { uids: [other], event: { kind: 'dm', conversation: id } }); }
  return { ok: true };
}

async function messageHere(db: D1Database, me: string, id: string, messageId: unknown) {
  const { c, other } = await conversationFor(db, me, id);
  const m = await db.prepare('SELECT * FROM dm_messages WHERE id = ? AND conversation_id = ? AND deleted_at IS NULL').bind(Number(messageId) || 0, id).first<MsgRow>();
  if (!m) throw new HttpError(404, 'Message not found.');
  return { c, other, m };
}
const needPlus = async (db: D1Database) => { if (!(await messagesPlus(db))) throw new HttpError(503, 'That isn’t available right now.'); };

/** One reaction per person per message; the same one again takes it back. */
export async function react(env: Env, user: SessionUser, id: string, messageId: unknown, emoji: unknown) {
  const db = env.DB; await needPlus(db);
  if (!isReaction(emoji)) throw new HttpError(400, 'Choose a reaction.');
  const { c, other, m } = await messageHere(db, user.id, id, messageId);
  if (c.request_state === 'pending' || !(await standing(env, user, c, other)).canSend) throw new HttpError(403, 'You can’t react here.');
  await limit(db, `dmre:${user.id}`, 60, 60_000);
  const had = await db.prepare('SELECT emoji FROM dm_reactions WHERE message_id = ? AND user_id = ?').bind(m.id, user.id).first<{ emoji: string }>();
  if (had?.emoji === emoji) await db.prepare('DELETE FROM dm_reactions WHERE message_id = ? AND user_id = ?').bind(m.id, user.id).run();
  else await db.prepare('INSERT INTO dm_reactions (message_id, user_id, emoji, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(message_id, user_id) DO UPDATE SET emoji = ?3, created_at = ?4').bind(m.id, user.id, emoji, now()).run();
  await tellRoom(env, '/nudge', { uids: [other, user.id], event: { kind: 'dm', conversation: id } });
  return { message: (await decorate(env, user, [m], true, false))[0]! };
}

/** Takes back my own message for both people. A message somebody reported keeps its words for moderation only. */
export async function unsend(env: Env, user: SessionUser, id: string, messageId: unknown) {
  const db = env.DB; await needPlus(db);
  const { c, other, m } = await messageHere(db, user.id, id, messageId);
  if (m.sender_id !== user.id) throw new HttpError(404, 'Message not found.');
  const t = now();
  await db.batch([
    db.prepare("UPDATE dm_messages SET deleted_at = ?1, body = CASE WHEN EXISTS (SELECT 1 FROM chat_reports r WHERE r.scope = 'dm' AND r.message_id = ?2) THEN body ELSE '' END WHERE id = ?2").bind(t, m.id),
    db.prepare('DELETE FROM dm_reactions WHERE message_id = ?').bind(m.id),
    db.prepare("UPDATE conversations SET last_preview = '' WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM dm_messages d WHERE d.conversation_id = ?1 AND d.id > ?2)").bind(c.id, m.id),
  ]);
  await tellRoom(env, '/nudge', { uids: [other, user.id], event: { kind: 'dm', conversation: id } });
  return { ok: true };
}

export type ThreadAction = 'pin' | 'unpin' | 'mute' | 'unmute' | 'archive' | 'unarchive' | 'clear' | 'unread';
const ACTIONS: ThreadAction[] = ['pin', 'unpin', 'mute', 'unmute', 'archive', 'unarchive', 'clear', 'unread'];
export const isThreadAction = (v: unknown): v is ThreadAction => ACTIONS.includes(v as ThreadAction);

/** A member's own view of a thread. Nothing here is told to anybody else. */
export async function arrange(env: Env, user: SessionUser, kind: 'dm' | 'grp', id: string, action: ThreadAction) {
  const db = env.DB, me = user.id, thread = kind + ':' + id;
  const { isGroupMember } = await import('./group-chat');
  const conv = kind === 'dm' ? await conversationFor(db, me, id) : null;
  if (kind === 'grp' && !(await isGroupMember(db, id, me))) throw new HttpError(404, 'Conversation not found.');
  if (action === 'unread') {
    // The read time goes to just before the last thing they wrote, so the badge counts it again.
    if (conv) {
      if (!conv.c.last_message_at || conv.c.last_sender_id === me) throw new HttpError(409, 'There’s nothing from them to mark unread.');
      await db.prepare(`UPDATE conversations SET ${conv.mine}_read_at = last_message_at - 1 WHERE id = ?`).bind(id).run();
    } else {
      const last = await db.prepare('SELECT sender_id, created_at FROM group_messages WHERE clan_id = ? ORDER BY id DESC LIMIT 1').bind(id).first<{ sender_id: string; created_at: number }>();
      if (!last || last.sender_id === me) throw new HttpError(409, 'There’s nothing new to mark unread.');
      await db.prepare('INSERT INTO group_reads (clan_id, user_id, read_at) VALUES (?1, ?2, ?3) ON CONFLICT(clan_id, user_id) DO UPDATE SET read_at = ?3').bind(id, me, last.created_at - 1).run();
    }
    return { ok: true };
  }
  await needPlus(db);
  if (action === 'clear' && kind === 'grp') throw new HttpError(400, 'A group’s conversation belongs to the group.');
  if (action === 'pin') {
    const n = await db.prepare('SELECT COUNT(*) AS n FROM chat_prefs WHERE user_id = ? AND pinned_at IS NOT NULL AND thread <> ?').bind(me, thread).first<{ n: number }>();
    if ((n?.n ?? 0) >= MAX_PINS) throw new HttpError(409, `You can pin up to ${MAX_PINS} conversations.`);
  }
  const t = now();
  const [col, val] = ({ pin: ['pinned_at', t], unpin: ['pinned_at', null], mute: ['muted', 1], unmute: ['muted', 0], archive: ['archived_at', t], unarchive: ['archived_at', null], clear: ['cleared_at', t] } as const)[action];
  await db.prepare(`INSERT INTO chat_prefs (user_id, thread, ${col}) VALUES (?1, ?2, ?3) ON CONFLICT(user_id, thread) DO UPDATE SET ${col} = ?3`).bind(me, thread, val).run();
  // Put away or deleted for me: it can't stay pinned or unread.
  if (action === 'archive' || action === 'clear') {
    await db.prepare('UPDATE chat_prefs SET pinned_at = NULL WHERE user_id = ? AND thread = ?').bind(me, thread).run();
    if (conv) await markConversationRead(db, me, id);
  }
  return { ok: true };
}

export async function takesRequests(db: D1Database, me: string): Promise<boolean> {
  return (await messagesPlus(db)) && !(await prefOf(db, me, 'requests'))?.muted;
}
export async function setTakesRequests(db: D1Database, me: string, on: boolean) {
  await needPlus(db);
  await db.prepare("INSERT INTO chat_prefs (user_id, thread, muted) VALUES (?1, 'requests', ?2) ON CONFLICT(user_id, thread) DO UPDATE SET muted = ?2").bind(me, on ? 0 : 1).run();
  return { ok: true };
}

/** The other member of one of my conversations (for the things that need a person: a Session invite, my sounds). */
export async function mayWrite(env: Env, user: SessionUser, id: string) {
  const { c, other } = await conversationFor(env.DB, user.id, id), s = await standing(env, user, c, other);
  if (!s.canSend) throw new HttpError(403, s.closed);
}
export async function partnerOf(db: D1Database, me: string, id: string): Promise<string> { return (await conversationFor(db, me, id)).other; }

export async function reportDm(db: D1Database, me: string, messageId: number, reason: unknown) {
  if (!['spam', 'promo', 'harassment', 'hate', 'other'].includes(reason as string)) throw new HttpError(400, 'Choose a reason.');
  const m = await db.prepare('SELECT d.id, d.sender_id, c.a_id, c.b_id FROM dm_messages d JOIN conversations c ON c.id = d.conversation_id WHERE d.id = ?')
    .bind(messageId).first<{ id: number; sender_id: string; a_id: string; b_id: string }>();
  if (!m || (m.a_id !== me && m.b_id !== me) || m.sender_id === me) throw new HttpError(404, 'Message not found.');
  await db.prepare('INSERT OR IGNORE INTO chat_reports (id, scope, message_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(randomId(), 'dm', messageId, me, reason, now()).run();
  await audit(db, me, 'dm.reported', { messageId });
  return { ok: true };
}

// ---------- notifications ----------
// One system for every feature: src/server/notify.ts. Import from there (it imports this file's author helpers).

/** The numbers on Messages, Notifications and Connections. Real counts only. Muted, archived and requested never count as unread. */
export async function unreadSummary(db: D1Database, me: string) {
  const plus = await messagesPlus(db);
  const r = await db.prepare(`SELECT
      (SELECT COUNT(*) FROM conversations c ${plus ? PREFS : ''} WHERE ${MINE} AND ${UNREAD}${plus ? ` AND ${NOT_REQUEST} AND ${KEPT} AND NOT COALESCE(${ARCHIVED}, 0) AND NOT COALESCE(f.muted, 0)` : ''}) AS dm,
      ${plus ? `(SELECT COUNT(*) FROM conversations c ${PREFS} WHERE ${MINE} AND ${IS_REQUEST} AND ${KEPT})` : '0'} AS mreqs,
      (SELECT COUNT(*) FROM connections x WHERE x.addressee_id = ?1 AND x.status = 'pending'
         AND NOT EXISTS (SELECT 1 FROM blocks k WHERE k.blocker_id = ?1 AND k.blocked_id = x.requester_id)) AS reqs`).bind(me).first<{ dm: number; mreqs: number; reqs: number }>();
  return { dm: r?.dm ?? 0, messageRequests: r?.mreqs ?? 0, requests: r?.reqs ?? 0 };
}
