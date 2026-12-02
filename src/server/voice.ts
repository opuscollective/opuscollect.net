/**
 * Voice rooms (Bogo 2026-12-02): voice hosted on Opus, so a session never has to leave for Discord.
 * - Audio only, plus ONE shared screen at a time. A room holds up to VOICE_CAP people and closes when it is empty.
 * - The sound itself travels through Cloudflare Realtime (the SFU); Opus's Worker only introduces people to it.
 *   Off until REALTIME_SFU_APP_ID and REALTIME_SFU_APP_SECRET are set (`voiceOn`).
 * - Who is in a room right now lives in the room's Durable Object (voice-room.ts). This file is the row the rest of
 *   Opus reads (migration 0023, `voiceReady`): open or ended, how many people, which city's Live pin counts it.
 * - Public = listed, and on the map while someone is in it. Invite = by link only. Session = the room of an Opus
 *   session, for its host and accepted people.
 * Hosting and joining need a published profile, like everything else. Real rows only.
 */
import { PLACE_BY_ID } from '@/data/places';
import { VOICE_CAP, cleanTitle } from '@/lib/voice';
import { getSession, seatFor } from './open-sessions';
import { mediaUrl } from './profiles';
import { limit } from './ratelimit';
import type { SessionUser } from './session';
import { HttpError, audit, now, randomId, str } from './util';

let ready: Promise<boolean> | null = null;
export function voiceReady(db: D1Database): Promise<boolean> {
  ready ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'voice_rooms'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}
/** The media service is connected. Without it a room can't carry sound, so none can be opened. */
export const voiceOn = (env: Env) => !!env.REALTIME_SFU_APP_ID && !!env.REALTIME_SFU_APP_SECRET;
/** A room we haven't heard from for this long is not shown as live (its Durable Object reports every few minutes). */
export const VOICE_STALE_MS = 12 * 60_000;

export interface VoiceRoomView {
  id: string; href: string; title: string; visibility: 'public' | 'invite' | 'session'; status: 'live' | 'ended'; people: number; cap: number;
  sessionId: string | null; demoId: string | null; metroId: string | null; city: string; createdAt: number;
  host: { userId: string; handle: string; name: string; photo: string | null };
}
interface Row {
  id: string; host_user_id: string; title: string; visibility: VoiceRoomView['visibility']; session_id: string | null; demo_id: string | null; metro_id: string | null;
  status: 'live' | 'ended'; people: number; created_at: number; updated_at: number; handle: string; display_name: string; photo_key: string | null;
}
const SELECT = `SELECT v.*, p.handle, p.display_name, p.photo_key FROM voice_rooms v
  JOIN profiles p ON p.owner_user_id = v.host_user_id AND p.kind = 'musician' AND p.status = 'published'`;
const view = (r: Row): VoiceRoomView => ({
  id: r.id, href: '/voice/' + r.id, title: r.title, visibility: r.visibility, status: r.status, people: r.people, cap: VOICE_CAP,
  sessionId: r.session_id, demoId: r.demo_id, metroId: r.metro_id, city: r.metro_id ? PLACE_BY_ID.get(r.metro_id)?.name ?? '' : '', createdAt: r.created_at,
  host: { userId: r.host_user_id, handle: r.handle, name: r.display_name, photo: mediaUrl(r.photo_key) },
});

export async function getRoom(db: D1Database, id: string): Promise<VoiceRoomView | null> {
  if (!(await voiceReady(db))) return null;
  const r = await db.prepare(`${SELECT} WHERE v.id = ?`).bind(str(id, 40)).first<Row>();
  return r ? view(r) : null;
}

/** Public rooms with someone in them, busiest first. With a metro id, that city only. */
export async function liveRooms(db: D1Database, metroId: string | null = null, t = now(), max = 30): Promise<VoiceRoomView[]> {
  if (!(await voiceReady(db))) return [];
  const { results } = await db.prepare(`${SELECT} WHERE v.status = 'live' AND v.visibility = 'public' AND v.people > 0 AND v.updated_at > ?1
    AND (?2 IS NULL OR v.metro_id = ?2) ORDER BY v.people DESC, v.created_at DESC LIMIT ?3`).bind(t - VOICE_STALE_MS, metroId, max).all<Row>();
  return results.map(view);
}

/** The open room of a session, if its host has opened one. */
export async function roomOfSession(db: D1Database, sessionId: string): Promise<VoiceRoomView | null> {
  if (!(await voiceReady(db))) return null;
  const r = await db.prepare(`${SELECT} WHERE v.session_id = ? AND v.status = 'live' ORDER BY v.created_at DESC LIMIT 1`).bind(sessionId).first<Row>();
  return r ? view(r) : null;
}

/**
 * May this member be in the room? The host always. A session's room: the people accepted into that session.
 * Otherwise any published member the host hasn't blocked (and who hasn't blocked the host). An invite-only room
 * is protected by its unguessable address, like an unlisted link.
 */
export async function canJoin(db: D1Database, room: VoiceRoomView, userId: string): Promise<boolean> {
  if (userId === room.host.userId) return true;
  const me = await db.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first();
  if (!me) return false;
  const blocked = await db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ?1 AND blocked_id = ?2) OR (blocker_id = ?2 AND blocked_id = ?1)').bind(userId, room.host.userId).first();
  if (blocked) return false;
  if (room.visibility !== 'session') return true;
  const s = room.sessionId ? await getSession(db, room.sessionId) : null;
  return !!s && (await seatFor(db, s, userId)).role === 'accepted';
}

/**
 * Opens a room. `sessionId` makes it that session's room (host only). A member has one open room at a time:
 * asking again returns the one they have.
 */
export async function createRoom(env: Env, user: SessionUser, body: Record<string, unknown>) {
  const db = env.DB;
  if (!(await voiceReady(db)) || !voiceOn(env)) throw new HttpError(503, 'Voice opens here soon.');
  const me = await db.prepare("SELECT place_id FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first<{ place_id: string | null }>();
  if (!me) throw new HttpError(403, 'Publish your profile first, so people can see who you are.');
  const t = now();
  const sessionId = str(body.sessionId, 40) || null;
  let title = cleanTitle(body.title), visibility: VoiceRoomView['visibility'] = body.visibility === 'invite' ? 'invite' : 'public';
  if (sessionId) {
    const s = await getSession(db, sessionId, t);
    if (!s || s.host.userId !== user.id) throw new HttpError(403, 'Only the host can open this session’s room.');
    if (s.status !== 'open' || s.past) throw new HttpError(409, 'This session is closed.');
    const open = await roomOfSession(db, sessionId);
    if (open) return { id: open.id, href: open.href };
    title = cleanTitle(s.title); visibility = 'session';
  }
  if (title.length < 3) throw new HttpError(400, 'Name the room.', 'title');
  const mine = await db.prepare("SELECT id FROM voice_rooms WHERE host_user_id = ? AND status = 'live' AND updated_at > ? AND session_id IS NULL").bind(user.id, t - VOICE_STALE_MS).first<{ id: string }>();
  if (mine && !sessionId) return { id: mine.id, href: '/voice/' + mine.id, existing: true };
  await limit(db, `voice:${user.id}`, 12, 24 * 3_600_000);
  const place = me.place_id ? PLACE_BY_ID.get(me.place_id) : null;
  const id = randomId(9);
  await db.prepare(`INSERT INTO voice_rooms (id, host_user_id, title, visibility, session_id, demo_id, place_id, metro_id, status, people, peak, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'live', 0, 0, ?, ?)`)
    .bind(id, user.id, title, visibility, sessionId, str(body.demoId, 40) || null, place?.id ?? null, place?.metroId ?? null, t, t).run();
  await audit(db, user.id, 'voice.create', { id });
  return { id, href: '/voice/' + id };
}

/** A room's Durable Object: an instance of the chat class named voice:<id> (no new class to deploy; see chat-room.ts). */
export const voiceStub = (env: Env, id: string) => env.CHAT.get(env.CHAT.idFromName(`voice:${id}`));
