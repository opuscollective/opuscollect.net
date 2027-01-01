/**
 * Alerts about connections, and Do Not Disturb (Bogo 2027-01-01; migration 0058). Rules and words: src/lib/alerts.ts.
 *
 * One path decides who hears what, here on the server, before anything is sent: a browser is never told something and
 * asked to hide it. Who is told = the member's accepted connections (never followers), minus anyone blocked either way
 * or revoked, minus anyone who doesn't want it. What is in the moment (online, a Session, available) goes only to people
 * who are on Opus now and not in Do Not Disturb, and is never stored. What lasts goes into the one notification list.
 *
 * Invisible comes first: nothing that would say "this person is here" leaves while it is on, or while it can't be read.
 */
import { hiddenOwners } from './directory.ts';
import { activityTold, invisibleUnsure, invisibleUsers } from './status.ts';
import { hasOpenNotifications, hasTable } from './schema.ts';
import { mediaUrl } from './profiles.ts';
import { tellRoom } from './chat.ts';
import type { SessionUser } from './session.ts';
import { HttpError, now, str } from './util.ts';
import { ABSENCE_MS, ALERT_KINDS, COOLDOWN, OPEN_MS, cleanPrefs, isNow, wants, type AlertEvent, type AlertKind, type Prefs } from '../lib/alerts.ts';

const HERE_MS = 5 * 60_000;
/** At most this many people hear one thing. */
const REACH = 400;

/** Whether migration 0058 has reached this database. Without it nothing here is offered and nothing is sent. */
export const alertsReady = (db: D1Database): Promise<boolean> => hasTable(db, 'alert_prefs');

interface Who { name: string; handle: string; photo: string | null }
const whoIs = (db: D1Database, userId: string): Promise<Who | null> =>
  db.prepare("SELECT display_name AS name, handle, photo_key FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId)
    .first<{ name: string; handle: string; photo_key: string | null }>().then((r) => (r ? { name: r.name, handle: r.handle, photo: r.photo_key ? mediaUrl(r.photo_key) : null } : null));

/** May anyone be told this member is here? Their own row is read fresh, beside the shared list; unsure means no. */
async function hiddenNow(env: Env, userId: string, t: number): Promise<boolean> {
  try {
    const [list, own] = await Promise.all([invisibleUsers(env, t), env.DB.prepare('SELECT invisible FROM member_presence WHERE user_id = ?').bind(userId).first<{ invisible: number | null }>()]);
    return invisibleUnsure() || own?.invisible === 1 || (own?.invisible == null && list.has(userId));
  } catch (e) { console.error('alerts hidden', e); return true; }
}
const dndNow = (db: D1Database, userId: string, t: number): Promise<boolean> =>
  db.prepare('SELECT 1 FROM member_presence WHERE user_id = ? AND dnd_until > ?').bind(userId, t).first().then((r) => !!r);

/** The one claim: true for the first caller, false for every other until the quiet time has passed. */
async function claim(db: D1Database, userId: string, kind: string, wait: number, t: number): Promise<boolean> {
  const r = await db.prepare('INSERT INTO alert_told (user_id, kind, at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, kind) DO UPDATE SET at = excluded.at WHERE at <= ?4').bind(userId, kind, t, t - wait).run();
  return !!r.meta.changes;
}

/** The connections who hear this about `actorId`. */
async function hearers(env: Env, actorId: string, kind: AlertKind, t: number, except: ReadonlySet<string>): Promise<string[]> {
  const db = env.DB, soon = isNow(kind);
  const mutes = await hasTable(db, 'chat_prefs');
  const [hide, rows] = await Promise.all([
    hiddenOwners(env, actorId),
    // `kind` is one of ALERT_KINDS (a closed list), so it is safe as a column name.
    db.prepare(`SELECT c.u, mine.${kind} AS p, own.${kind} AS o
        ${mutes ? ", EXISTS (SELECT 1 FROM conversations d JOIN chat_prefs f ON f.thread = 'dm:' || d.id AND f.user_id = c.u AND f.muted = 1 WHERE (d.a_id = c.u AND d.b_id = ?1) OR (d.a_id = ?1 AND d.b_id = c.u)) AS muted" : ', 0 AS muted'}
      FROM (SELECT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END AS u FROM connections WHERE status = 'accepted' AND (requester_id = ?1 OR addressee_id = ?1)) c
      LEFT JOIN alert_prefs mine ON mine.user_id = c.u AND mine.about_id = ?1
      LEFT JOIN alert_prefs own ON own.user_id = c.u AND own.about_id = '*'
      ${soon ? `WHERE EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = c.u AND s.last_seen_at > ?2 AND s.expires_at > ?3)
        AND NOT EXISTS (SELECT 1 FROM member_presence m WHERE m.user_id = c.u AND m.dnd_until > ?3)` : ''} LIMIT 5000`)
      .bind(...(soon ? [actorId, t - HERE_MS, t] : [actorId])).all<{ u: string; p: number | null; o: number | null; muted: number }>().then((r) => r.results),
  ]);
  const b = (n: number | null) => (n == null ? null : !!n);
  return rows.filter((r) => r.u !== actorId && !hide.has(r.u) && !except.has(r.u)
    // Someone whose conversation is muted is heard from only where that was chosen for them by name.
    && (r.muted ? r.p === 1 : wants(kind, { [kind]: b(r.p) }, { [kind]: b(r.o) }))).map((r) => r.u).slice(0, REACH);
}

const send = (env: Env, uids: string[], e: AlertEvent) => tellRoom(env, '/nudge', { uids, event: { kind: 'alert', alert: e } });

export interface Told { /** What it is about, for the kinds that are kept. */ ref?: string; title?: string; href?: string; session?: AlertEvent['session']; /** Already told another way (invited). */ except?: string[] }
/** Tell the member's connections. Never throws and never delays what caused it: call it through `later`. */
export async function announce(env: Env, actorId: string, kind: AlertKind, d: Told = {}, t = now()): Promise<number> {
  try {
    const db = env.DB;
    if (!(await alertsReady(db))) return 0;
    const who = await whoIs(db, actorId);
    if (!who) return 0;
    // Every kind: what an invisible member makes can be found, but nobody is told they just made it.
    if (await hiddenNow(env, actorId, t)) return 0;
    if (isNow(kind)) {
      // Someone who asked not to be disturbed is not announced as someone to reach.
      if (kind !== 'session' && (await dndNow(db, actorId, t))) return 0;
      // "Session activity: Nobody" holds here as it does on every card.
      if (kind === 'session' && (!d.session || !(await activityTold(env, actorId)))) return 0;
    }
    // Claimed before looking for anyone: whoever asks second finds it said, whatever the first one found.
    if (!(await claim(db, actorId, kind, COOLDOWN[kind], t))) return 0;
    const uids = await hearers(env, actorId, kind, t, new Set(d.except ?? []));
    if (!uids.length) return 0;
    if (isNow(kind)) await send(env, uids, { id: crypto.randomUUID(), type: kind as 'online' | 'session' | 'available', who, ...(d.session ? { session: d.session } : {}) });
    else await keep(env, uids, kind, actorId, d, t);
    return uids.length;
  } catch (e) { console.error('announce', kind, e); return 0; }
}

/** Still there to be told about when the row is written: it may have been taken back a moment after it was published. */
const STANDS = {
  post: "EXISTS (SELECT 1 FROM posts x WHERE x.id = ?4 AND x.status = 'visible')", release: "EXISTS (SELECT 1 FROM releases x WHERE x.id = ?4 AND x.status = 'published')",
  scheduled: "EXISTS (SELECT 1 FROM open_sessions x WHERE x.id = ?4 AND x.status = 'open' AND x.visibility = 'public')",
};
/** The kept kinds, in one write however many people there are. `hearers` has already applied blocks. */
async function keep(env: Env, uids: string[], kind: AlertKind, actorId: string, d: Told, t: number) {
  const db = env.DB, k = 'conn_' + kind;
  if (!d.ref || !(await hasOpenNotifications(db))) return;
  await db.prepare(`INSERT INTO notifications (id, user_id, kind, actor_id, ref_id, data, created_at)
      SELECT lower(hex(randomblob(12))), j.value, ?2, ?3, ?4, ?5, ?6 FROM json_each(?1) j
      WHERE ${STANDS[kind as keyof typeof STANDS]} AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = j.value AND n.kind = ?2 AND n.ref_id = ?4)`)
    .bind(JSON.stringify(uids), k, actorId, d.ref, JSON.stringify({ title: d.title?.slice(0, 120), href: d.href }), t).run();
  await tellRoom(env, '/nudge', { uids, event: { kind: k } });
}

/** A personal invitation is also said in the moment, if they are not in Do Not Disturb. Its notification stands either way. */
export async function alertInvite(env: Env, toId: string, hostId: string, session: NonNullable<AlertEvent['session']>, t = now()) {
  try {
    const db = env.DB;
    if (!(await alertsReady(db)) || (await dndNow(db, toId, t))) return;
    if ((await hiddenOwners(env, hostId)).has(toId)) return;
    const who = await whoIs(db, hostId);
    if (who) await send(env, [toId], { id: crypto.randomUUID(), type: 'invite', who, session });
  } catch (e) { console.error('alertInvite', e); }
}

/**
 * The shell's beat: this member is here, and last touched Opus `idle` ago. Coming back after half an hour away is an
 * arrival; a reload, a lost connection, another tab or another device is not, because the last beat was minutes ago.
 * The first beat ever is not news (it would announce everyone on the day this ships). While invisible the time still
 * moves on, so switching Invisible off is never announced as an arrival. `quiet` only moves the time on.
 */
export async function arrive(env: Env, userId: string, idle: number, quiet = false, t = now()): Promise<void> {
  const db = env.DB;
  if (!(await alertsReady(db))) return;
  const before = await db.prepare('SELECT here_at, used_at FROM presence_here WHERE user_id = ?').bind(userId).first<{ here_at: number; used_at: number }>();
  const used = t - Math.max(0, Math.min(24 * 3_600_000, Number.isFinite(idle) ? idle : 0));
  await db.prepare('INSERT INTO presence_here (user_id, here_at, used_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id) DO UPDATE SET here_at = MAX(here_at, excluded.here_at), used_at = MAX(used_at, excluded.used_at)').bind(userId, t, used).run();
  if (!quiet && before && t - before.here_at >= ABSENCE_MS) await announce(env, userId, 'online', {}, t);
}

/** Do Not Disturb on (until they turn it off, or for so many minutes) or off. */
export async function setDnd(env: Env, user: SessionUser, on: boolean, t = now()): Promise<boolean> {
  if (!(await alertsReady(env.DB))) throw new HttpError(503, 'Do Not Disturb isn’t available right now.');
  await env.DB.prepare('INSERT INTO member_presence (user_id, dnd_until, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id) DO UPDATE SET dnd_until = excluded.dnd_until, updated_at = excluded.updated_at').bind(user.id, on ? t + OPEN_MS : null, t).run();
  return on;
}

const COLS = ALERT_KINDS.join(', ');
type PrefRow = Partial<Record<AlertKind, number | null>>;
const toPrefs = (r: PrefRow | null): Prefs => Object.fromEntries(ALERT_KINDS.map((k) => [k, r?.[k] == null ? null : !!r[k]]));
/** An accepted connection's user id from their handle; blocked or not connected reads the same as nobody. */
async function connection(env: Env, me: string, handle: string): Promise<{ id: string; name: string } | null> {
  const r = await env.DB.prepare(`SELECT p.owner_user_id AS id, p.display_name AS name FROM profiles p WHERE p.handle = ?2 AND p.kind = 'musician' AND p.status = 'published'
      AND EXISTS (SELECT 1 FROM connections c WHERE c.status = 'accepted' AND ((c.requester_id = ?1 AND c.addressee_id = p.owner_user_id) OR (c.addressee_id = ?1 AND c.requester_id = p.owner_user_id)))`)
    .bind(me, handle.toLowerCase()).first<{ id: string; name: string }>();
  return r && !(await hiddenOwners(env, me)).has(r.id) ? r : null;
}
/** What the member wants to hear: their defaults, and (with a handle) their choices about one connection. */
export async function alertPrefs(env: Env, user: SessionUser, handle = ''): Promise<{ own: Prefs; person: Prefs | null; name: string }> {
  const db = env.DB;
  if (!(await alertsReady(db))) throw new HttpError(503, 'Alerts aren’t available right now.');
  const c = handle ? await connection(env, user.id, handle) : null;
  if (handle && !c) throw new HttpError(404, 'You can choose alerts for your connections.');
  const row = (about: string) => db.prepare(`SELECT ${COLS} FROM alert_prefs WHERE user_id = ? AND about_id = ?`).bind(user.id, about).first<PrefRow>().then(toPrefs);
  const [own, person] = await Promise.all([row('*'), c ? row(c.id) : null]);
  return { own, person, name: c?.name ?? '' };
}
export async function savePrefs(env: Env, user: SessionUser, body: { about?: unknown; set?: unknown }, t = now()): Promise<void> {
  const db = env.DB, handle = str(body.about, 60);
  if (!(await alertsReady(db))) throw new HttpError(503, 'Alerts aren’t available right now.');
  const about = handle ? (await connection(env, user.id, handle))?.id : '*';
  if (!about) throw new HttpError(404, 'You can choose alerts for your connections.');
  const set = cleanPrefs(body.set, about === '*'), keys = Object.keys(set) as AlertKind[];
  if (!keys.length) throw new HttpError(400, 'Nothing to change.');
  await db.prepare(`INSERT INTO alert_prefs (user_id, about_id, ${keys.join(', ')}, updated_at) VALUES (?1, ?2, ${keys.map((_, i) => '?' + (i + 4)).join(', ')}, ?3)
      ON CONFLICT (user_id, about_id) DO UPDATE SET ${keys.map((k) => k + ' = excluded.' + k).join(', ')}, updated_at = excluded.updated_at`)
    .bind(user.id, about, t, ...keys.map((k) => (set[k] == null ? null : set[k] ? 1 : 0))).run();
}
/** Two people stop being connected, or one blocks the other: what each chose to hear about the other ends with it. */
export async function dropBetween(db: D1Database, a: string, b: string) {
  if (await alertsReady(db)) await db.prepare('DELETE FROM alert_prefs WHERE (user_id = ?1 AND about_id = ?2) OR (user_id = ?2 AND about_id = ?1)').bind(a, b).run().catch((e) => console.error('alerts between', e));
}
/** Account deletion: nothing they chose, and nothing chosen about them, is kept. */
export async function forgetAlerts(db: D1Database, userId: string) {
  if (!(await alertsReady(db))) return;
  await db.batch([db.prepare('DELETE FROM alert_prefs WHERE user_id = ?1 OR about_id = ?1').bind(userId), db.prepare('DELETE FROM presence_here WHERE user_id = ?').bind(userId), db.prepare('DELETE FROM alert_told WHERE user_id = ?').bind(userId)]).catch(() => undefined);
}
