/**
 * Everything the Sessions page shows one member (src/lib/sessions-home.ts has the order and the words).
 * What may be said about whom is settled here, before anything leaves the server:
 * - A private Session reaches only its host, the people in it and the people invited to it.
 * - A Session whose host is blocked either way, unconfirmed, or whose access has ended is not here at all.
 * - Its listing names the host. Anyone else in it is named only as their own setting allows (`activityFor`: everyone,
 *   connections, nobody); the count stays true and says nothing about who. People inside a Session see each other.
 * - A host who hides their city has a Session without one (`view` in open-sessions.ts).
 * - Mutual connections follow the host's Connections switch (`mutualCounts`).
 * If the activity settings can't be read, nobody else is named; if the block list can't be read, nothing is sent at all.
 */
import { confirmedOwner, hiddenOwners } from './directory';
import { demoOfSession } from './demos';
import { lockedRooms } from './discord-link';
import { voiceRooms } from './live';
import { getSession, listOpenSessions, myAsks, myInvites, myPastSessions, mySessions, peopleIn, sessionsReady, type OpenSession, type Seated } from './open-sessions';
import { notify } from './notify';
import { onlineNow } from './online';
import { mutualCounts } from './overlap';
import { mediaUrl } from './profiles';
import type { SessionUser } from './session';
import { sessionRequestsReady } from './session-requests';
import { activityFor } from './status';
import { now } from './util';
import { CITIES, citySlug } from '@/data/cities';
import { PLACE_BY_ID } from '@/data/places';
import { SPECIALTIES, SPECIALTY_WORDS } from '@/data/specialties';
import { zoneAt } from '@/lib/tz-any';
import type { Face, HomeData, HomeRoom } from '@/lib/sessions-home';

export const PAST_PAGE = 24;
const safe = <T>(what: string, p: Promise<T>, or: T) => p.catch((e) => { console.error('sessions-home', what, e); return or; });

interface Viewer { id: string; connected: Set<string>; hidden: Set<string>; metro: string; words: string[]; may: (u: string) => boolean }

async function viewerOf(env: Env, user: SessionUser) {
  const db = env.DB;
  const [me, links, hidden] = await Promise.all([
    db.prepare("SELECT display_name, photo_key, place_id, primary_specialty, (SELECT group_concat(specialty) FROM profile_specialties s WHERE s.profile_id = profiles.id AND s.is_primary = 0) AS specialties FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(user.id)
      .first<{ display_name: string; photo_key: string | null; place_id: string | null; primary_specialty: string | null; specialties: string | null }>(),
    db.prepare("SELECT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END AS u FROM connections WHERE status = 'accepted' AND (requester_id = ?1 OR addressee_id = ?1)").bind(user.id).all<{ u: string }>(),
    hiddenOwners(env, user.id, true),
  ]);
  const place = PLACE_BY_ID.get(me?.place_id ?? ''), connected = new Set(links.results.map((r) => r.u).filter((u) => !hidden.has(u)));
  const keys = [me?.primary_specialty ?? '', ...(me?.specialties ?? '').split(',')].filter(Boolean);
  const v: Viewer = {
    id: user.id, connected, hidden, metro: place?.metroId ?? place?.id ?? '',
    words: [...new Set(keys.flatMap((k) => [SPECIALTIES[k]?.label ?? '', ...(SPECIALTY_WORDS[k] ?? [])]).map((w) => w.toLowerCase().trim()).filter((w) => w.length > 2))],
    may: await activityFor(env, user.id, connected),
  };
  return { v, me: { name: me?.display_name ?? 'You', photo: mediaUrl(me?.photo_key ?? null), tz: zoneAt(place) ?? 'UTC' } };
}

const cityHref = (name: string) => (!name ? null : CITIES.some((c) => c.name === name) ? '/world/' + citySlug(name) : '/world?city=' + encodeURIComponent(name));

function roomOf(s: OpenSession, seat: HomeRoom['seat'], v: Viewer, t: number, o: { in: Seated[]; host?: { verified: boolean }; locked: boolean; waiting?: number; mutual?: number; sound?: HomeRoom['sound'] }): HomeRoom {
  const inside = seat === 'host' || seat === 'in';
  const face = (p: { userId: string; handle: string; name: string; photo: string | null }, more: Partial<Face> = {}): Face => ({ name: p.name, photo: p.photo, handle: p.handle, ...(v.connected.has(p.userId) ? { friend: true } : {}), ...(p.userId === v.id ? { you: true } : {}), ...more });
  const others = o.in.filter((p) => p.userId !== s.host.userId && !v.hidden.has(p.userId) && (inside || v.may(p.userId)));
  // Someone blocked since, or whose access has ended, is no longer named, host or not. The Session itself stays the member's own.
  const gone = v.hidden.has(s.host.userId);
  const ended = s.past, hay = ' ' + s.lookingFor.toLowerCase() + ' ';
  return {
    id: s.id, href: s.href, title: s.title, note: s.note, lookingFor: s.lookingFor, state: ended ? 'ended' : s.startAt <= t ? 'live' : 'soon',
    startAt: s.startAt, endAt: s.endAt, tz: s.timezone,
    people: [...(gone ? [] : [face(s.host, { host: true, ...(o.host?.verified ? { verified: true } : {}) })]), ...others.map((p) => face(p, p.verified ? { verified: true } : {}))],
    count: s.taken + 1, capacity: s.spots + 1,
    remote: s.remote, city: s.city, cityHref: cityHref(s.city), studio: !s.remote && s.studio ? { name: s.studio, href: null } : null,
    private: s.inviteOnly, locked: !ended && o.locked, seat, waiting: seat === 'host' ? o.waiting ?? 0 : 0, mutual: gone ? 0 : o.mutual ?? 0,
    near: !!v.metro && s.metroId === v.metro, fits: v.words.some((w) => hay.includes(w)), sound: o.sound ?? null,
  };
}

/** Studios these Sessions picked from the directory, as doors to their pages. */
async function studioDoors(db: D1Database, ss: OpenSession[]) {
  const ids = [...new Set(ss.map((s) => s.studioId).filter((x): x is string => !!x))].slice(0, 60);
  if (!ids.length) return new Map<string, string>();
  const { results } = await db.prepare(`SELECT id, handle FROM profiles WHERE kind = 'studio' AND status = 'published' AND id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ id: string; handle: string }>();
  return new Map(results.map((r) => [r.id, '/studios/' + r.handle]));
}

/** The Sound each of these is about, asked one by one through the Sound's own access rule. */
async function soundsOf(db: D1Database, ids: string[], user: SessionUser) {
  const out = new Map<string, { title: string; href: string }>();
  if (!ids.length) return out;
  const list = ids.slice(0, 60);
  const { results } = await db.prepare(`SELECT session_id AS id FROM demo_sessions WHERE session_id IN (${list.map(() => '?').join(',')}) LIMIT 24`).bind(...list).all<{ id: string }>();
  await Promise.all(results.map(async (r) => { const d = await demoOfSession(db, r.id, user); if (d) out.set(r.id, { title: d.title, href: d.href }); }));
  return out;
}

async function hostFacts(db: D1Database, ss: OpenSession[]) {
  const ids = [...new Set(ss.map((s) => s.host.userId))];
  if (!ids.length) return new Map<string, { profileId: string; verified: boolean }>();
  const { results } = await db.prepare(`SELECT p.owner_user_id AS u, p.id, p.verification FROM profiles p WHERE p.kind = 'musician' AND p.status = 'published' AND p.owner_user_id IN (SELECT value FROM json_each(?1)) ${await confirmedOwner(db, 'p.owner_user_id')}`)
    .bind(JSON.stringify(ids)).all<{ u: string; id: string; verification: string | null }>();
  return new Map(results.map((r) => [r.u, { profileId: r.id, verified: r.verification === 'verified' }]));
}

async function mutualsWith(env: Env, v: Viewer, hosts: { userId: string; profileId: string }[]) {
  const who = hosts.filter((h) => h.userId !== v.id && !v.connected.has(h.userId));
  if (!who.length || !v.connected.size) return new Map<string, number>();
  const { results } = await env.DB.prepare(`SELECT requester_id AS a, addressee_id AS b FROM connections WHERE status = 'accepted' AND (requester_id IN (SELECT value FROM json_each(?1)) OR addressee_id IN (SELECT value FROM json_each(?1))) LIMIT 5000`)
    .bind(JSON.stringify(who.map((h) => h.userId))).all<{ a: string; b: string }>();
  const friends = new Map<string, Set<string>>();
  for (const r of results) { (friends.get(r.a) ?? friends.set(r.a, new Set()).get(r.a)!).add(r.b); (friends.get(r.b) ?? friends.set(r.b, new Set()).get(r.b)!).add(r.a); }
  return mutualCounts(env, who, { friends, mine: v.connected, hidden: v.hidden });
}

/** Past Sessions of this member, a page at a time. The people in them are the ones they were in it with. */
async function pastOf(env: Env, user: SessionUser, v: Viewer, t: number, before?: number) {
  const db = env.DB, got = await myPastSessions(db, user.id, t, PAST_PAGE + 1, before), page = got.slice(0, PAST_PAGE);
  const [who, facts, sounds, doors] = await Promise.all([
    peopleIn(db, page.map((s) => s.id)), hostFacts(db, page),
    safe('sounds', soundsOf(db, page.map((s) => s.id), user), new Map()), safe('studios', studioDoors(db, page), new Map()),
  ]);
  const rooms = page.map((s) => {
    const r = roomOf(s, s.host.userId === user.id ? 'host' : 'in', v, t, { in: who.get(s.id) ?? [], host: facts.get(s.host.userId), locked: false, sound: sounds.get(s.id) ?? null });
    if (r.studio) r.studio.href = doors.get(s.studioId ?? '') ?? null;
    return r;
  });
  return { rooms, more: got.length > PAST_PAGE ? page[page.length - 1]!.startAt : null };
}
export async function sessionsPast(env: Env, user: SessionUser, before: number) {
  if (!(await sessionsReady(env.DB))) return { rooms: [], more: null };
  return pastOf(env, user, (await viewerOf(env, user)).v, now(), before);
}

/** The people this member has made the most Sessions with, counted from the Sessions themselves. */
async function circleOf(db: D1Database, v: Viewer, t: number): Promise<HomeData['circle']> {
  const { results } = await db.prepare(`WITH mine AS (SELECT s.id, s.host_user_id AS h FROM open_sessions s WHERE s.status = 'open' AND COALESCE(s.end_at, s.start_at + 14400000) < ?2
        AND (s.host_user_id = ?1 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?1 AND j.status = 'accepted'))),
      them AS (SELECT id, h AS u FROM mine UNION SELECT j.session_id, j.user_id FROM open_session_joins j JOIN mine ON mine.id = j.session_id WHERE j.status = 'accepted')
    SELECT t.u, COUNT(*) AS n, p.handle, p.display_name, p.photo_key FROM them t JOIN profiles p ON p.owner_user_id = t.u AND p.kind = 'musician' AND p.status = 'published'
    WHERE t.u != ?1 GROUP BY t.u ORDER BY n DESC, p.display_name LIMIT 40`).bind(v.id, t).all<{ u: string; n: number; handle: string; display_name: string; photo_key: string | null }>();
  return results.filter((r) => !v.hidden.has(r.u)).slice(0, 12).map((r) => ({ name: r.display_name, photo: mediaUrl(r.photo_key), href: '/' + r.handle, n: r.n }));
}

async function requestsWaiting(db: D1Database, userId: string, t: number) {
  if (!(await sessionRequestsReady(db))) return 0;
  return (await db.prepare("SELECT COUNT(*) AS n FROM session_requests WHERE (from_user_id = ?1 OR to_user_id = ?1) AND proposed_by != ?1 AND status = 'pending' AND start_at > ?2 AND COALESCE(expires_at, ?2 + 1) > ?2").bind(userId, t).first<{ n: number }>())?.n ?? 0;
}

export async function sessionsHome(env: Env, user: SessionUser, t = now()): Promise<HomeData> {
  const db = env.DB, { v, me } = await viewerOf(env, user);
  // First, because a room that has emptied is closed here and then belongs in Past.
  const voice = await safe('voice', voiceRooms(env, t), []);
  const [mine, invited, asked, open, locked] = await Promise.all([
    mySessions(db, user.id, t), myInvites(db, user.id, t), myAsks(db, user.id, t), listOpenSessions(db, null, t, 60), safe('locked', lockedRooms(env), new Set<string>()),
  ]);
  const seats = new Map<string, { s: OpenSession; seat: HomeRoom['seat']; waiting?: number }>();
  const put = (s: OpenSession, seat: HomeRoom['seat'], waiting?: number) => { if (!seats.has(s.id)) seats.set(s.id, { s, seat, waiting }); };
  for (const s of mine) put(s, s.mine === 'host' ? 'host' : 'in', s.waiting);
  for (const s of invited) put(s, 'invited');
  for (const s of asked) put(s, 'asked');
  for (const s of open) put(s, null);
  let list = [...seats.values()];
  const facts = await hostFacts(db, list.map((x) => x.s));
  // The member's own Sessions are always theirs to see; anyone else's needs a host in good standing.
  list = list.filter(({ s, seat }) => seat === 'host' || seat === 'in' || (!v.hidden.has(s.host.userId) && facts.has(s.host.userId)));
  const ids = list.map((x) => x.s.id), hosts = [...new Map(list.map((x) => [x.s.host.userId, { userId: x.s.host.userId, profileId: facts.get(x.s.host.userId)?.profileId ?? '' }])).values()].filter((h) => h.profileId);
  const [who, mutual, sounds, doors, past, circle, online, requests] = await Promise.all([
    peopleIn(db, ids), safe('mutual', mutualsWith(env, v, hosts), new Map<string, number>()),
    safe('sounds', soundsOf(db, ids, user), new Map()), safe('studios', studioDoors(db, list.map((x) => x.s)), new Map()),
    safe('past', pastOf(env, user, v, t), { rooms: [], more: null }), safe('circle', circleOf(db, v, t), []),
    safe('online', onlineNow(env, user, t).then((o) => o.people.filter((p) => !p.session).slice(0, 12).map((p) => ({ name: p.name, photo: p.photo, handle: p.handle }))), []),
    safe('requests', requestsWaiting(db, user.id, t), 0),
  ]);
  const rooms = list.map(({ s, seat, waiting }) => {
    const r = roomOf(s, seat, v, t, { in: who.get(s.id) ?? [], host: facts.get(s.host.userId), locked: locked.has(s.id), waiting, mutual: mutual.get(s.host.userId) ?? 0, sound: sounds.get(s.id) ?? null });
    if (r.studio) r.studio.href = doors.get(s.studioId ?? '') ?? null;
    return r;
  });
  return { me, rooms, past: past.rooms, more: past.more, circle, online, voice, requests };
}

export interface Again { title: string; note: string; lookingFor: string; people: number; closed: boolean; kind: 'remote' | 'place'; studioId: string | null; placeId: string; who: { handle: string; name: string; photo: string | null; on: boolean }[] }
/**
 * What "Start again" opens the start screen with. Only for someone who was in that Session. The people in it stand
 * first as suggestions, none of them chosen: nobody hears about it until the member picks them and starts.
 */
export async function startAgain(env: Env, user: SessionUser, id: string): Promise<Again | null> {
  const db = env.DB, s = await getSession(db, id);
  if (!s) return null;
  const all = (await peopleIn(db, [s.id])).get(s.id) ?? [];
  if (s.host.userId !== user.id && !all.some((p) => p.userId === user.id)) return null;
  const hidden = await hiddenOwners(env, user.id, true);
  const who = [s.host, ...all].filter((p, i, a) => p.handle && p.userId !== user.id && !hidden.has(p.userId) && a.findIndex((x) => x.userId === p.userId) === i).map((p) => ({ handle: p.handle, name: p.name, photo: p.photo, on: false }));
  // The host's own words and place come back only to the host; someone who was in it starts one of their own.
  const mine = s.host.userId === user.id;
  return { title: s.title, note: mine ? s.note : '', lookingFor: mine ? s.lookingFor : '', people: s.spots + 1, closed: s.inviteOnly, kind: s.remote ? 'remote' : 'place', studioId: s.studioId, placeId: s.placeId, who };
}

/** The Sessions ahead that belong in a member's own calendar: the ones they host or are in. The address never goes along. */
export async function sessionCalendar(env: Env, userId: string, t = now()): Promise<{ id: string; title: string; detail: string; day: null; at: number; end: number; href: string; kind: string }[]> {
  return (await mySessions(env.DB, userId, t)).filter((s) => s.status === 'open' && !s.past)
    .map((s) => ({ id: 'osession-' + s.id, title: s.title, detail: s.remote ? 'Online · Opus Collective' : [s.studio, s.city].filter(Boolean).join(' · '), day: null, at: s.startAt, end: s.endAt ?? s.startAt + 2 * 3_600_000, href: s.href, kind: 'session' }));
}

/** Half an hour before: the host and everyone in it are told once, whoever hosts it by then. A Session made less than an hour ahead needs no reminder. */
export async function remindSessions(env: Env, t = now()): Promise<void> {
  const db = env.DB;
  if (!(await sessionsReady(db))) return;
  const { results } = await db.prepare("SELECT id, title, host_user_id AS host FROM open_sessions s WHERE status = 'open' AND start_at > ?1 AND start_at <= ?1 + 1800000 AND created_at < start_at - 3600000 AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.kind = 'session_soon' AND n.ref_id = s.id) ORDER BY start_at LIMIT 20").bind(t)
    .all<{ id: string; title: string; host: string }>();
  if (!results.length) return;
  const going = await peopleIn(db, results.map((r) => r.id));
  for (const s of results) {
    const data = { title: s.title };
    await notify(env, s.host, 'session_soon', null, s.id, data, { once: true });
    for (const p of going.get(s.id) ?? []) await notify(env, p.userId, 'session_soon', s.host, s.id, data, { once: true });
  }
}
