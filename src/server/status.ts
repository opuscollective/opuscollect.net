/**
 * Live status on cards (Bogo 2026-11-29). Three real signals, nothing invented:
 * - Online: a published member who was here in the last five minutes. `readSession` refreshes `sessions.last_seen_at`
 *   on a page, a write or the shell's beat (src/scripts/presence-beat.ts), never on a page's timed API reads.
 *   A member can turn it off; then they are never listed, whatever they are doing. Offline shows nothing at all.
 * - Note: an optional short line a member sets ("Looking for R&B vocalists"). It clears itself after a day.
 * - Open now / Closed: a studio's own weekly hours and closed days, in the studio's time zone. No hours set = nothing.
 * - Creating now (Opus Presence, src/server/presence.ts): the public Session a member is in right now. A member can
 *   hide it (`quiet`); then no profile, card or count shows what they are doing. Members only (the API drops it for visitors).
 *
 * The opt-out list and the notes live in ONE KV document (`status:v1`), so a directory of any size costs one read and
 * no database change. Writes are rare (a member changing their own status). If this ever sees heavy use, two writes
 * landing together could drop one; that is the moment to move it to a table (ask Bogo first: a migration).
 */
import { partsIn } from '../lib/booking-time.ts';
import type { LiveMark } from './presence.ts';
import { HttpError } from './util.ts';
import { isAudience, maySeeActivity, type Audience } from '../lib/session-room.ts';

export const NOTE_MAX = 40;
const NOTE_TTL = 24 * 60 * 60 * 1000;
const ONLINE_MS = 5 * 60 * 1000;
const KEY = 'status:v1';

/** `quiet` = Session activity shown to nobody; `conn` = to connections only; in neither = everyone on Opus. */
interface Doc { off: string[]; quiet: string[]; conn: string[]; notes: Record<string, { t: string; at: number }> }
export interface LiveStatus { online: string[]; notes: Record<string, string>; open: Record<string, boolean>; /** Before it is cut down for a viewer (presence.ts `marksFor`): never sent as it is. */ creating: Record<string, LiveMark> }

/**
 * The settings, with each member's own Invisible switch (member_presence, 0051) laid over the shared document.
 * `strict` is for saving: a document that could not be read must never be written back empty.
 */
async function readDoc(env: Env, strict = false): Promise<Doc & { unsure?: boolean }> {
  let unsure = false;
  const [raw, own] = await Promise.all([
    Promise.resolve(env.WAITLIST?.get(KEY)).then((r) => JSON.parse(r ?? '{}') as Partial<Doc>).catch((e) => { if (strict) throw e; unsure = true; return {} as Partial<Doc>; }),
    env.DB.prepare('SELECT user_id AS u, invisible AS i FROM member_presence WHERE invisible IS NOT NULL').all<{ u: string; i: number }>().then((r) => r.results)
      .catch((e) => { if (!/no such table/.test(String(e))) { if (strict) throw e; unsure = true; } return []; }),
  ]);
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const off = new Set(ids(raw.off));
  for (const r of own) if (r.i) off.add(r.u); else off.delete(r.u);
  return { off: [...off], quiet: ids(raw.quiet), conn: ids(raw.conn), notes: raw.notes && typeof raw.notes === 'object' ? raw.notes : {}, unsure };
}
/** Invisible includes Sessions: nobody else is told about them, whatever the Session setting says. */
const hiddenIn = (d: Doc) => new Set([...d.quiet, ...d.off]);
const fresh = (n: { t: string; at: number } | undefined, t: number) => (n && typeof n.t === 'string' && t - n.at < NOTE_TTL ? n.t : '');

/** Whether a studio is open at `t`, from its weekly hours (minutes after local midnight) and closed days. */
export function openAt(rules: { weekday: number; start_min: number; end_min: number }[], closedDays: string[], tz: string, t: number): boolean {
  let p: ReturnType<typeof partsIn>;
  try { p = partsIn(t, tz); } catch { return false; }
  const day = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  if (closedDays.includes(day)) return false;
  const weekday = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(), min = p.h * 60 + p.min;
  return rules.some((r) => r.weekday === weekday && min >= r.start_min && min < r.end_min);
}

let memo: { at: number; v: LiveStatus } | null = null;
let offMemo = new Set<string>(), offUnsure = false;
/** The last look at who is invisible failed: whoever lists people must then say nothing about any of them. */
export const invisibleUnsure = (): boolean => offUnsure;
/**
 * User ids who turned "Show when I’m online" off (invisible). Server-side only, never sent to a browser: Online
 * (src/server/online.ts) uses it so an invisible member is listed nowhere, even while in a public Session.
 */
export async function invisibleUsers(env: Env, t = Date.now()): Promise<Set<string>> { await liveStatus(env, t); return offMemo; }

/**
 * What was remembered, minus whoever turned Invisible on since (on this Worker or any other): the members' own rows are
 * read each time, so going invisible holds from the next request and not from the next look.
 */
async function stillSeen(env: Env, v: LiveStatus): Promise<LiveStatus> {
  const rows = await env.DB.prepare("SELECT m.user_id AS u, p.id FROM member_presence m LEFT JOIN profiles p ON p.owner_user_id = m.user_id AND p.kind = 'musician' WHERE m.invisible = 1")
    .all<{ u: string; id: string | null }>().then((r) => r.results).catch((e) => (/no such table/.test(String(e)) ? [] : null));
  if (!rows) { offUnsure = true; return { ...v, online: [], notes: {}, creating: {} }; }
  offUnsure = false;
  const now = rows.filter((r) => !offMemo.has(r.u));
  if (!now.length) return v;
  const us = new Set(now.map((r) => r.u)), ids = new Set(now.map((r) => r.id));
  offMemo = new Set([...offMemo, ...us]);
  const keep = <T,>(o: Record<string, T>, ok: (x: T, id: string) => boolean) => Object.fromEntries(Object.entries(o).filter(([id, x]) => !ids.has(id) && ok(x, id)));
  const out = { ...v, online: v.online.filter((id) => !ids.has(id)), notes: keep(v.notes, () => true), creating: keep(v.creating, (x) => !us.has(x.u)) };
  if (memo) memo = { at: memo.at, v: out };
  return out;
}

/** Everything live, for every card at once. Remembered for 20 seconds per Worker so a busy page costs little. */
export async function liveStatus(env: Env, t = Date.now()): Promise<LiveStatus> {
  if (memo && t - memo.at < 20_000) return stillSeen(env, memo.v);
  const [doc, on, hours, closed] = await Promise.all([
    readDoc(env),
    env.DB.prepare(`SELECT DISTINCT p.id, p.owner_user_id AS u FROM sessions s JOIN profiles p ON p.owner_user_id = s.user_id
      WHERE s.last_seen_at > ?1 AND s.expires_at > ?2 AND p.kind = 'musician' AND p.status = 'published' LIMIT 2000`).bind(t - ONLINE_MS, t).all<{ id: string; u: string }>(),
    env.DB.prepare(`SELECT a.profile_id AS id, a.weekday, a.start_min, a.end_min, d.timezone FROM availability_rules a
      JOIN studio_details d ON d.profile_id = a.profile_id JOIN profiles p ON p.id = a.profile_id WHERE p.status = 'published' LIMIT 20000`)
      .all<{ id: string; weekday: number; start_min: number; end_min: number; timezone: string }>().catch(() => ({ results: [] })),
    env.DB.prepare('SELECT profile_id AS id, day FROM availability_exceptions WHERE day >= ?1 AND day <= ?2 LIMIT 5000')
      .bind(new Date(t - 86_400_000).toISOString().slice(0, 10), new Date(t + 86_400_000).toISOString().slice(0, 10)).all<{ id: string; day: string }>().catch(() => ({ results: [] })),
  ]);
  const off = new Set(doc.off);
  offMemo = off; offUnsure = !!doc.unsure;
  const quiet = hiddenIn(doc), conn = new Set(doc.conn);
  const locked = await import('./discord-link.ts').then((m) => m.lockedRooms(env)).catch(() => new Set<string>());
  const creating = await import('./presence.ts').then((m) => m.liveMarks(env.DB, (u) => audienceOf_(quiet, conn, u), locked, t)).catch(() => ({}));
  const notes: Record<string, string> = {};
  for (const [id, n] of Object.entries(doc.notes)) { const text = fresh(n, t); if (text) notes[id] = text; }
  // Invisible hides the note too. If its owners can't be read, no note is shown.
  if (off.size && Object.keys(notes).length) {
    const owners = await env.DB.prepare('SELECT id, owner_user_id AS u FROM profiles WHERE id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(Object.keys(notes)))
      .all<{ id: string; u: string }>().then((r) => new Map(r.results.map((x) => [x.id, x.u]))).catch(() => new Map<string, string>());
    for (const id of Object.keys(notes)) { const u = owners.get(id); if (!u || off.has(u)) delete notes[id]; }
  }
  const byStudio = new Map<string, { tz: string; rules: { weekday: number; start_min: number; end_min: number }[] }>();
  for (const r of hours.results) (byStudio.get(r.id) ?? byStudio.set(r.id, { tz: r.timezone, rules: [] }).get(r.id)!).rules.push(r);
  const open: Record<string, boolean> = {};
  for (const [id, s] of byStudio) open[id] = openAt(s.rules, closed.results.filter((c) => c.id === id).map((c) => c.day), s.tz, t);
  // Who is invisible could not be read: nobody is said to be here, and the next caller looks again.
  if (doc.unsure) { memo = null; return { online: [], notes: {}, open, creating: {} }; }
  const v = { online: on.results.filter((r) => !off.has(r.u)).map((r) => r.id), notes, open, creating };
  memo = { at: t, v };
  return v;
}

const audienceOf_ = (quiet: Set<string>, conn: Set<string>, u: string): Audience => (quiet.has(u) ? 'none' : conn.has(u) ? 'connections' : 'all');
const audience = (doc: Doc, userId: string): Audience => (doc.quiet.includes(userId) ? 'none' : doc.conn.includes(userId) ? 'connections' : 'all');
const mine = (doc: Doc, userId: string, profileId: string | null, t: number) =>
  ({ note: profileId ? fresh(doc.notes[profileId], t) : '', showOnline: !doc.off.includes(userId), showActivity: !doc.quiet.includes(userId), activity: audience(doc, userId) });

/** The member's own settings: their note (if still fresh), whether they show as online, whether their Session activity shows. */
export async function myStatus(env: Env, userId: string, profileId: string | null, t = Date.now()) {
  return mine(await readDoc(env), userId, profileId, t);
}

/** Has this member hidden their activity? (Presence is then never shown to anyone else.) */
export async function activityHidden(env: Env, userId: string): Promise<boolean> {
  return hiddenIn(await readDoc(env)).has(userId);
}
/**
 * For lists of a Session's people shown to someone outside it (face piles, the call list, "In this Session"): only
 * members whose setting is Everyone are drawn. Counts stay; nobody hidden is named or pictured. Most restrictive wins.
 */
export async function activityOpen(env: Env): Promise<(userId: string) => boolean> {
  const d = await readDoc(env, true).catch(() => null);
  if (!d) return () => false;
  const q = hiddenIn(d), c = new Set(d.conn);
  return (u) => !q.has(u) && !c.has(u);
}
/** Is this member invisible, read now and not from memory? What can't be read counts as yes. */
export async function isInvisible(env: Env, userId: string): Promise<boolean> {
  return readDoc(env, true).then((d) => d.off.includes(userId)).catch(() => true);
}
/** May a member's connections be told they are in a Session? For telling people, so anything that can't be read means no. */
export async function activityTold(env: Env, userId: string): Promise<boolean> {
  const d = await readDoc(env, true).catch(() => null);
  return !!d && !hiddenIn(d).has(userId);
}
/** May `viewerId` see that `ownerId` is in a Session? The member's own setting: everyone, connections only, nobody. */
export async function mayViewActivity(env: Env, ownerId: string, viewerId: string | null): Promise<boolean> {
  if (!viewerId) return false;
  if (viewerId === ownerId) return true;
  const d = await readDoc(env);
  const aud = d.off.includes(ownerId) ? 'none' : audience(d, ownerId);
  if (aud !== 'connections') return aud === 'all';
  const c = await env.DB.prepare("SELECT 1 FROM connections WHERE status = 'accepted' AND ((requester_id = ?1 AND addressee_id = ?2) OR (requester_id = ?2 AND addressee_id = ?1))").bind(ownerId, viewerId).first().catch(() => null);
  return maySeeActivity(aud, false, !!c);
}

/** Save the member's note and/or their online switch. Old notes are swept out on every save. */
export async function saveStatus(env: Env, userId: string, profileId: string | null, body: { note?: unknown; showOnline?: unknown; showActivity?: unknown; activity?: unknown }, t = Date.now()) {
  const doc = await readDoc(env, true).catch(() => { throw new HttpError(503, 'That didn’t save. Try again.'); });
  if (typeof body.showOnline === 'boolean') doc.off = body.showOnline ? doc.off.filter((u) => u !== userId) : [...new Set([...doc.off, userId])];
  if (typeof body.showActivity === 'boolean') doc.quiet = body.showActivity ? doc.quiet.filter((u) => u !== userId) : [...new Set([...doc.quiet, userId])];
  if (isAudience(body.activity)) {
    doc.quiet = doc.quiet.filter((u) => u !== userId); doc.conn = doc.conn.filter((u) => u !== userId);
    if (body.activity === 'none') doc.quiet.push(userId); else if (body.activity === 'connections') doc.conn.push(userId);
  }
  if (typeof body.note === 'string' && profileId) {
    const text = body.note.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
    if (text) doc.notes[profileId] = { t: text, at: t }; else delete doc.notes[profileId];
  }
  for (const [id, n] of Object.entries(doc.notes)) if (!fresh(n, t)) delete doc.notes[id];
  let own = false; // their switch is saved in their own row; before 0051 the shared document alone carries it
  if (typeof body.showOnline === 'boolean') {
    const i = body.showOnline ? 0 : 1;
    own = await env.DB.prepare('INSERT INTO member_presence (user_id, invisible, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id) DO UPDATE SET invisible = excluded.invisible, updated_at = excluded.updated_at').bind(userId, i, t).run()
      .then(() => true).catch((e) => { if (!/no such table/.test(String(e))) throw e; return false; });
  }
  memo = null;
  // Once the row holds the switch, a busy shared document must not report a saved switch as failed.
  const onlySwitch = own && body.note === undefined && body.showActivity === undefined && body.activity === undefined;
  await env.WAITLIST.put(KEY, JSON.stringify(doc)).catch((e) => { if (!onlySwitch) throw e; });
  memo = null;
  return mine(doc, userId, profileId, t);
}
