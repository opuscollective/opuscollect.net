/**
 * Where a Session's Discord room is written down (Bogo 2026-12-28: "Avoid multiple competing sources of truth").
 *
 * One row per Session in `session_rooms` (migration 0056). Every change is made from the newest copy and only lands
 * if nobody changed it meanwhile, so the listener, the timer and a host pressing a button cannot undo each other.
 * The database refuses a second open Session on one channel, so an event Discord repeats changes nothing.
 *
 * On a database without the table, and for rooms made before it, the note is the KV key `dc:room:<session>` as
 * before; the first change to such a room moves it here.
 */
import type { Room } from './discord-link';
import { hasTable } from './schema';
import { now } from './util';
import { AWAY_MS } from '@/lib/session-sync';

export const sharedReady = (db: D1Database) => hasTable(db, 'session_people');
const KEY = 'dc:room:';
const live = (r: Room) => (r.locked || r.priv ? 1 : 0);
const kvPut = (env: Env, id: string, r: Room) => env.WAITLIST.put(KEY + id, JSON.stringify(r), { metadata: { channel: r.channel, until: r.until, ...(r.from ? { from: r.from } : {}), ...(live(r) ? { locked: 1 } : {}) } });
const kvGet = (env: Env, id: string) => env.WAITLIST.get<Room>(KEY + id, 'json').catch(() => null);

export async function readRoom(env: Env, id: string): Promise<Room | null> {
  if (!id) return null;
  if (!(await sharedReady(env.DB))) return kvGet(env, id);
  const row = await env.DB.prepare('SELECT data, closed_at FROM session_rooms WHERE session_id = ?').bind(id).first<{ data: string; closed_at: number | null }>();
  if (row) return row.closed_at == null ? (JSON.parse(row.data) as Room) : null;
  return kvGet(env, id);
}

/** A new room. False = this channel already is another open Session's (or this Session already has one). */
export async function addRoom(env: Env, guild: string, id: string, r: Room): Promise<boolean> {
  if (!(await sharedReady(env.DB))) { await kvPut(env, id, r); return true; }
  const t = now();
  const w = await env.DB.prepare(`INSERT INTO session_rooms (session_id, guild_id, channel_id, origin, data, until_at, from_at, locked, created_at, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9) ON CONFLICT DO NOTHING`)
    .bind(id, guild, r.channel, r.own === false ? 'discord' : 'opus', JSON.stringify(r), r.until, r.from ?? null, live(r), t).run();
  return w.meta.changes > 0;
}

/** Change a room's note from its newest copy. Null = there is no such room (any more). */
export async function changeRoom(env: Env, guild: string, id: string, change: (r: Room) => Partial<Room>): Promise<Room | null> {
  if (!(await sharedReady(env.DB))) {
    const r = await kvGet(env, id);
    if (!r) return null;
    const next = { ...r, ...change(r) };
    await kvPut(env, id, next);
    return next;
  }
  for (let i = 0; i < 6; i++) {
    const row = await env.DB.prepare('SELECT data, rev, closed_at FROM session_rooms WHERE session_id = ?').bind(id).first<{ data: string; rev: number; closed_at: number | null }>();
    if (!row) {
      const old = await kvGet(env, id);
      if (!old || !(await addRoom(env, guild, id, old))) { if (!old) return null; continue; }
      await env.WAITLIST.delete(KEY + id).catch(() => undefined);
      continue;
    }
    if (row.closed_at != null) return null;
    const r = JSON.parse(row.data) as Room, next = { ...r, ...change(r) };
    const w = await env.DB.prepare(`UPDATE session_rooms SET channel_id = ?1, data = ?2, until_at = ?3, from_at = ?4, locked = ?5, rev = rev + 1, updated_at = ?6
        WHERE session_id = ?7 AND rev = ?8 AND closed_at IS NULL`)
      .bind(next.channel, JSON.stringify(next), next.until, next.from ?? null, live(next), now(), id, row.rev).run();
    if (w.meta.changes) return next;
  }
  throw new Error('room ' + id + ' kept changing');
}

/** The room is over. Its row stays, closed, without anyone's Discord id in it. */
export async function dropRoom(env: Env, id: string): Promise<void> {
  if (await sharedReady(env.DB)) await env.DB.batch([
    env.DB.prepare("UPDATE session_rooms SET closed_at = ?1, updated_at = ?1, rev = rev + 1, data = json_object('channel', channel_id, 'until', until_at) WHERE session_id = ?2 AND closed_at IS NULL").bind(now(), id),
    env.DB.prepare('UPDATE session_people SET left_at = ?1, last_at = ?1 WHERE session_id = ?2 AND left_at IS NULL').bind(now(), id),
  ]);
  await env.WAITLIST.delete(KEY + id).catch(() => undefined);
}

/** The rooms written in KV before the table existed, brought into it. Once (session-sync.ts `fillLinks`). */
export async function moveRooms(env: Env, guild: string): Promise<void> {
  const { keys } = await env.WAITLIST.list({ prefix: KEY, limit: 500 });
  for (const k of keys) { const id = k.name.slice(KEY.length), r = await kvGet(env, id); if (r && (await addRoom(env, guild, id, r))) await env.WAITLIST.delete(k.name); }
}

export interface OpenRoom { id: string; channel: string; until: number; from: number | null; locked: boolean; own: boolean }
/** Every open room. */
export async function openRooms(env: Env): Promise<OpenRoom[]> {
  const { keys } = await env.WAITLIST.list<{ channel?: string; until?: number; from?: number; locked?: number }>({ prefix: KEY, limit: 200 }).catch(() => ({ keys: [] as { name: string; metadata?: { channel?: string; until?: number; from?: number; locked?: number } }[] }));
  const old = keys.map((k) => ({ id: k.name.slice(KEY.length), channel: k.metadata?.channel ?? '', until: k.metadata?.until ?? 0, from: k.metadata?.from ?? null, locked: !!k.metadata?.locked, own: true }));
  if (!(await sharedReady(env.DB))) return old;
  const { results } = await env.DB.prepare('SELECT session_id AS id, channel_id AS channel, until_at AS until, from_at AS "from", locked, origin FROM session_rooms WHERE closed_at IS NULL ORDER BY until_at LIMIT 500')
    .all<{ id: string; channel: string; until: number; from: number | null; locked: number; origin: string }>();
  const out = results.map((r) => ({ id: r.id, channel: r.channel, until: r.until, from: r.from, locked: !!r.locked, own: r.origin === 'opus' }));
  const have = new Set(out.map((r) => r.id));
  return [...out, ...old.filter((r) => !have.has(r.id))];
}

/**
 * How many places next to the host's are taken in Session `s`, as SQL. Accepted people hold theirs from the yes until
 * they have been out of the call for a while; whoever walked in from Discord holds one while they are there.
 */
export const takenSql = (shared: boolean) => {
  const joined = "SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted'";
  if (!shared) return `(${joined})`;
  const T = "CAST(strftime('%s', 'now') AS INTEGER) * 1000";
  return `(CASE WHEN COALESCE(s.end_at, s.start_at + 14400000) < ${T} THEN (${joined}) ELSE (${joined}
      AND NOT (EXISTS (SELECT 1 FROM session_people a WHERE a.session_id = s.id AND a.user_id = j.user_id AND a.left_at < ${T} - ${AWAY_MS})
        AND NOT EXISTS (SELECT 1 FROM session_people a WHERE a.session_id = s.id AND a.user_id = j.user_id AND a.left_at IS NULL)))
    + (SELECT COUNT(*) FROM session_people g WHERE g.session_id = s.id AND g.left_at IS NULL AND (g.user_id IS NULL OR (g.user_id != s.host_user_id
        AND NOT EXISTS (SELECT 1 FROM open_session_joins k WHERE k.session_id = s.id AND k.user_id = g.user_id AND k.status = 'accepted')))) END)`;
};
