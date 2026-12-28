/**
 * The people and Sessions that come from Discord, as Opus may show them (Bogo 2026-12-28: "Discord-only participants
 * should feel like legitimate participants, not placeholders", and no accounts or profiles made up for them).
 *
 * Someone with no Opus account is their Discord name and picture, inside a Session only: no page, no search result,
 * no link. Someone whose Discord is connected is always drawn as their Opus self and never by their Discord name,
 * and only where their own activity setting allows it; otherwise they are counted and not named.
 */
import { AWAY_MS } from '@/lib/session-sync';
import { channelUrl, getRoom, guildId, requireDiscord } from './discord-link';
import { mediaUrl } from './profiles';
import { sharedReady } from './rooms';
import { HttpError, now } from './util';

/** Someone's Discord picture, by an address that says nothing about them (src/pages/api/sessions/face/[face].ts). */
const faceUrl = (face: string | null, avatar: string | null, at: number | null) => (face && avatar ? `/api/sessions/face/${face}?v=${at ?? 0}` : null);

export interface InCall { discordId: string; /** What a client calls them (never the Discord id). */ key?: string; /** The Opus account connected to it now. */ userId: string | null; handle: string; name: string; photo: string | null; verified: boolean }
export interface CallsNow { in: Map<string, InCall[]>; /** Members who were in the call and have been gone a while. */ away: Map<string, Set<string>>; /** Sessions whose call has been seen at all. */ seen: Set<string> }

/** Who is in the calls of these Sessions, as last heard from Discord. The whole truth: the caller decides who may read it. */
export async function callsNow(db: D1Database, ids: string[], t = now()): Promise<CallsNow> {
  const out: CallsNow = { in: new Map(), away: new Map(), seen: new Set() };
  if (!ids.length || !(await sharedReady(db))) return out;
  const { results } = await db.prepare(`SELECT sp.session_id AS s, sp.discord_id AS d, sp.key, sp.left_at, l.user_id AS u, p.handle, p.display_name, p.photo_key, p.verification, dp.name, dp.avatar, dp.face, dp.updated_at AS faceAt
      FROM session_people sp LEFT JOIN discord_links l ON l.discord_id = sp.discord_id
      LEFT JOIN profiles p ON p.owner_user_id = l.user_id AND p.kind = 'musician' AND p.status = 'published'
      LEFT JOIN discord_people dp ON dp.discord_id = sp.discord_id
      WHERE sp.session_id IN (SELECT value FROM json_each(?1)) ORDER BY sp.first_at`).bind(JSON.stringify([...new Set(ids)]))
    .all<{ s: string; d: string; key: string; left_at: number | null; u: string | null; handle: string | null; display_name: string | null; photo_key: string | null; verification: string | null; name: string | null; avatar: string | null; face: string | null; faceAt: number | null }>();
  for (const r of results) {
    out.seen.add(r.s);
    if (r.left_at != null) { if (r.u && r.left_at < t - AWAY_MS) (out.away.get(r.s) ?? out.away.set(r.s, new Set()).get(r.s)!).add(r.u); continue; }
    const p: InCall = r.u ? { discordId: r.d, userId: r.u, handle: r.handle ?? '', name: r.display_name ?? '', photo: mediaUrl(r.photo_key), verified: r.verification === 'verified' }
      : { discordId: r.d, userId: null, handle: '', name: r.name || 'Someone on Discord', photo: faceUrl(r.face, r.avatar, r.faceAt), verified: false };
    p.key = r.key;
    (out.in.get(r.s) ?? out.in.set(r.s, []).get(r.s)!).push(p);
  }
  for (const [s, list] of out.in) for (const p of list) if (p.userId) out.away.get(s)?.delete(p.userId);
  return out;
}

export interface DiscordSession { id: string; title: string; hostId: string; capacity: number; startedAt: number; endedAt: number | null; locked: boolean; channel: string }
const DS = `SELECT d.id, d.title, d.host_discord_id AS hostId, d.capacity, d.started_at AS startedAt, d.ended_at AS endedAt, COALESCE(r.locked, 0) AS locked, COALESCE(r.channel_id, '') AS channel
  FROM discord_sessions d LEFT JOIN session_rooms r ON r.session_id = d.id`;
const tidy = (r: DiscordSession): DiscordSession => ({ ...r, locked: !!r.locked });

/** Live Sessions hosted by someone without an Opus account. */
export async function discordSessions(db: D1Database, max = 200): Promise<DiscordSession[]> {
  if (!(await sharedReady(db))) return [];
  return (await db.prepare(`${DS} WHERE d.ended_at IS NULL AND r.closed_at IS NULL AND r.session_id IS NOT NULL ORDER BY d.started_at DESC LIMIT ?`).bind(max).all<DiscordSession>()).results.map(tidy);
}
export async function discordSession(db: D1Database, id: string): Promise<DiscordSession | null> {
  if (!id || !(await sharedReady(db))) return null;
  const r = await db.prepare(`${DS} WHERE d.id = ?`).bind(id).first<DiscordSession>();
  return r ? tidy(r) : null;
}
/** The ones this member was in, from their own record (what they did before connecting included). */
export async function pastDiscordSessions(db: D1Database, userId: string, before: number, max: number): Promise<DiscordSession[]> {
  if (!(await sharedReady(db))) return [];
  return (await db.prepare(`${DS} WHERE d.ended_at IS NOT NULL AND d.started_at < ?2 AND EXISTS (SELECT 1 FROM session_people sp WHERE sp.session_id = d.id AND sp.user_id = ?1) ORDER BY d.started_at DESC LIMIT ?3`)
    .bind(userId, before, max).all<DiscordSession>()).results.map(tidy);
}
/** Everyone recorded in these Sessions, for the people who were in them. */
export async function everyoneIn(db: D1Database, ids: string[]): Promise<Map<string, InCall[]>> {
  const out = new Map<string, InCall[]>();
  if (!ids.length || !(await sharedReady(db))) return out;
  const { results } = await db.prepare(`SELECT sp.session_id AS s, sp.discord_id AS d, COALESCE(sp.user_id, l.user_id) AS u, p.handle, p.display_name, p.photo_key, p.verification, dp.name, dp.avatar, dp.face, dp.updated_at AS faceAt
      FROM session_people sp LEFT JOIN discord_links l ON l.discord_id = sp.discord_id
      LEFT JOIN profiles p ON p.owner_user_id = COALESCE(sp.user_id, l.user_id) AND p.kind = 'musician' AND p.status = 'published'
      LEFT JOIN discord_people dp ON dp.discord_id = sp.discord_id
      WHERE sp.session_id IN (SELECT value FROM json_each(?1)) ORDER BY sp.first_at`).bind(JSON.stringify([...new Set(ids)]))
    .all<{ s: string; d: string; u: string | null; handle: string | null; display_name: string | null; photo_key: string | null; verification: string | null; name: string | null; avatar: string | null; face: string | null; faceAt: number | null }>();
  const had = new Set<string>();
  for (const r of results) {
    if (r.u && (!r.handle || had.has(r.s + r.u))) continue;
    if (r.u) had.add(r.s + r.u);
    (out.get(r.s) ?? out.set(r.s, []).get(r.s)!).push(r.u ? { discordId: r.d, userId: r.u, handle: r.handle!, name: r.display_name!, photo: mediaUrl(r.photo_key), verified: r.verification === 'verified' }
      : { discordId: r.d, userId: null, handle: '', name: r.name || 'Someone on Discord', photo: faceUrl(r.face, r.avatar, r.faceAt), verified: false });
  }
  return out;
}

/** Where a member goes to join a Session that Discord holds and nobody on Opus hosts. Discord lets them in or doesn't. */
export async function enterDiscordSession(env: Env, userId: string, s: DiscordSession): Promise<{ url: string; app: string }> {
  if (s.endedAt != null || !(await getRoom(env, s.id))) throw new HttpError(409, 'This session is over.');
  await requireDiscord(env, userId);
  if (s.locked) throw new HttpError(409, 'This room is locked in Discord right now.');
  const n = (await callsNow(env.DB, [s.id])).in.get(s.id)?.length ?? 0;
  if (s.capacity && n >= s.capacity) throw new HttpError(409, 'This room is full.');
  return { url: channelUrl(env, s.channel), app: `discord://-/channels/${guildId(env)}/${s.channel}` };
}
