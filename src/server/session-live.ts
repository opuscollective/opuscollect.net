/**
 * The Session a member is in right now (Bogo 2026-12-15: "Am I currently in a Session? Who am I creating with? How do
 * I return? Who can join? How do I manage the room? How do I leave?"). One answer for the whole app: the rail's
 * "In Session" block, the phone's Session bar and the card at the top of Sessions all read `activeSession`.
 *
 * "In a Session" = the member hosts it or was accepted into it, and it has started and not ended (the same rule as
 * Opus Presence). Who is actually in the call is a separate, verified fact: `call` is Discord's own answer about each
 * person in the Session (src/server/discord-link.ts `callPeople`), null when the Session has no Discord room.
 * Private to the member: never cached, never shown to anyone else, and not affected by their activity setting.
 */
import { hiddenOwners } from './directory';
import { callPeople, discordGate, linkOn, roomAppLink, roomLock, type CallPeople } from './discord-link';
import { callsNow, discordSession } from './shared-sessions';
import { sharedReady } from './rooms';
import { invitesReady, sessionsReady } from './open-sessions';
import { demoOfSession } from './demos';
import { mediaUrl } from './profiles';
import type { SessionUser } from './session';
import { now } from './util';

const DEFAULT_MS = 4 * 3_600_000;
const onDiscord = (u: string) => /^https:\/\/(discord\.gg|(www\.)?discord\.com)\/[\w\-/?=&.%]+$/.test(u);

export interface ActiveSession {
  id: string; href: string; title: string; role: 'host' | 'in';
  host: { name: string; handle: string; photo: string | null };
  startedAt: number;
  /** Everyone in the Session (host plus accepted), against the room's size (host plus spots). */
  people: number; capacity: number;
  /** Up to four of them, host first. */
  faces: { name: string; photo: string | null }[];
  private: boolean; remote: boolean;
  /** The room in Discord: null = this Session has none (in person, or the host's own link). */
  locked: boolean | null;
  /** People asking to join (host only). */
  waiting: number;
  demo: { title: string; href: string } | null;
  /** Where the call is: Discord's invite (and the app's own address for the channel), or the host's link. */
  joinUrl: string | null; appUrl: string | null;
  /** What this member still has to do before a Discord-held Session lets them in: connect Discord, or join the server. */
  needs: 'connect' | 'server' | null;
  /** Who Discord says is in the call right now. Null = no Discord room, or Discord could not be asked. */
  call: (Pick<CallPeople, 'members' | 'others'> & { guests: { name: string; photo: string | null }[]; me: boolean }) | null;
}

export async function activeSession(env: Env, user: SessionUser, t = now()): Promise<ActiveSession | null> {
  const db = env.DB;
  if (!(await sessionsReady(db))) return null;
  const more = await invitesReady(db);
  const { results } = await db.prepare(`SELECT s.id, s.title, s.host_user_id, s.start_at, s.spots, s.address, ${more ? 's.remote, s.visibility' : "0 AS remote, 'public' AS visibility"},
      p.handle, p.display_name, p.photo_key,
      (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'accepted') AS taken,
      (SELECT COUNT(*) FROM open_session_joins j WHERE j.session_id = s.id AND j.status = 'requested') AS waiting
    FROM open_sessions s JOIN profiles p ON p.owner_user_id = s.host_user_id AND p.kind = 'musician' AND p.status = 'published'
    WHERE s.status = 'open' AND s.start_at <= ?1 AND COALESCE(s.end_at, s.start_at + ${DEFAULT_MS}) > ?1
      AND (s.host_user_id = ?2 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?2 AND j.status = 'accepted'))
    ORDER BY (s.host_user_id = ?2) DESC, s.start_at DESC LIMIT 6`).bind(t, user.id)
    .all<{ id: string; title: string; host_user_id: string; start_at: number; spots: number; address: string; remote: number; visibility: string | null; handle: string; display_name: string; photo_key: string | null; taken: number; waiting: number }>();
  // One they walked out of a while ago is somewhere to go back to (the Sessions page says so), not where they are.
  const calls = await callsNow(db, results.map((x) => x.id), t).catch(() => null);
  const r = results.find((x) => !calls?.away.get(x.id)?.has(user.id));
  if (!r) return inDiscord(env, user);
  const host = r.host_user_id === user.id;
  const discord = !!r.remote && linkOn(env) && onDiscord(r.address);
  const [faces, lock, call, demo, gate, appUrl] = await Promise.all([
    db.prepare(`SELECT p.display_name, p.photo_key FROM (
        SELECT ?1 AS user_id, 0 AS o UNION ALL SELECT user_id, 1 FROM open_session_joins WHERE session_id = ?2 AND status = 'accepted') x
      JOIN profiles p ON p.owner_user_id = x.user_id AND p.kind = 'musician' AND p.status = 'published' ORDER BY x.o LIMIT 4`).bind(r.host_user_id, r.id)
      .all<{ display_name: string; photo_key: string | null }>().then((x) => x.results).catch(() => []),
    discord ? roomLock(env, r.id).catch(() => null) : null,
    discord ? callPeople(env, r.id).catch(() => null) : null,
    demoOfSession(db, r.id, user).catch(() => null),
    discord ? discordGate(env, user.id).catch(() => null) : null,
    discord ? roomAppLink(env, r.id).catch(() => null) : null,
  ]);
  const needs = gate && gate.on ? (!gate.linked ? 'connect' as const : !gate.member ? 'server' as const : null) : null;
  return {
    id: r.id, href: '/sessions/' + r.id, title: r.title, role: host ? 'host' : 'in',
    host: { name: r.display_name, handle: r.handle, photo: mediaUrl(r.photo_key) },
    startedAt: r.start_at, people: 1 + r.taken, capacity: 1 + r.spots,
    faces: faces.map((f) => ({ name: f.display_name, photo: mediaUrl(f.photo_key) })),
    private: r.visibility === 'invite', remote: !!r.remote,
    locked: lock ? lock.locked : null, waiting: host ? r.waiting : 0,
    demo: demo ? { title: demo.title, href: demo.href } : null,
    joinUrl: r.remote && /^https:\/\/\S+$/.test(r.address) && !needs ? r.address : null, appUrl: needs ? null : appUrl,
    needs,
    call: call ? { members: call.members, others: call.others, guests: (call.guests ?? []).filter((g) => !g.linked).map((g) => ({ name: g.name, photo: calls?.in.get(r.id)?.find((p) => p.discordId === g.id)?.photo ?? null })), me: call.members.some((m) => m.userId === user.id) } : null,
  };
}

/** In the call of a Session that someone without an Opus account hosts in Discord. */
async function inDiscord(env: Env, user: SessionUser): Promise<ActiveSession | null> {
  const db = env.DB;
  if (!(await sharedReady(db))) return null;
  const at = await db.prepare('SELECT sp.session_id AS id FROM session_people sp JOIN discord_links l ON l.discord_id = sp.discord_id JOIN discord_sessions d ON d.id = sp.session_id WHERE l.user_id = ? AND sp.left_at IS NULL AND d.ended_at IS NULL ORDER BY sp.first_at DESC LIMIT 1').bind(user.id).first<{ id: string }>();
  const s = at && (await discordSession(db, at.id));
  if (!s) return null;
  const [calls, appUrl] = await Promise.all([callsNow(db, [s.id]), roomAppLink(env, s.id).catch(() => null)]), hidden = await hiddenOwners(env, user.id);
  const all = calls.in.get(s.id) ?? [], known = all.filter((p) => !p.userId || (!!p.handle && !hidden.has(p.userId))), h = known.find((p) => p.discordId === s.hostId);
  const faces = [...known].sort((a, b) => Number(b === h) - Number(a === h)).map((p) => ({ name: p.name, photo: p.photo }));
  return {
    id: s.id, href: '/sessions/' + s.id, title: s.title, role: 'in', host: { name: h?.name ?? 'Someone on Discord', handle: h?.handle ?? '', photo: h?.photo ?? null },
    startedAt: s.startedAt, people: all.length, capacity: s.capacity, faces: faces.slice(0, 4), private: false, remote: true, locked: s.locked, waiting: 0, demo: null,
    joinUrl: appUrl ? appUrl.replace('discord://-/', 'https://discord.com/') : null, appUrl, needs: null,
    call: { members: [], others: known.map((p) => p.name), guests: faces, me: true },
  };
}
