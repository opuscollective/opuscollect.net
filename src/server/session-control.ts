/**
 * A host runs their room from Opus (Bogo 2026-12-25: "someone who has never understood how to manage a Discord server
 * [should] be able to run an entire creative session effortlessly through Opus").
 *
 * Rules that hold for every control here:
 *  - Who may do it is decided here, from the database, on every call: the Session's current host and nobody else.
 *    It follows the Opus account, so a phone can run a room whose call is on a computer.
 *  - Discord first, Opus second. A change is recorded only after Discord confirmed it, so a page never shows
 *    something that didn't happen. A refusal says what is wrong in plain words.
 *  - Changes made in Discord itself (someone renames, resizes or locks the channel, or removes it) are followed by
 *    `reconcile`, whenever the room is looked at and in the five-minute sweep.
 *  - The bot says four things in the room's own chat and nothing else (`roomNews`), without a ping, only in rooms Opus
 *    made, and rewrites its last line when the same thing changes again within a minute.
 */
import { sharedReady } from './rooms';
import { roomName } from '@/lib/discord-link';
import { ROOM_MAX, ROOM_MIN, andList, discordProblem, roomChanges, roomNews, waitWords, type RoomNews } from '@/lib/session-room';
import { runs, admitToRoom, askDiscord, botCheck, botUserId, closeRoom, errCode, getRoom, guildId, linkOn, myDiscord, keepBotIn, noLater, patchRoom, revokeDiscord, setVoiceMute, settleMute, voiceOf, voiceState, type CallPeople, type Later, type Room } from './discord-link';
import { nudgeRoom, tellGateway } from './gateway';
import { limit } from './ratelimit';
import { notify } from './notify';
import { isRevoked } from './revoke';
import { activityOpen } from './status';
import type { SessionUser } from './session';
import { HttpError, audit, now, str } from './util';

interface Mine { id: string; host_user_id: string; title: string; spots: number; status: string; start_at: number; end_at: number | null; remote: number; visibility: string | null; taken: number }
const LIVE_MS = 4 * 3_600_000;

/** The Session, if this member hosts it and it isn't over. Anyone else gets the answer for a Session that doesn't exist. */
async function hosted(env: Env, user: SessionUser, id: string): Promise<Mine> {
  const s = await env.DB.prepare(`SELECT s.id, s.host_user_id, s.title, s.spots, s.status, s.start_at, s.end_at, s.remote, s.visibility,
      (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted') AS taken FROM open_sessions s WHERE s.id = ?`).bind(str(id, 40)).first<Mine>();
  if (!s || s.host_user_id !== user.id) throw new HttpError(404, 'That session is not there.');
  if (s.status !== 'open' || (s.end_at ?? s.start_at + LIVE_MS) <= now()) throw new HttpError(409, 'This session is closed.');
  await limit(env.DB, `session-control:${user.id}`, 90, 10 * 60_000);
  return s;
}
const nameOf = async (env: Env, userId: string) => (await env.DB.prepare("SELECT display_name FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first<{ display_name: string }>())?.display_name ?? 'The host';

/** Discord said no. Says why, in words the host can use, and never pretends otherwise. */
async function refused(env: Env, r: Response | null, sessionId: string, needs: string, to: string): Promise<never> {
  const code = await errCode(r);
  console.error('session control', to, r?.status ?? 0, code ?? '');
  if (r && (r.status === 404 || code === 10003)) { await closeRoom(env, sessionId).catch(() => undefined); throw new HttpError(409, 'This room is no longer in Discord.'); }
  if (r?.status === 429) {
    const wait = Number(((await r.clone().json().catch(() => ({}))) as { retry_after?: number }).retry_after ?? r.headers.get('retry-after') ?? 0);
    throw new HttpError(429, to === 'rename' ? `Discord lets a room be renamed twice every ten minutes. Try again in ${waitWords(wait)}.` : `Discord is busy. Try again in ${waitWords(wait)}.`);
  }
  if (r && (r.status === 403 || code === 50013 || code === 50001)) {
    const missing = (await botCheck(env, true).catch(() => null))?.missing.map((m) => m.name) ?? [];
    throw new HttpError(502, `The Opus bot needs ${missing.includes(needs) || !missing.length ? needs : andList(missing)} in the Opus Discord to do that.`);
  }
  throw new HttpError(502, discordProblem(r?.status ?? 0, code));
}

/** Last line per room in this Worker: the same kind of change within a minute rewrites it instead of adding another. */
const said = new Map<string, { id: string; what: string; at: number }>();
/** The bot's quiet line in the room's own chat. Never fails the action it reports, and never pings anyone. */
export async function sayInRoom(env: Env, sessionId: string, who: string, n: RoomNews) {
  const room = await getRoom(env, sessionId);
  if (!room || room.own === false) return;
  const what = n.do === 'unlock' ? 'lock' : n.do, content = roomNews(who, n), last = said.get(sessionId);
  const body = { content, allowed_mentions: { parse: [] }, flags: 4096 };
  if (last && last.what === what && now() - last.at < 60_000) {
    const e = await askDiscord(env, 'PATCH', `/channels/${room.channel}/messages/${last.id}`, { content, allowed_mentions: { parse: [] } });
    if (e?.ok) { last.at = now(); return; }
  }
  const r = await askDiscord(env, 'POST', `/channels/${room.channel}/messages`, body);
  const id = r?.ok ? String(((await r.json().catch(() => ({}))) as { id?: string }).id ?? '') : '';
  if (/^\d{5,25}$/.test(id)) { said.set(sessionId, { id, what, at: now() }); if (said.size > 200) said.delete(said.keys().next().value!); }
}
const tell = (env: Env, user: SessionUser, id: string, n: RoomNews, later: Later) => later(nameOf(env, user.id).then((who) => sayInRoom(env, id, who, n)));
/** Open pages of this room ask again. */
export const refresh = (env: Env, sessionId: string, later: Later) => later(getRoom(env, sessionId).then((r) => (r ? nudgeRoom(env, r.channel) : undefined)));

/** After `setRoomLock` (discord-link.ts) has Discord's yes. */
export function lockSaid(env: Env, user: SessionUser, id: string, on: boolean, later: Later = noLater) { tell(env, user, id, on ? { do: 'lock' } : { do: 'unlock' }, later); refresh(env, id, later); }

export async function renameSession(env: Env, user: SessionUser, id: string, to: unknown, later: Later = noLater) {
  const s = await hosted(env, user, id), title = str(to, 80);
  if (title.length < 3) throw new HttpError(400, 'Use at least three letters.', 'title');
  if (title === s.title) return { ok: true as const, title };
  const room = s.remote && linkOn(env) ? await getRoom(env, s.id) : null, name = roomName(title);
  if (room && runs(room) && !room.plain && name !== roomName(s.title)) {
    const r = await askDiscord(env, 'PATCH', `/channels/${room.channel}`, { name }, 'Opus session renamed');
    if (!r?.ok) await refused(env, r, s.id, 'Manage Channels', 'rename');
    await tellGateway(env, guildId(env), room.channel, { name });
  }
  await env.DB.prepare('UPDATE open_sessions SET title = ?, updated_at = ? WHERE id = ? AND host_user_id = ?').bind(title, now(), s.id, user.id).run();
  later(audit(env.DB, user.id, 'open_session.rename', { id: s.id })); refresh(env, s.id, later);
  return { ok: true as const, title };
}

/** What the Session is for, in the host's own words. It lives on Opus alone; Discord has no place for it. */
export async function describeSession(env: Env, user: SessionUser, id: string, to: unknown, later: Later = noLater) {
  const s = await hosted(env, user, id), note = str(to, 600);
  await env.DB.prepare('UPDATE open_sessions SET note = ?, updated_at = ? WHERE id = ? AND host_user_id = ?').bind(note, now(), s.id, user.id).run();
  refresh(env, s.id, later);
  return { ok: true as const, note };
}

/** `people` counts everyone, the host included, exactly like Discord's own user limit. */
export async function resizeSession(env: Env, user: SessionUser, id: string, to: unknown, later: Later = noLater) {
  const s = await hosted(env, user, id), people = Math.round(Number(to));
  if (!(people >= ROOM_MIN && people <= ROOM_MAX)) throw new HttpError(400, `Choose ${ROOM_MIN} to ${ROOM_MAX} people.`, 'people');
  if (people < s.taken + 1) throw new HttpError(409, `${s.taken + 1} people are already in. Remove someone first.`, 'people');
  if (people === s.spots + 1) return { ok: true as const, people };
  const room = s.remote && linkOn(env) ? await getRoom(env, s.id) : null;
  if (room && runs(room)) {
    const r = await askDiscord(env, 'PATCH', `/channels/${room.channel}`, { user_limit: people }, 'Opus session size');
    if (!r?.ok) await refused(env, r, s.id, 'Manage Channels', 'size');
    await tellGateway(env, guildId(env), room.channel, { limit: people });
  }
  await env.DB.prepare('UPDATE open_sessions SET spots = ?, updated_at = ? WHERE id = ? AND host_user_id = ?').bind(people - 1, now(), s.id, user.id).run();
  later(audit(env.DB, user.id, 'open_session.size', { id: s.id, people }));
  if (room) tell(env, user, s.id, { do: 'size', to: people }, later);
  refresh(env, s.id, later);
  return { ok: true as const, people };
}

/** Who a control is aimed at: an Opus member of this Session, or (`guest`) someone who walked in from Discord. Never the host or the bot. */
async function target(env: Env, s: Mine, room: Room, who: { userId?: unknown; guest?: unknown }): Promise<{ discordId: string; userId: string | null }> {
  const userId = str(who.userId, 60);
  let guest = str(who.guest, 25);
  const host = await myDiscord(env, s.host_user_id);
  if (userId) {
    if (userId === s.host_user_id) throw new HttpError(400, 'Choose someone else.');
    const inside = await env.DB.prepare("SELECT 1 FROM open_session_joins WHERE session_id = ? AND user_id = ? AND status = 'accepted'").bind(s.id, userId).first();
    const d = inside ? await myDiscord(env, userId) : null;
    if (!d) throw new HttpError(404, 'They aren’t in this room.');
    return { discordId: d.id, userId };
  }
  // Whoever walks into a channel Opus did not make isn't the host's guest: the server's moderators look after it.
  if (!runs(room)) throw new HttpError(403, 'This room belongs to the Opus Discord, so its moderators look after guests.');
  if (await sharedReady(env.DB)) guest = (guest && (await env.DB.prepare('SELECT discord_id AS d FROM session_people WHERE session_id = ? AND key = ? AND left_at IS NULL').bind(s.id, guest).first<{ d: string }>())?.d) || '';
  if (!guest) throw new HttpError(404, 'They aren’t in this room any more.');
  if (!/^\d{5,25}$/.test(guest) || guest === host?.id || guest === (await botUserId(env))) throw new HttpError(400, 'Choose someone else.');
  if ((await voiceOf(env, guest)) !== room.channel) throw new HttpError(404, 'They aren’t in this room any more.');
  return { discordId: guest, userId: null };
}
async function roomOf(env: Env, s: Mine): Promise<Room> {
  const room = s.remote && linkOn(env) ? await getRoom(env, s.id) : null;
  if (!room) throw new HttpError(400, 'This session has no room in Discord.');
  return room;
}

/**
 * Mute or unmute someone in this room's call. Discord's mute is server wide, so what Opus gives it takes back, and it
 * only ever undoes its own: someone a moderator muted stays muted, whatever a host presses.
 */
export async function muteInRoom(env: Env, user: SessionUser, id: string, who: { userId?: unknown; guest?: unknown }, on: boolean, later: Later = noLater) {
  const s = await hosted(env, user, id);
  await limit(env.DB, `session-mute:${user.id}`, 40, 3_600_000);
  const room = await roomOf(env, s), t = await target(env, s, room, who), v = await voiceState(env, t.discordId), ours = !!room.mute?.includes(t.discordId);
  // Only in this room: someone sitting in another call is not this host's to mute.
  if (v?.channel !== room.channel) throw new HttpError(409, 'They aren’t in the call right now.');
  const note = (muted: boolean) => patchRoom(env, s.id, (x) => ({ mute: muted ? [...new Set([...(x.mute ?? []), t.discordId])] : (x.mute ?? []).filter((y) => y !== t.discordId) }));
  if (v.mute && !ours) throw new HttpError(409, on ? 'They’re already muted in Discord.' : 'A moderator muted them in Discord, so only a moderator can lift it.');
  if (on !== v.mute) {
    // Written down before Discord is asked, so a mute can never be given and then forgotten.
    if (on && !ours) { await note(true); await settleMute(env, t.discordId); }
    const r = await setVoiceMute(env, t.discordId, on);
    if (!r?.ok) {
      // Only a clear no takes the note back. With no answer Discord may have done it, and it stays ours to lift.
      if (on && r && r.status >= 400 && r.status < 500) await note(false);
      if ((await errCode(r)) === 40032) throw new HttpError(409, 'They aren’t in the call right now.');
      await refused(env, r, s.id, 'Mute Members', 'mute');
    }
  }
  if (!on) await note(false);
  later(audit(env.DB, user.id, on ? 'open_session.mute' : 'open_session.unmute', { id: s.id })); refresh(env, s.id, later);
  return { ok: true as const };
}

/** Someone who came in from Discord without Opus: out of the call and kept out. (Members go through `remove` in open-sessions.ts.) */
export async function removeGuest(env: Env, user: SessionUser, id: string, guest: unknown, later: Later = noLater) {
  const s = await hosted(env, user, id), room = await roomOf(env, s), t = await target(env, s, room, { guest });
  const out = await revokeDiscord(env, s.id, t.discordId, true);
  if (!out.away) throw new HttpError(502, 'Discord didn’t remove them. The Opus bot needs Move Members in the Opus Discord.');
  later(audit(env.DB, user.id, 'open_session.remove_guest', { id: s.id })); refresh(env, s.id, later);
  return { ok: true as const, ...out };
}

/**
 * The room gets a new host: someone already in the Session. The old host stays in it as a member. Everything that
 * checks "is this the host" reads the row, so control moves at once, on every device.
 */
export async function handOver(env: Env, user: SessionUser, id: string, to: unknown, later: Later = noLater) {
  const s = await hosted(env, user, id), next = str(to, 60), t = now(), db = env.DB;
  if (!next || next === user.id) throw new HttpError(400, 'Choose someone in the session.');
  const p = await db.prepare(`SELECT p.display_name FROM open_session_joins j JOIN profiles p ON p.owner_user_id = j.user_id AND p.kind = 'musician' AND p.status = 'published'
    WHERE j.session_id = ? AND j.user_id = ? AND j.status = 'accepted'`).bind(s.id, next).first<{ display_name: string }>();
  if (!p) throw new HttpError(404, 'They aren’t in this session.');
  // One live remote Session per host. And a host is named on a public Session's page, so someone who keeps their
  // activity to themselves is not put there by another person. Both give the same answer, which says neither.
  const busy = await db.prepare("SELECT 1 FROM open_sessions WHERE host_user_id = ?1 AND id != ?2 AND status = 'open' AND remote = 1 AND start_at <= ?3 AND COALESCE(end_at, start_at + 14400000) > ?3 LIMIT 1").bind(next, s.id, t).first();
  const shy = s.visibility !== 'invite' && !(await activityOpen(env))(next);
  if (busy || shy || (await isRevoked(env, next))) throw new HttpError(409, `${p.display_name.split(' ')[0]} can’t host this session right now.`);
  const [moved] = await db.batch([
    db.prepare("UPDATE open_sessions SET host_user_id = ?1, updated_at = ?2 WHERE id = ?3 AND host_user_id = ?4 AND status = 'open' AND EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = ?3 AND j.user_id = ?1 AND j.status = 'accepted')").bind(next, t, s.id, user.id),
    db.prepare('DELETE FROM open_session_joins WHERE session_id = ?1 AND user_id = ?2 AND EXISTS (SELECT 1 FROM open_sessions WHERE id = ?1 AND host_user_id = ?2)').bind(s.id, next),
    db.prepare("INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) SELECT ?1, ?2, 'accepted', ?3, ?3 WHERE EXISTS (SELECT 1 FROM open_sessions WHERE id = ?1 AND host_user_id = ?4) ON CONFLICT (session_id, user_id) DO UPDATE SET status = 'accepted', updated_at = ?3").bind(s.id, user.id, t, next),
    // Requests still waiting are now the new host's to answer.
    db.prepare("UPDATE notifications SET user_id = ?1 WHERE user_id = ?2 AND ref_id = ?3 AND kind = 'session_request' AND EXISTS (SELECT 1 FROM open_sessions WHERE id = ?3 AND host_user_id = ?1)").bind(next, user.id, s.id),
  ]);
  if (!moved?.meta.changes) throw new HttpError(409, 'That changed a moment ago. Look again.');
  if (await sharedReady(db)) await db.prepare('UPDATE session_people SET walked = 0 WHERE session_id = ?1 AND user_id = ?2').bind(s.id, user.id).run();
  // In a closed room both need their own way in.
  await Promise.all([admitToRoom(env, s.id, next), admitToRoom(env, s.id, user.id)].map((x) => x.catch(() => undefined)));
  await notify(env, next, 'session_host', user.id, s.id, { title: s.title });
  later(audit(db, user.id, 'open_session.host', { id: s.id }));
  if (s.remote) tell(env, user, s.id, { do: 'host', to: p.display_name }, later);
  refresh(env, s.id, later);
  return { ok: true as const, host: p.display_name };
}

/**
 * Discord and Opus, brought back into step. `call` is what the listener just said about the channel (it starts from
 * Discord's whole picture after every reconnect, so nothing missed while it was away stays missed). True = something
 * on Opus changed.
 */
export async function reconcile(env: Env, sessionId: string, call: Pick<CallPeople, 'ch' | 'gone' | 'at'> | null, known?: Room | null): Promise<boolean> {
  if (!call || (!call.ch && !call.gone)) return false;
  const [room, s] = await Promise.all([known === undefined ? getRoom(env, sessionId) : known, env.DB.prepare('SELECT title, spots, status, host_user_id, start_at, end_at, updated_at FROM open_sessions WHERE id = ?').bind(sessionId).first<{ title: string; spots: number; status: string; host_user_id: string; start_at: number; end_at: number | null; updated_at: number }>()]);
  const t = now();
  if (!room || !s || s.status !== 'open' || (s.end_at ?? s.start_at + LIVE_MS) <= t) return false;
  if (call.gone) {
    // Someone deleted the room in Discord. Only Discord's own "no such channel" ends the Session.
    const r = await askDiscord(env, 'GET', `/channels/${room.channel}`);
    if (!r || (r.status !== 404 && (await errCode(r)) !== 10003)) return false;
    await env.DB.prepare('UPDATE open_sessions SET end_at = ?1, updated_at = ?1 WHERE id = ?2 AND start_at <= ?1').bind(t, sessionId).run();
    await closeRoom(env, sessionId);
    await env.DB.prepare("UPDATE notifications SET read_at = ?1 WHERE ref_id = ?2 AND kind IN ('session_request', 'session_invite') AND read_at IS NULL").bind(t, sessionId).run().catch(() => undefined);
    return true;
  }
  const c = roomChanges({ title: s.title, spots: s.spots, locked: !!room.locked, own: runs(room), priv: !!room.priv, plain: !!room.plain }, call.ch!, roomName);
  // A look from before Opus's own last change would undo it. The next one is a moment away.
  if (call.at <= s.updated_at) { delete c.title; delete c.spots; }
  if (call.at <= (room.setAt ?? 0)) delete c.locked;
  if (c.title === undefined && c.spots === undefined && c.locked === undefined) return false;
  if (c.title !== undefined || c.spots !== undefined)
    await env.DB.prepare('UPDATE open_sessions SET title = COALESCE(?1, title), spots = COALESCE(?2, spots), updated_at = ?3 WHERE id = ?4').bind(c.title ?? null, c.spots ?? null, t, sessionId).run();
  if (c.locked !== undefined) {
    // Unless the host changed it from Opus in the meantime: then that is what the room says now.
    await patchRoom(env, sessionId, (r) => (call.at <= (r.setAt ?? 0) || !!r.locked === c.locked ? {} : { locked: c.locked, hand: c.locked || undefined }));
    // Locked in Discord by hand: the people who belong in the Session keep their way in, as with a lock from Opus.
    if (c.locked) {
      await keepBotIn(env, sessionId).catch(() => undefined);
      const { results } = await env.DB.prepare("SELECT user_id FROM open_session_joins WHERE session_id = ? AND status = 'accepted' LIMIT 25").bind(sessionId).all<{ user_id: string }>();
      for (const u of [s.host_user_id, ...results.map((x) => x.user_id)]) await admitToRoom(env, sessionId, u).catch(() => undefined);
    }
  }
  return true;
}
