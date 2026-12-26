/**
 * Session requests between two creatives (Bogo 2026-12-14). A member asks another for a session at a published time
 * (or, "By inquiry", any time). The other person accepts, declines, proposes another time, messages, or cancels.
 * Accepting holds the time for BOTH people (session_holds, one batch, primary key = no double booking) and creates an
 * invite-only Session (open_sessions) so My sessions, the session page and Future show it; invite-only Sessions are
 * never in World, Discover or Presence. Activity goes through notify(); conversation through Messages. No payments.
 * Safe before migration 0046 reaches a database (`sessionRequestsReady`).
 */
import { SESSION_TYPE_KEYS, mayRequest, typeLabel } from '@/lib/availability';
import { cells, formatSlot, localDay, tzAbbr } from '@/lib/booking-time';
import { MAX_AHEAD_DAYS, MIN_LEAD_MS, actionsFor, expiryFor, isLapsed, nextRequest, stateFor, statusLabel, type RequestAction, type RequestRow, type RequestStatus, type RowState } from '@/lib/session-requests';
import type { FutureItem } from '@/lib/future';
import { mayOpen } from './identity';
import { getAvailability, slotsFor } from './availability';
import { isBlockedEitherWay, relationship } from './connections';
import { notify, settleNotice } from './notify';
import { limit } from './ratelimit';
import { hasTable } from './schema';
import { invitesReady, sessionsReady } from './open-sessions';
import { mediaUrl } from './profiles';
import { demoForRequest } from './demos';
import type { SessionUser } from './session';
import { HttpError, audit, now, randomId, str } from './util';

let ready: Promise<boolean> | null = null;
/** Migration 0046 (and the Sessions tables it builds on) are on this database. Remembered once true. */
export function sessionRequestsReady(db: D1Database): Promise<boolean> {
  ready ??= Promise.all([hasTable(db, 'session_requests'), hasTable(db, 'session_holds'), sessionsReady(db), invitesReady(db)]).then((r) => r.every(Boolean)).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}
const need = async (db: D1Database) => { if (!(await sessionRequestsReady(db))) throw new HttpError(503, 'Session requests aren’t available right now.'); };

interface Row extends RequestRow {
  id: string; type: string; mode: 'remote' | 'in_person'; minutes: number; timezone: string; place_id: string; location: string; details: string;
  ref_kind: '' | 'demo' | 'work'; ref_id: string; session_id: string | null; note: string; created_at: number; updated_at: number;
}

async function member(db: D1Database, userId: string) {
  const p = await db.prepare("SELECT id, display_name, handle, place_id FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first<{ id: string; display_name: string; handle: string; place_id: string | null }>();
  if (!p) throw new HttpError(403, 'Publish your profile first, so people can see who is asking.');
  return p;
}

/** Pending requests nobody answered in time (or whose start has passed) become `expired`. */
async function expireStale(db: D1Database, t: number) {
  await db.prepare("UPDATE session_requests SET status = 'expired', updated_at = ?1 WHERE status = 'pending' AND (start_at <= ?1 OR (expires_at IS NOT NULL AND expires_at <= ?1))").bind(t).run();
}

async function checkRef(db: D1Database, kind: string, id: string, a: string, b: string, user?: SessionUser): Promise<{ kind: '' | 'demo' | 'work'; id: string; title?: string }> {
  if (!kind || !id) return { kind: '', id: '' };
  if (kind === 'demo') {
    // The requester's own Demo, or one of the recipient's that the requester may hear (demoAccess). Referencing it grants nobody access to it.
    const ok = await db.prepare("SELECT title FROM demos WHERE id = ?1 AND status != 'removed' AND (owner_user_id = ?2 OR (owner_user_id = ?3 AND visibility = 'public'))").bind(id, a, b).first<{ title: string }>().catch(() => null);
    const theirs = !ok && user ? await demoForRequest(db, user, id, b).catch(() => null) : null;
    if (!ok && !theirs) throw new HttpError(400, 'That sound can’t be attached.', 'ref');
    return { kind: 'demo', id, title: ok?.title ?? theirs?.title };
  }
  if (kind === 'work') {
    const ok = await db.prepare("SELECT 1 AS ok FROM releases WHERE id = ?1 AND status = 'published' AND owner_user_id IN (?2, ?3)").bind(id, a, b).first().catch(() => null);
    if (!ok) throw new HttpError(400, 'That work can’t be attached.', 'ref');
    return { kind: 'work', id };
  }
  throw new HttpError(400, 'That can’t be attached.', 'ref');
}

/** POST /api/session-requests: { to: handle, type, mode, start (UTC ms), minutes, location?, details?, refKind?, refId? }. */
export async function createRequest(env: Env, user: SessionUser, body: Record<string, unknown>) {
  const db = env.DB;
  await need(db);
  await member(db, user.id);
  const handle = str(body.to, 60).replace(/^@/, '').toLowerCase();
  const owner = await db.prepare("SELECT owner_user_id AS id, display_name, place_id FROM profiles WHERE handle = ? AND kind = 'musician' AND status = 'published'").bind(handle).first<{ id: string; display_name: string; place_id: string | null }>();
  if (!owner || owner.id === user.id) throw new HttpError(404, 'That member isn’t taking requests.');
  if (await isBlockedEitherWay(db, user.id, owner.id)) throw new HttpError(404, 'That member isn’t taking requests.');
  // Hours kept from this person are not answered for either: the same words as for someone who takes no requests.
  if (!(await mayOpen(env, owner.id, user.id, 'availability'))) throw new HttpError(403, 'They aren’t taking session requests right now.');
  const a = await getAvailability(env, owner.id);
  const rel = await relationship(db, user.id, owner.id);
  const may = a.status === 'off' ? null : mayRequest(a.status, { isConnection: rel.state === 'connected' });
  if (!may) throw new HttpError(403, a.status === 'connections' ? 'Only their connections can ask for a session.' : 'They aren’t taking session requests right now.');
  const type = str(body.type, 20);
  if (!SESSION_TYPE_KEYS.includes(type) || !a.types.includes(type)) throw new HttpError(400, 'Choose one of the kinds of session they offer.', 'type');
  const mode = body.mode === 'in_person' ? 'in_person' : body.mode === 'remote' ? 'remote' : null;
  if (!mode || (mode === 'remote' && !a.remote) || (mode === 'in_person' && !a.inPerson)) throw new HttpError(400, 'Choose remote or in person, as they offer.', 'mode');
  const minutes = Math.round(Number(body.minutes));
  if (may === 'slots' ? !a.durations.includes(minutes) : !(minutes >= 30 && minutes <= 480 && minutes % 15 === 0)) throw new HttpError(400, 'Choose how long.', 'minutes');
  const start = Math.round(Number(body.start));
  const t = now();
  if (!Number.isFinite(start) || start < t + MIN_LEAD_MS) throw new HttpError(400, 'Choose a time that hasn’t passed yet.', 'start');
  if (start > t + MAX_AHEAD_DAYS * 86_400_000) throw new HttpError(400, 'Choose a time within the next six months.', 'start');
  if (may === 'slots') {
    // Checked against freshly computed free times, not what the page said a moment ago.
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: a.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(start));
    const free = await slotsFor(env, owner.id, user.id, a, minutes, day, 1, t);
    if (!free.some((d) => d.starts.includes(start))) throw new HttpError(409, 'That time is no longer free. Pick another.', 'start');
  }
  const details = str(body.details, 1000), location = str(body.location, 200);
  const ref = await checkRef(db, str(body.refKind, 10), str(body.refId, 60), user.id, owner.id, user);
  await limit(db, `sreq:${user.id}`, 20, 24 * 3_600_000);
  await limit(db, `sreq:${user.id}:${owner.id}`, 5, 24 * 3_600_000);
  const dup = await db.prepare("SELECT 1 AS ok FROM session_requests WHERE from_user_id = ? AND to_user_id = ? AND status = 'pending' AND start_at = ?").bind(user.id, owner.id, start).first();
  if (dup) throw new HttpError(409, 'You’ve already asked for that time.');
  const id = randomId(9);
  const placeId = mode === 'in_person' ? a.placeId || owner.place_id || '' : '';
  await db.prepare(`INSERT INTO session_requests (id, from_user_id, to_user_id, type, mode, start_at, minutes, timezone, place_id, location, details, ref_kind, ref_id, status, proposed_by, expires_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`)
    .bind(id, user.id, owner.id, type, mode, start, minutes, a.tz, placeId, location, details, ref.kind, ref.id, user.id, expiryFor(t, start), t, t).run();
  // The title goes in the notification (and its email) only when the recipient may hear that Demo: their own, a
  // public one, or one the requester shared with them. A requester's "Only me" Demo stays "a Demo", as in refView.
  const seen = ref.kind === 'demo' ? await demoForRequest(db, { id: owner.id, emailVerified: true } as SessionUser, ref.id).catch(() => null) : null;
  const about = seen ? ` about “${seen.title.slice(0, 60)}”` : '';
  await notify(env, owner.id, 'sreq_new', user.id, id, { title: typeLabel(type).toLowerCase() + ' session' + about, href: '/sessions/requests' }, { mail: true });
  await audit(db, user.id, 'session_request.create', { id });
  return { id, status: 'pending' as const, href: '/sessions/requests' };
}

/** POST /api/session-requests/<id>: { action: accept | decline | propose | cancel, start?, minutes?, note? }. */
export async function actOnRequest(env: Env, user: SessionUser, id: string, body: { action?: unknown; start?: unknown; minutes?: unknown; note?: unknown }) {
  const db = env.DB;
  await need(db);
  const action = body.action as RequestAction;
  if (!['accept', 'decline', 'propose', 'cancel'].includes(action)) throw new HttpError(400, 'Choose what to do.');
  await limit(db, `sreq-act:${user.id}`, 60, 10 * 60_000);
  const t = now();
  await expireStale(db, t);
  const row = await db.prepare('SELECT * FROM session_requests WHERE id = ?').bind(str(id, 40)).first<Row>();
  // Someone who isn't one of the two gets the same answer as a request that doesn't exist.
  if (!row || (row.from_user_id !== user.id && row.to_user_id !== user.id)) throw new HttpError(404, 'That request isn’t here.');
  const other = row.from_user_id === user.id ? row.to_user_id : row.from_user_id;
  if (await isBlockedEitherWay(db, user.id, other) && action !== 'cancel') throw new HttpError(403, 'This request isn’t available.');
  const outcome = nextRequest(row, user.id, action, t);
  if (!outcome.ok) throw new HttpError(409, outcome.error);
  const note = str(body.note, 200);
  const href = '/sessions/requests';
  const kind = typeLabel(row.type).toLowerCase() + ' session';
  const wasAccepted = row.status === 'accepted';

  if (action === 'decline') {
    const r = await db.prepare("UPDATE session_requests SET status = 'declined', note = ?, updated_at = ? WHERE id = ? AND status = 'pending' AND proposed_by <> ?").bind(note, t, row.id, user.id).run();
    if (!r.meta.changes) throw new HttpError(409, 'This request just changed. Refresh to see it.');
    await settleNotice(db, user.id, 'sreq_new', row.id); await settleNotice(db, user.id, 'sreq_proposed', row.id);
    await notify(env, other, 'sreq_declined', user.id, row.id, { title: kind, href });
    return { ok: true, status: 'declined' as RequestStatus };
  }

  if (action === 'cancel') {
    const r = await db.prepare("UPDATE session_requests SET status = 'canceled', canceled_by = ?1, note = ?2, updated_at = ?3 WHERE id = ?4 AND status = ?5").bind(user.id, note, t, row.id, row.status).run();
    if (!r.meta.changes) throw new HttpError(409, 'This request just changed. Refresh to see it.');
    const stmts = [db.prepare('DELETE FROM session_holds WHERE request_id = ?').bind(row.id)];
    if (row.session_id) stmts.push(db.prepare("UPDATE open_sessions SET status = 'canceled', updated_at = ? WHERE id = ?").bind(t, row.session_id));
    await db.batch(stmts);
    await settleNotice(db, other, 'sreq_new', row.id); await settleNotice(db, other, 'sreq_proposed', row.id); await settleNotice(db, user.id, 'sreq_proposed', row.id);
    await notify(env, other, 'sreq_canceled', user.id, row.id, { title: kind, href: wasAccepted ? href : href });
    return { ok: true, status: 'canceled' as RequestStatus };
  }

  if (action === 'propose') {
    const start = Math.round(Number(body.start));
    if (!Number.isFinite(start) || start < t + MIN_LEAD_MS) throw new HttpError(400, 'Choose a time that hasn’t passed yet.', 'start');
    if (start > t + MAX_AHEAD_DAYS * 86_400_000) throw new HttpError(400, 'Choose a time within the next six months.', 'start');
    const minutes = body.minutes === undefined ? row.minutes : Math.round(Number(body.minutes));
    if (!(minutes >= 30 && minutes <= 480 && minutes % 15 === 0)) throw new HttpError(400, 'Choose how long.', 'minutes');
    // The person whose time it is may offer any time; the person asking may only choose from what is published.
    if (user.id === row.from_user_id) {
      const a = await getAvailability(env, row.to_user_id);
      const rel = await relationship(db, user.id, row.to_user_id);
      const may = a.status === 'off' ? null : mayRequest(a.status, { isConnection: rel.state === 'connected' });
      if (!may) throw new HttpError(403, 'They aren’t taking session requests right now.');
      if (may === 'slots') {
        if (!a.durations.includes(minutes)) throw new HttpError(400, 'Choose how long.', 'minutes');
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: a.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(start));
        const free = await slotsFor(env, row.to_user_id, user.id, a, minutes, day, 1, t);
        if (!free.some((d) => d.starts.includes(start))) throw new HttpError(409, 'That time is no longer free. Pick another.', 'start');
      }
    }
    const r = await db.prepare("UPDATE session_requests SET start_at = ?1, minutes = ?2, proposed_by = ?3, note = ?4, expires_at = ?5, updated_at = ?6 WHERE id = ?7 AND status = 'pending' AND proposed_by <> ?3")
      .bind(start, minutes, user.id, note, expiryFor(t, start), t, row.id).run();
    if (!r.meta.changes) throw new HttpError(409, 'This request just changed. Refresh to see it.');
    await settleNotice(db, user.id, 'sreq_new', row.id); await settleNotice(db, user.id, 'sreq_proposed', row.id);
    await notify(env, other, 'sreq_proposed', user.id, row.id, { title: kind, href }, { mail: true });
    return { ok: true, status: 'pending' as RequestStatus };
  }

  // accept: status, both people's holds and the invite-only Session in ONE batch. A taken cell fails the whole batch.
  const mine = await member(db, user.id).catch(() => null);
  if (!mine) throw new HttpError(403, 'Publish your profile first.');
  const [hostP, guestP] = await Promise.all([
    db.prepare("SELECT display_name, place_id FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(row.to_user_id).first<{ display_name: string; place_id: string | null }>(),
    db.prepare("SELECT display_name FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(row.from_user_id).first<{ display_name: string }>(),
  ]);
  const sid = randomId(9);
  const title = `${typeLabel(row.type)} session: ${(guestP?.display_name ?? 'Member').slice(0, 24)} and ${(hostP?.display_name ?? 'Member').slice(0, 24)}`.slice(0, 80);
  const placeId = row.mode === 'in_person' ? row.place_id || hostP?.place_id || '' : hostP?.place_id || '';
  const end = row.start_at + row.minutes * 60_000;
  const guard = "EXISTS (SELECT 1 FROM session_requests WHERE id = ?1 AND status = 'accepted' AND session_id = ?2)";
  const stmts = [
    db.prepare("UPDATE session_requests SET status = 'accepted', session_id = ?2, note = ?5, updated_at = ?3 WHERE id = ?1 AND status = 'pending' AND proposed_by <> ?4 AND start_at > ?3").bind(row.id, sid, t, user.id, note),
    db.prepare(`INSERT INTO open_sessions (id, host_user_id, title, note, looking_for, start_at, end_at, timezone, place_id, studio, address, spots, status, created_at, updated_at)
      SELECT ?2, ?3, ?4, ?5, '', ?6, ?7, ?8, ?9, '', ?10, 2, 'open', ?11, ?11 WHERE ${guard}`)
      .bind(row.id, sid, row.to_user_id, title, row.details.slice(0, 600), row.start_at, end, row.timezone, placeId, row.location, t),
    db.prepare(`UPDATE open_sessions SET remote = ?3, visibility = 'invite' WHERE id = ?2 AND ${guard}`).bind(row.id, sid, row.mode === 'remote' ? 1 : 0),
    db.prepare(`INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) SELECT ?2, ?3, 'accepted', ?4, ?4 WHERE ${guard}`).bind(row.id, sid, row.from_user_id, t),
  ];
  // "About" a Demo: the invite-only Session carries it (the session page's "Working on"). Grants no file access.
  if (row.ref_kind === 'demo' && row.ref_id) stmts.push(db.prepare(`INSERT OR IGNORE INTO demo_sessions (session_id, demo_id, created_at) SELECT ?2, ?3, ?4 WHERE ${guard} AND EXISTS (SELECT 1 FROM demos WHERE id = ?3)`).bind(row.id, sid, row.ref_id, t));
  for (const uid of [row.from_user_id, row.to_user_id]) for (const c of cells(row.start_at, row.minutes)) {
    stmts.push(db.prepare(`INSERT INTO session_holds (user_id, slot_start, request_id) SELECT ?3, ?4, ?1 WHERE ${guard}`).bind(row.id, sid, uid, c));
  }
  let res;
  try { res = await db.batch(stmts); } catch (e) {
    if (/UNIQUE|constraint/i.test(String((e as Error)?.message ?? e))) throw new HttpError(409, 'That time was just taken.');
    throw e;
  }
  if (!res[0]!.meta.changes) throw new HttpError(409, 'This request just changed. Refresh to see it.');
  await settleNotice(db, user.id, 'sreq_new', row.id); await settleNotice(db, user.id, 'sreq_proposed', row.id);
  await notify(env, other, 'sreq_accepted', user.id, row.id, { title: kind, href: '/sessions/' + sid });
  await audit(db, user.id, 'session_request.accept', { id: row.id });
  return { ok: true, status: 'accepted' as RequestStatus, sessionId: sid, href: '/sessions/' + sid };
}

export interface RequestItem {
  id: string;
  direction: 'incoming' | 'outgoing';
  other: { handle: string; name: string; photo: string | null };
  type: string; typeLabel: string; mode: 'remote' | 'in_person';
  startAt: number; minutes: number; when: string; zone: string; tz: string;
  location: string; details: string; note: string;
  ref: { kind: 'demo' | 'work'; id: string; title: string | null; href: string | null } | null;
  status: RequestStatus; statusLabel: string; state: RowState; proposedByMe: boolean;
  sessionId: string | null; actions: RequestAction[]; updatedAt: number;
}

/** The viewer's requests, grouped. Times are written in the viewer's zone when they have set one, else the request's. */
export async function listRequests(db: D1Database, userId: string, viewerTz?: string | null, t = now()) {
  const empty = { incoming: [] as RequestItem[], outgoing: [] as RequestItem[], confirmed: [] as RequestItem[], closed: [] as RequestItem[] };
  if (!(await sessionRequestsReady(db))) return empty;
  await expireStale(db, t);
  const { results } = await db.prepare(`SELECT r.*, p.handle AS o_handle, p.display_name AS o_name, p.photo_key AS o_photo FROM session_requests r
      LEFT JOIN profiles p ON p.owner_user_id = (CASE WHEN r.from_user_id = ?1 THEN r.to_user_id ELSE r.from_user_id END) AND p.kind = 'musician'
    WHERE (r.from_user_id = ?1 OR r.to_user_id = ?1) AND (r.status IN ('pending', 'accepted') OR r.updated_at > ?2)
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = ?1 AND b.blocked_id = (CASE WHEN r.from_user_id = ?1 THEN r.to_user_id ELSE r.from_user_id END))
    ORDER BY r.start_at LIMIT 200`).bind(userId, t - 30 * 86_400_000).all<Row & { o_handle: string | null; o_name: string | null; o_photo: string | null }>();
  const out = { ...empty };
  for (const r of results) {
    const tz = viewerTz || r.timezone;
    const st = stateFor(r, userId, t);
    const ref = await refView(db, r, userId);
    const item: RequestItem = {
      id: r.id, direction: r.to_user_id === userId ? 'incoming' : 'outgoing',
      other: { handle: r.o_handle ?? '', name: r.o_name ?? 'Someone on Opus', photo: mediaUrl(r.o_photo) },
      type: r.type, typeLabel: typeLabel(r.type), mode: r.mode, startAt: r.start_at, minutes: r.minutes,
      when: formatSlot(r.start_at, tz), zone: tzAbbr(r.start_at, tz), tz,
      location: r.location, details: r.details, note: r.note, ref,
      status: isLapsed(r, t) ? 'expired' : r.status, statusLabel: statusLabel(r, userId, t), state: st, proposedByMe: r.proposed_by === userId,
      sessionId: r.session_id, actions: actionsFor(r, userId, t), updatedAt: r.updated_at,
    };
    if (st === 'needs_you') out.incoming.push(item);
    else if (st === 'waiting') out.outgoing.push(item);
    else if (st === 'confirmed') out.confirmed.push(item);
    else out.closed.push(item);
  }
  out.closed.sort((a, b) => b.updatedAt - a.updatedAt);
  return out;
}

/** A referenced Demo's title is shown only to its own owner (a reference grants no access); a published work's title is public. */
async function refView(db: D1Database, r: Row, viewerId: string): Promise<RequestItem['ref']> {
  if (!r.ref_kind || !r.ref_id) return null;
  if (r.ref_kind === 'work') {
    const w = await db.prepare("SELECT title FROM releases WHERE id = ? AND status = 'published'").bind(r.ref_id).first<{ title: string }>().catch(() => null);
    return { kind: 'work', id: r.ref_id, title: w?.title ?? null, href: w ? '/r/' + r.ref_id : null };
  }
  const d = await db.prepare("SELECT title, owner_user_id, visibility FROM demos WHERE id = ? AND status != 'removed'").bind(r.ref_id).first<{ title: string; owner_user_id: string; visibility: string }>().catch(() => null);
  if (!d) return { kind: 'demo', id: r.ref_id, title: null, href: null };
  if (d.owner_user_id !== viewerId && d.visibility !== 'public') {
    // Someone who may hear it (a connection, a collaborator) still sees what it is about; anyone else sees "a Demo".
    const v = await db.prepare('SELECT id, email_verified_at FROM users WHERE id = ?').bind(viewerId).first<{ id: string; email_verified_at: number | null }>().catch(() => null);
    const got = v ? await demoForRequest(db, { id: v.id, emailVerified: !!v.email_verified_at } as SessionUser, r.ref_id).catch(() => null) : null;
    return { kind: 'demo', id: r.ref_id, title: got?.title ?? null, href: got?.href ?? null };
  }
  const got = await demoForRequest(db, { id: viewerId, emailVerified: true } as SessionUser, r.ref_id).catch(() => null);
  return { kind: 'demo', id: r.ref_id, title: d.title, href: got?.href ?? (d.owner_user_id === viewerId ? '/sounds/' + r.ref_id : null) };
}

/** The member's accepted and pending requests, as Future items (src/server/future.ts). Title and time only; details stay in the request. */
export async function requestFutureItems(db: D1Database, userId: string, t = now()): Promise<FutureItem[]> {
  if (!(await sessionRequestsReady(db))) return [];
  await expireStale(db, t).catch(() => undefined);
  const { results } = await db.prepare(`SELECT r.id, r.type, r.start_at, r.timezone, r.status, r.proposed_by, r.session_id, r.from_user_id, r.to_user_id, r.expires_at, p.display_name AS o_name
    FROM session_requests r LEFT JOIN profiles p ON p.owner_user_id = (CASE WHEN r.from_user_id = ?1 THEN r.to_user_id ELSE r.from_user_id END) AND p.kind = 'musician'
    WHERE (r.from_user_id = ?1 OR r.to_user_id = ?1) AND r.status IN ('pending', 'accepted') AND r.start_at > ?2 ORDER BY r.start_at LIMIT 50`)
    .bind(userId, t).all<RequestRow & { id: string; type: string; timezone: string; session_id: string | null; o_name: string | null }>();
  return results.map((r) => {
    const done = r.status === 'accepted';
    return {
      id: `sreq-${r.id}`, kind: 'session' as const, title: typeLabel(r.type) + ' session', detail: 'With ' + (r.o_name ?? 'a member'),
      when: `${formatSlot(r.start_at, r.timezone)} ${tzAbbr(r.start_at, r.timezone)}`, day: localDay(r.start_at, r.timezone), at: r.start_at,
      status: done ? 'Confirmed' : statusLabel(r, userId, t), tone: done ? 'role' as const : 'pending' as const,
      href: done && r.session_id ? '/sessions/' + r.session_id : '/sessions/requests',
    };
  });
}
