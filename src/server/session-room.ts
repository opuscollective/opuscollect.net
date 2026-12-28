/**
 * One Session, as one viewer may see it. The page, the ten-second check, every control's answer and the answer to
 * "Start session" all send this same shape (`RoomView`), so the start screen can become the room without a page load
 * and nothing on screen comes from two places.
 *
 * What a viewer gets is decided here and only here:
 *  - An invite-only Session is null (a 404) for anyone but its host, the people in it and the invited.
 *  - Outside a Session, only people whose own activity setting is Everyone are named; counts stay.
 *  - Requests, invitations and Discord ids of guests go to the host alone; the address and the call to insiders.
 */
import { DISCORD_INVITE } from '@/data/site';
import type { RoomPerson, RoomView } from '@/lib/room-view';
import { admitToRoom, botCheck, callPeople, discordGate, getRoom, guildId, linkOn, type CallPeople } from './discord-link';
import { hiddenOwners } from './directory';
import { getSession, invitesReady, seatFor, studioOf } from './open-sessions';
import { demoOfSession } from './demos';
import { mediaUrl } from './profiles';
import { reconcile } from './session-control';
import type { SessionUser } from './session';
import { activityOpen, invisibleUsers, liveStatus } from './status';
import { publicClock } from './clock-of';
import { now, str } from './util';

const onDiscord = (u: string | null) => !!u && /^https:\/\/(discord\.gg|(www\.)?discord\.com)\/[\w\-/?=&.%]+$/.test(u);
const within = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);

/** `callMs`: how long to wait for who is in the call. 0 = don't ask (a room made this second); the page asks again anyway. */
export async function roomView(env: Env, user: SessionUser | null, id: string, callMs = 6000): Promise<RoomView | null> {
  const db = env.DB;
  let s = await getSession(db, id);
  if (!s) return null;
  const t = now(), live = s.status === 'open' && !s.past && s.startAt <= t;
  const seat = await seatFor(db, s, user?.id ?? null);
  if (s.inviteOnly && !seat.role) return null;
  const host = seat.role === 'host', inside = host || seat.role === 'accepted', open = s.status === 'open' && !s.past;
  const discord = s.remote && linkOn(env) && open;
  const roomSoon = discord && user ? getRoom(env, s.id) : Promise.resolve(null), sid = s.id;
  const [room0, call, gate, sound, studio, may, bot] = await Promise.all([
    roomSoon,
    // Someone outside is told who is in the call only as far as the people themselves allow (below).
    discord && live && user && callMs ? within(roomSoon.then((r) => (r ? callPeople(env, sid, r) : null)), callMs) : null,
    discord && user && (inside || seat.role === 'invited') ? discordGate(env, user.id).catch(() => null) : null,
    demoOfSession(db, s.id, user).catch(() => null),
    studioOf(db, s).catch(() => null),
    inside ? null : activityOpen(env),
    host && discord && callMs ? within(botCheck(env), 900) : null,
  ]);
  // Something was changed in Discord itself: Opus follows it, and the new state is what this answer carries.
  let room = room0;
  if (discord && call && (await reconcile(env, s.id, call, room).catch((e) => { console.error('session reconcile', e); return false; }))) {
    if (call.gone) return roomView(env, user, id, 0);
    s = (await getSession(db, id)) ?? s; room = await getRoom(env, id);
  }
  const lock = room ? lockOf(room, call) : false;
  if (room && lock && user && seat.role === 'accepted') await admitToRoom(env, s.id, user.id).catch(() => undefined);
  const needs = gate?.on ? (!gate.linked ? 'connect' as const : !gate.member ? 'server' as const : null) : null;
  const hasCall = !!room && inside && onDiscord(seat.address);
  const people = mergePeople(s.host, seat.going, call, user?.id ?? null, may);
  const url = hasCall && !needs ? seat.address : null, noRoom = host && s.remote && discord && seat.address === DISCORD_INVITE;
  return {
    id: s.id, href: s.href, title: s.title, note: s.note, lookingFor: s.lookingFor, when: s.when, startAt: s.startAt, endAt: s.endAt, timezone: s.timezone,
    state: s.status === 'canceled' ? 'canceled' : s.past ? 'ended' : live ? 'live' : 'soon',
    role: seat.role === 'accepted' ? 'in' : seat.role === 'requested' ? 'asked' : seat.role, signedIn: !!user,
    remote: s.remote, private: s.inviteOnly, locked: lock, city: s.city, studio: studio ? { name: studio.name, href: '/studios/' + studio.handle } : s.studio ? { name: s.studio, href: null } : null,
    address: inside && !s.remote && seat.address ? seat.address : null,
    host: { id: s.host.userId, handle: s.host.handle, name: s.host.name, photo: s.host.photo },
    people, guests: inside ? (call?.guests ?? call?.others.map((name) => ({ id: '', name, muted: false, hushed: false })) ?? []).map((g) => ({ id: host && room?.own !== false ? g.id : '', name: g.name, muted: g.muted, hushed: host && g.hushed })) : [],
    count: s.taken + 1, capacity: s.spots + 1, callKnown: !!call,
    asking: host ? seat.requests.map(thin) : [], invited: host ? seat.invited.map(thin) : [],
    room: hasCall, own: room ? room.own !== false : false, noRoom, open: inside && s.inviteOnly && !!room && !room.priv,
    join: url ? { url, app: room && !needs && !noRoom ? `discord://-/channels/${guildId(env)}/${room.channel}` : null } : inside && noRoom && seat.address ? { url: seat.address, app: null } : null,
    needs: inside || seat.role === 'invited' ? needs : null,
    sound: sound ? { title: sound.title, href: sound.href } : null,
    lacks: host && bot ? bot.missing.map((m) => m.name).concat(bot.extras ?? []) : [],
  };
}
const thin = (p: { userId: string; handle: string; name: string; photo: string | null }) => ({ id: p.userId, handle: p.handle, name: p.name, photo: p.photo });
/** The lock as Discord last said it, when the listener knows; else as Opus last confirmed it. A private room is always closed. */
function lockOf(room: NonNullable<Awaited<ReturnType<typeof getRoom>>>, call: CallPeople | null) {
  if (room.priv) return true;
  if (room.own === false) return !!room.locked;
  return call?.ch && call.at > (room.setAt ?? 0) ? call.ch.locked : !!room.locked;
}
function mergePeople(h: { userId: string; handle: string; name: string; photo: string | null }, going: { userId: string; handle: string; name: string; photo: string | null }[], call: CallPeople | null, me: string | null, may: ((u: string) => boolean) | null): RoomPerson[] {
  const by = new Map((call?.members ?? []).map((m) => [m.userId, m]));
  return [h, ...going].filter((p, i) => i === 0 || !may || may(p.userId)).map((p, i) => {
    // The host is named by the Session itself, but whether they are in its call is still theirs to show.
    const m = !may || may(p.userId) ? by.get(p.userId) : undefined;
    return { ...thin(p), host: i === 0, you: p.userId === me, call: !!m, muted: !!m?.muted, deaf: !!m?.deaf, hushed: !!m?.hushed };
  });
}

/**
 * The people a host most likely wants in the room: their connections, whoever is on Opus now first, then the ones they
 * made a Session with lately. Nobody blocked, removed, already in or already invited. `on` is only what the Online row
 * would already show this member (invisible people are simply not marked).
 */
export async function likelyPeople(env: Env, user: SessionUser, sessionId: string | null, max = 18): Promise<{ handle: string; name: string; photo: string | null; on: boolean; city: string | null; tz: string | null }[]> {
  const db = env.DB, inv = await invitesReady(db);
  if (!inv) return [];
  const [{ results }, hidden, all, unseen] = await Promise.all([
    db.prepare(`WITH mine AS (SELECT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END AS u, MAX(coalesce(responded_at, created_at)) AS at
          FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status = 'accepted' GROUP BY 1),
        shared AS (SELECT j.user_id AS u, MAX(s.start_at) AS at FROM open_sessions s JOIN open_session_joins j ON j.session_id = s.id AND j.status = 'accepted' WHERE s.host_user_id = ?1 GROUP BY 1)
      SELECT m.u, p.id AS pid, p.handle, p.display_name, p.photo_key, p.place_id, p.location_visibility FROM mine m
        JOIN profiles p ON p.owner_user_id = m.u AND p.kind = 'musician' AND p.status = 'published' LEFT JOIN shared h ON h.u = m.u
      WHERE m.u != ?1
        AND NOT EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = ?2 AND j.user_id = m.u AND j.status IN ('requested', 'accepted'))
        AND NOT EXISTS (SELECT 1 FROM open_session_invites i WHERE i.session_id = ?2 AND i.user_id = m.u)
      ORDER BY h.at DESC NULLS LAST, m.at DESC LIMIT 80`).bind(user.id, str(sessionId, 40)).all<{ u: string; pid: string; handle: string; display_name: string; photo_key: string | null; place_id: string | null; location_visibility: string | null }>(),
    hiddenOwners(env, user.id), liveStatus(env).catch(() => null), invisibleUsers(env).catch(() => null),
  ]);
  const on = new Set(all?.online ?? []);
  return results.filter((r) => !hidden.has(r.u)).map((r) => ({ handle: r.handle, name: r.display_name, photo: mediaUrl(r.photo_key) ?? null, on: on.has(r.pid) && !!unseen && !unseen.has(r.u), ...publicClock(r.place_id, r.location_visibility) }))
    .sort((a, b) => Number(b.on) - Number(a.on)).slice(0, max);
}
