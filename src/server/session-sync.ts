/**
 * Discord and Opus as one Sessions system (Bogo 2026-12-28).
 *
 * `syncRooms` takes the listener's whole picture of the server's voice channels (gateway-room.ts) and brings
 * the Sessions here into step with it. It is called a moment after anything changes, every minute while the listener
 * is awake, and after every reconnect, always with the whole picture and never with "what just happened": so an event
 * that is lost, repeated or out of order changes nothing in the end.
 *
 * Who decides what:
 *  - Discord: which rooms exist, who is in a call, a room's name, size and whether it is closed.
 *  - Opus: who hosts, who was invited or accepted, the description, the plan and the history.
 *  - An admin: which categories hold Sessions (`discord_scope`). With none chosen, nothing that starts in Discord is
 *    ever shown here.
 *
 * A call someone starts in Discord becomes a Session by itself. With an Opus account that may host, it is an ordinary
 * `open_sessions` row they run from Opus. Without one, it is a row in `discord_sessions`, and moves over under the
 * same id if they connect an account while it is live.
 */
import type { ChannelFact, Picture, VoicePerson } from '@/lib/discord-gateway';
import { roomName } from '@/lib/discord-link';
import { roomChanges, spotsOf } from '@/lib/session-room';
import { AWAY_MS, HOST_AWAY_MS, NO_SCOPE, SETTLE_MS, eligible, emptyFor, hostOrder, idList, settled, titleOf, type Scope } from '@/lib/session-sync';
import { DISCORD_INVITE } from '@/data/site';
import { askDiscord, channelUrl, closeRoom, errCode, getRoom, guildId, linkOn, lobbyChannel, myDiscord, patchRoom, revokeFromRoom, runs, type MyDiscord, type Room } from './discord-link';
import { discordFetch } from './discord';
import { gatewayOn, wantGateway } from './gateway';
import { addRoom, moveRooms, sharedReady } from './rooms';
import { isRevoked } from './revoke';
import { activityOpen } from './status';
import { notify } from './notify';
import { PLACE_BY_ID } from '@/data/places';
import { zoneAt } from '@/lib/tz-any';
import type { SessionUser } from './session';
import { HttpError, audit, now, randomId } from './util';

const LIVE_MS = 4 * 3_600_000, HOUR = 3_600_000;

/** The categories that hold Sessions: what an admin chose, plus DISCORD_SESSION_CATEGORIES where a deployment sets it. */
export async function readScope(env: Env): Promise<Scope> {
  const fixed = idList((env.DISCORD_SESSION_CATEGORIES ?? '').split(/[\s,]+/));
  const row = await env.DB.prepare('SELECT categories, skip FROM discord_scope WHERE guild_id = ?').bind(guildId(env)).first<{ categories: string; skip: string }>();
  if (!row) return { ...NO_SCOPE, categories: fixed };
  return { categories: [...new Set([...fixed, ...idList(JSON.parse(row.categories))])], skip: idList(JSON.parse(row.skip)) };
}
export async function saveScope(env: Env, admin: SessionUser, categories: unknown, skip: unknown): Promise<Scope> {
  if (!(await sharedReady(env.DB))) throw new HttpError(503, 'This needs the newest database update first.');
  const s = { categories: idList(categories), skip: idList(skip) };
  await env.DB.prepare(`INSERT INTO discord_scope (guild_id, categories, skip, updated_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (guild_id) DO UPDATE SET categories = ?2, skip = ?3, updated_by = ?4, updated_at = ?5`).bind(guildId(env), JSON.stringify(s.categories), JSON.stringify(s.skip), admin.id, now()).run();
  await audit(env.DB, admin.id, 'discord.scope', { categories: s.categories.length, skip: s.skip.length });
  return s;
}

/**
 * Links and rooms written before the tables existed are carried over once, ever (`discord_moved` says so). After that the
 * tables are the only word: KV answers late, and a list read late must never bring back a link somebody took away.
 */
let filled = false;
export async function fillLinks(env: Env) {
  if (filled) return;
  const db = env.DB, done = new Set((await db.prepare('SELECT what FROM discord_moved').all<{ what: string }>()).results.map((r) => r.what));
  if (!done.has('links')) {
    // Both sides of a link have to agree before it is carried over.
    // Any failed read throws, so this is marked done only after every link was really looked at.
    const names: string[] = [];
    for (let cursor: string | undefined; ;) { const l = await env.WAITLIST.list({ prefix: 'dc:u:', cursor }); names.push(...l.keys.map((k) => k.name)); if (l.list_complete) break; cursor = l.cursor; }
    const all = (await Promise.all(names.map(async (name) => { const u = name.slice(5), d = (await env.WAITLIST.get<MyDiscord>(name, 'json'))?.id; return d && (await env.WAITLIST.get(`dc:d:${d}`)) === u ? [{ u, d }] : []; }))).flat();
    await db.batch([
      db.prepare(`INSERT OR IGNORE INTO discord_links (discord_id, user_id, linked_at)
        SELECT json_extract(value, '$.d'), json_extract(value, '$.u'), ?2 FROM json_each(?1) WHERE EXISTS (SELECT 1 FROM users WHERE id = json_extract(value, '$.u')) AND NOT EXISTS (SELECT 1 FROM discord_moved WHERE what = 'links')`).bind(JSON.stringify(all), now()),
      db.prepare("INSERT OR IGNORE INTO discord_moved (what, at) VALUES ('links', ?)").bind(now()),
    ]);
  }
  if (!done.has('rooms')) { await moveRooms(env, guildId(env)); await db.prepare("INSERT OR IGNORE INTO discord_moved (what, at) VALUES ('rooms', ?)").bind(now()).run(); }
  filled = true;
}
/** The Opus accounts behind these Discord ids. */
export async function accountsOf(env: Env, discordIds: string[]): Promise<Map<string, string>> {
  if (!discordIds.length || !(await sharedReady(env.DB))) return new Map();
  await fillLinks(env);
  const { results } = await env.DB.prepare('SELECT discord_id, user_id FROM discord_links WHERE discord_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(discordIds)).all<{ discord_id: string; user_id: string }>();
  return new Map(results.map((r) => [r.discord_id, r.user_id]));
}

/** May this account be shown as the host of a public Session that started in Discord? 'quiet' = they asked not to be. */
async function hostAs(env: Env, userId: string, sessionId: string, t: number, open: (u: string) => boolean): Promise<'opus' | 'discord' | 'quiet' | 'busy'> {
  // Read here, not through myDiscord: a quiet answer ends the Session, so a failed read must fail instead.
  const link = await env.WAITLIST.get<MyDiscord>(`dc:u:${userId}`, 'json');
  if (link?.auto === false || !open(userId)) return 'quiet';
  const p = await env.DB.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first();
  if (!p || (await isRevoked(env, userId))) return 'discord';
  const busy = await env.DB.prepare("SELECT 1 FROM open_sessions WHERE host_user_id = ?1 AND id != ?2 AND status = 'open' AND remote = 1 AND start_at <= ?3 AND COALESCE(end_at, start_at + 14400000) > ?3 LIMIT 1").bind(userId, sessionId, t).first();
  return busy ? 'busy' : 'opus';
}

/** A Session that started in Discord gets an Opus host: the same id, the same room, the same people. */
export async function promote(env: Env, id: string, userId: string, room: Room, ch: ChannelFact, t = now()): Promise<boolean> {
  const p = await env.DB.prepare("SELECT place_id FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first<{ place_id: string | null }>();
  if (!p) return false;
  const place = PLACE_BY_ID.get(p.place_id ?? ''), tz = (place && zoneAt(PLACE_BY_ID.get(place.metroId) ?? place)) || 'UTC';
  const [made] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO open_sessions (id, host_user_id, title, note, looking_for, start_at, end_at, timezone, place_id, studio, address, spots, status, created_at, updated_at, remote, studio_profile_id, visibility)
      SELECT id, ?2, title, '', '', started_at, NULL, ?3, ?4, '', ?5, ?6, 'open', created_at, ?7, 1, NULL, 'public' FROM discord_sessions WHERE id = ?1 AND ended_at IS NULL ON CONFLICT (id) DO NOTHING`)
      .bind(id, userId, tz, place ? p.place_id : '', channelUrl(env, room.channel), spotsOf(ch.limit), t),
    env.DB.prepare('DELETE FROM discord_sessions WHERE id = ?1 AND EXISTS (SELECT 1 FROM open_sessions WHERE id = ?1)').bind(id),
  ]);
  return !!made?.meta.changes;
}

/** Over, everywhere. */
export async function endShared(env: Env, id: string, t = now(), kick = false): Promise<boolean> {
  await env.DB.batch([
    env.DB.prepare("UPDATE open_sessions SET end_at = ?1, updated_at = ?1 WHERE id = ?2 AND status = 'open' AND start_at <= ?1 AND (end_at IS NULL OR end_at > ?1)").bind(t, id),
    env.DB.prepare('UPDATE discord_sessions SET ended_at = ?1, updated_at = ?1 WHERE id = ?2 AND ended_at IS NULL').bind(t, id),
    env.DB.prepare("UPDATE notifications SET read_at = ?1 WHERE ref_id = ?2 AND kind IN ('session_request', 'session_invite') AND read_at IS NULL").bind(t, id),
  ]);
  return closeRoom(env, id, kick);
}

interface OpenRow { id: string; channel: string; data: string; created_at: number; synced_at: number | null; host: string | null; title: string | null; spots: number | null; visibility: string | null; status: string | null; start_at: number | null; end_at: number | null; dhost: string | null; dtitle: string | null; dcap: number | null }

/** One pass. `changed` = something a page may be showing is different now; `soon` = look again after this many ms. */
export async function syncRooms(env: Env, pic: Picture, t = now()): Promise<{ changed: boolean; soon: number | null }> {
  if (!linkOn(env) || !(await sharedReady(env.DB))) return { changed: false, soon: null };
  await fillLinks(env);
  const db = env.DB;
  let changed = false, soon: number | null = null;
  const again = (ms: number) => { soon = Math.min(soon ?? Infinity, Math.max(500, ms)); };
  const inside = new Map<string, VoicePerson[]>();
  for (const p of pic.people) inside.set(p.channel, [...(inside.get(p.channel) ?? []), p]);

  const [scope, lobby, open, rows, here] = await Promise.all([
    readScope(env), lobbyChannel(env).catch(() => null), activityOpen(env, true),
    db.prepare(`SELECT r.session_id AS id, r.channel_id AS channel, r.data, r.created_at, r.synced_at, s.host_user_id AS host, s.title, s.spots, s.visibility, s.status, s.start_at, s.end_at,
        d.host_discord_id AS dhost, d.title AS dtitle, d.capacity AS dcap
      FROM session_rooms r LEFT JOIN open_sessions s ON s.id = r.session_id LEFT JOIN discord_sessions d ON d.id = r.session_id AND d.ended_at IS NULL
      WHERE r.closed_at IS NULL LIMIT 500`).all<OpenRow>().then((r) => r.results),
    db.prepare('SELECT p.session_id AS s, p.discord_id AS d, p.first_at, p.left_at FROM session_people p JOIN session_rooms r ON r.session_id = p.session_id WHERE r.closed_at IS NULL').all<{ s: string; d: string; first_at: number; left_at: number | null }>().then((r) => r.results),
  ]);
  const rooms = new Set(rows.map((r) => r.channel));
  const known = new Map<string, Map<string, { first: number; left: number | null }>>();
  for (const h of here) { const m = known.get(h.s) ?? new Map(); m.set(h.d, { first: h.first_at, left: h.left_at }); known.set(h.s, m); }

  // Calls that aren't Sessions yet.
  const fresh = [...inside].filter(([id]) => { const ch = pic.chans.get(id); return !!ch && !rooms.has(id) && eligible(id, ch, scope, [pic.afk, lobby]); });
  const closed = new Map(fresh.length ? (await db.prepare('SELECT channel_id AS c, MAX(closed_at) AS at FROM session_rooms WHERE closed_at > ?1 AND channel_id IN (SELECT value FROM json_each(?2)) GROUP BY channel_id').bind(t - 12 * HOUR, JSON.stringify(fresh.map(([id]) => id))).all<{ c: string; at: number }>()).results.map((r) => [r.c, r.at]) : []);
  const everyone = [...new Set([...rooms, ...fresh.map(([id]) => id), lobby ?? ''].flatMap((c) => (inside.get(c) ?? []).map((p) => p.id)))];
  const [accounts, faces] = await Promise.all([accountsOf(env, everyone), db.prepare('SELECT discord_id AS d, name, avatar FROM discord_people WHERE discord_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(everyone)).all<{ d: string; name: string; avatar: string | null }>().then((r) => new Map(r.results.map((x) => [x.d, x.name + '|' + (x.avatar ?? '')])))]);
  for (const [channel, people] of fresh) {
    // Its Session was ended while they were talking: the same call is not a new one. The next call in this room is.
    const over = closed.get(channel) ?? 0;
    if (t - over < 60_000) { again(20_000); continue; }
    if (over && people.some((p) => (p.at ?? 0) <= over)) continue;
    if (!settled(people, t)) { again(SETTLE_MS + 500); continue; }
    const ch = pic.chans.get(channel)!, host = hostOrder(people, ch)[0]!, id = randomId(9), acc = accounts.get(host.id);
    const as = acc ? await hostAs(env, acc, id, t, open) : 'discord';
    // Someone who keeps their Sessions to themselves is never listed because of where they sat down.
    if (as === 'quiet' || as === 'busy') { if (as === 'busy') again(30_000); continue; }
    const title = titleOf(ch.name, host.name), room: Room = { channel, until: t + 2 * HOUR, seen: t, joined: true, own: false, run: true, from: t, ...(ch.locked ? { locked: true, hand: true } : {}) };
    // The room first: the database keeps one open Session per channel, so two passes at once make one Session.
    if (!(await addRoom(env, pic.guild, id, room))) continue;
    await db.prepare('INSERT INTO discord_sessions (id, title, host_discord_id, capacity, started_at, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?5)').bind(id, title, host.id, ch.limit, t).run();
    const opus = as === 'opus' && (await promote(env, id, acc!, room, ch, t));
    rows.push({ id, channel, data: JSON.stringify(room), created_at: t, synced_at: null, host: opus ? acc! : null, title: opus ? title : null, spots: spotsOf(ch.limit), visibility: 'public', status: opus ? 'open' : null, start_at: t, end_at: null, dhost: opus ? null : host.id, dtitle: title, dcap: ch.limit });
    changed = true;
  }

  for (const r of rows) {
    try {
      const room = JSON.parse(r.data) as Room, ch = pic.chans.get(r.channel), people = inside.get(r.channel) ?? [], was = known.get(r.id) ?? new Map<string, { first: number; left: number | null }>();
      // Its Session is already over here; the sweep takes the room away.
      if (!r.dhost && (!r.host || r.status !== 'open' || (r.end_at ?? (r.start_at ?? 0) + LIVE_MS) <= t)) continue;
      if (!ch) {
        // Not in the picture. A room made a moment ago may not have arrived yet, so Discord is asked before anything ends.
        if (t - r.created_at < 15_000) { again(5_000); continue; }
        const c = await askDiscord(env, 'GET', `/channels/${r.channel}`);
        if (c && (c.status === 404 || (await errCode(c)) === 10003)) { await endShared(env, r.id, t); changed = true; }
        continue;
      }

      // No longer a room that holds Sessions: moved to another category, left out by an admin, or the server's AFK room now.
      if (room.own === false && !eligible(r.channel, { ...ch, hidden: false, locked: false }, scope, [pic.afk, lobby])) { await endShared(env, r.id, t); changed = true; continue; }

      // Who is in the call.
      const now_ = new Set(people.map((p) => p.id)), writes: D1PreparedStatement[] = [];
      for (const p of people) {
        const acc = accounts.get(p.id) ?? null, k = was.get(p.id);
        if (!k || k.left != null) writes.push(db.prepare(`INSERT INTO session_people (session_id, discord_id, user_id, first_at, last_at, key) VALUES (?1, ?2, ?3, ?4, ?4, ?5)
          ON CONFLICT (session_id, discord_id) DO UPDATE SET left_at = NULL, last_at = ?4, user_id = COALESCE(user_id, ?3)`).bind(r.id, p.id, acc, t, randomId(12)));
        // Name and picture are kept only for someone with no Opus account: a member is shown as they are on Opus.
        const name = p.name || 'Someone on Discord', face = name + '|' + (p.avatar ?? '');
        if (!acc && faces.get(p.id) !== face) {
          writes.push(db.prepare(`INSERT INTO discord_people (discord_id, name, avatar, updated_at, face) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (discord_id) DO UPDATE SET name = ?2, avatar = ?3, updated_at = ?4`).bind(p.id, name, p.avatar ?? null, t, randomId(18)));
          faces.set(p.id, face);
        }
      }
      for (const [d, k] of was) if (k.left == null && !now_.has(d)) writes.push(db.prepare('UPDATE session_people SET left_at = ?3, last_at = ?3 WHERE session_id = ?1 AND discord_id = ?2 AND left_at IS NULL').bind(r.id, d, t));
      if (!r.dhost && [...was].some(([d, k]) => !now_.has(d) && (k.left == null || t - k.left < AWAY_MS))) again(AWAY_MS + 500);
      if (r.synced_at == null || t - r.synced_at > 5 * 60_000) writes.push(db.prepare('UPDATE session_rooms SET synced_at = ?1 WHERE session_id = ?2').bind(t, r.id));
      if (writes.length) { await db.batch(writes); if (people.length !== [...was.values()].filter((k) => k.left == null).length || people.some((p) => was.get(p.id)?.left !== null)) changed = true; }

      // Empty for a while: over. A room Opus made that nobody has come to yet keeps its longer wait (the sweep's).
      if (!people.length) {
        if (!room.empty) { if (room.joined) { await patchRoom(env, r.id, () => ({ empty: t })); again(emptyFor(room.own !== false)); } }
        else if (t - room.empty >= emptyFor(room.own !== false)) { await endShared(env, r.id, t); changed = true; continue; }
        else again(emptyFor(room.own !== false) - (t - room.empty) + 200);
      } else if (room.empty || !room.joined || t - (room.seen ?? 0) > 5 * 60_000 || room.until - t < HOUR) {
        await patchRoom(env, r.id, (x) => ({ empty: undefined, joined: true, seen: t, until: Math.max(x.until, t + 2 * HOUR) }));
      }

      if (r.dhost) changed = (await syncDiscordHosted(env, r, room, ch, people, was, accounts, open, t)) || changed;
      if (!r.dhost || (await db.prepare('SELECT 1 FROM open_sessions WHERE id = ?').bind(r.id).first())) changed = (await syncOpusHosted(env, r, room, ch, people, was, accounts, open, pic.at, t)) || changed;
    } catch (e) { console.error('session sync', r.id, e); }
  }

  // The Lobby: someone waiting there with nothing started for them gets a room of their own (Bogo 2026-12-04). Long
  // enough after they sat down that a Session they are starting or joining on Opus has had its turn to fetch them.
  for (const p of lobby ? inside.get(lobby) ?? [] : []) {
    const acc = accounts.get(p.id);
    if (!acc) continue;
    if (t - (p.at ?? 0) < 20_000) { again(20_500 - (t - (p.at ?? 0))); continue; }
    if ((await hostAs(env, acc, '', t, open)) !== 'opus') continue;
    const name = (await db.prepare("SELECT display_name AS n FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(acc).first<{ n: string }>())?.n ?? '';
    const { createSession } = await import('./open-sessions');
    await createSession(env, { id: acc } as SessionUser, { title: `${name}’s Session`.slice(0, 80), where: 'remote', now: true, spots: 4, address: DISCORD_INVITE, access: 'ask' }).then(() => { changed = true; }, (e) => console.error('lobby session', e));
  }
  return { changed, soon };
}

type Was = Map<string, { first: number; left: number | null }>;

/** A Session with no Opus account hosting it: Discord says everything about it. True = something changed. */
async function syncDiscordHosted(env: Env, r: OpenRow, room: Room, ch: ChannelFact, people: VoicePerson[], was: Was, accounts: Map<string, string>, open: (u: string) => boolean, t: number): Promise<boolean> {
  // Hidden from the server: private now, and nobody on Opus belongs to it.
  if (ch.hidden) { await endShared(env, r.id, t); return true; }
  let hit = false, host = r.dhost!;
  if (!!room.locked !== ch.locked) { await patchRoom(env, r.id, () => ({ locked: ch.locked, hand: ch.locked || undefined })); hit = true; }
  if (people.length && !people.some((p) => p.id === host)) {
    const left = was.get(host)?.left;
    if (left != null && t - left >= HOST_AWAY_MS) host = hostOrder(people, ch, (id) => was.get(id)?.first)[0]!.id;
  }
  const title = titleOf(ch.name, people.find((p) => p.id === host)?.name ?? '');
  if (host !== r.dhost || title !== r.dtitle || ch.limit !== r.dcap) {
    await env.DB.prepare('UPDATE discord_sessions SET host_discord_id = ?1, title = ?2, capacity = ?3, updated_at = ?4 WHERE id = ?5 AND ended_at IS NULL').bind(host, title, ch.limit, t, r.id).run();
    hit = true;
  }
  const acc = accounts.get(host);
  if (acc) {
    const as = await hostAs(env, acc, r.id, t, open);
    // They connected an account that keeps its activity to itself: the Session leaves Opus, not the call.
    if (as === 'quiet') { await endShared(env, r.id, t); return true; }
    if (as === 'opus' && (await promote(env, r.id, acc, room, ch, t))) { Object.assign(r, { host: acc, title, spots: spotsOf(ch.limit), visibility: 'public', status: 'open', dhost: null }); hit = true; }
  }
  return hit;
}

/** A Session with an Opus host: the room's facts are followed, and members who walked in are in it. True = something changed. */
async function syncOpusHosted(env: Env, r: OpenRow, room: Room, ch: ChannelFact, people: VoicePerson[], was: Was, accounts: Map<string, string>, open: (u: string) => boolean, at: number, t: number): Promise<boolean> {
  const db = env.DB;
  let hit = false;
  // It stands on Opus because its host was found in the call. If they keep that to themselves now, it leaves Opus, not the call.
  if (room.run && r.host && (await hostAs(env, r.host, r.id, t, open)) === 'quiet') { await endShared(env, r.id, t); return true; }
  // Hidden or shown again in Discord itself: who can see it here follows.
  if (!room.priv && ch.hidden && !room.hid && r.visibility !== 'invite') {
    await patchRoom(env, r.id, () => ({ hid: true }));
    await db.prepare("UPDATE open_sessions SET visibility = 'invite', updated_at = ?1 WHERE id = ?2").bind(t, r.id).run(); r.visibility = 'invite'; hit = true;
  } else if (room.hid && !ch.hidden) {
    await patchRoom(env, r.id, () => ({ hid: undefined }));
    await db.prepare("UPDATE open_sessions SET visibility = 'public', updated_at = ?1 WHERE id = ?2").bind(t, r.id).run(); r.visibility = 'public'; hit = true;
  }
  const c = roomChanges({ title: r.title ?? '', spots: r.spots ?? 0, locked: !!room.locked, own: runs(room), priv: !!room.priv, plain: !!room.plain }, ch, roomName);
  if (Object.keys(c).length) hit = (await (await import('./session-control')).reconcile(env, r.id, { ch, gone: false, at }, await getRoom(env, r.id))) || hit;

  // Members in the call are in the Session. Not in a private one: being let into the call by a moderator is not an
  // invitation to everything the Session holds. And never someone the host removed.
  // Nor someone the host declined, anyone blocked either way, or a member whose access ended: they are in the call, and
  // that is between them and Discord. A place that came from walking in goes when they walk out, so it is never a key.
  // In a locked room only someone already let in has one.
  const fresh = await getRoom(env, r.id), out = fresh?.out ?? [], maybe = r.visibility === 'invite' ? [] : people.flatMap((p) => { const u = accounts.get(p.id); return u && u !== r.host && !out.includes(p.id) && (!ch.locked || !!fresh?.let?.includes(p.id)) ? [u] : []; });
  const walked = maybe.length ? (await Promise.all(maybe.map(async (u) => ((await isRevoked(env, u)) ? [] : [u])))).flat() : [];
  if (walked.length) {
    const w = await db.prepare(`INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at)
        SELECT ?1, p.owner_user_id, 'accepted', ?3, ?3 FROM profiles p WHERE p.kind = 'musician' AND p.status = 'published' AND p.owner_user_id IN (SELECT value FROM json_each(?2))
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ?4 AND b.blocked_id = p.owner_user_id) OR (b.blocker_id = p.owner_user_id AND b.blocked_id = ?4))
        ON CONFLICT (session_id, user_id) DO UPDATE SET status = 'accepted', updated_at = ?3 WHERE status = 'requested' RETURNING user_id`).bind(r.id, JSON.stringify(walked), t, r.host).all<{ user_id: string }>();
    if (w.results.length) {
      hit = true;
      await db.prepare('UPDATE session_people SET walked = 1 WHERE session_id = ?1 AND user_id IN (SELECT value FROM json_each(?2))').bind(r.id, JSON.stringify(w.results.map((x) => x.user_id))).run();
      await db.prepare("UPDATE notifications SET read_at = ?1 WHERE ref_id = ?2 AND kind = 'session_request' AND read_at IS NULL AND actor_id IN (SELECT value FROM json_each(?3))").bind(t, r.id, JSON.stringify(walked)).run().catch(() => undefined);
    }
  }
  const gone = await db.prepare(`DELETE FROM open_session_joins WHERE session_id = ?1 AND status = 'accepted' AND user_id IN (SELECT user_id FROM session_people WHERE session_id = ?1 AND walked = 1 AND left_at <= ?2) RETURNING user_id`).bind(r.id, t - AWAY_MS).all<{ user_id: string }>();
  if (gone.results.length) {
    hit = true;
    // With whatever a lock gave them in Discord while they were there.
    for (const g of gone.results) await revokeFromRoom(env, r.id, g.user_id).catch((e) => console.error('walked out', e));
    await db.prepare('UPDATE session_people SET walked = 2 WHERE session_id = ?1 AND walked = 1 AND left_at <= ?2').bind(r.id, t - AWAY_MS).run();
  }

  // The host of a room that started in Discord went away: it passes to the member who has been there longest.
  if (room.run && people.length && r.host) {
    const mine = (await myDiscord(env, r.host))?.id, left = mine ? was.get(mine)?.left : undefined;
    if (mine && !people.some((p) => p.id === mine) && left != null && t - left >= HOST_AWAY_MS)
      for (const p of hostOrder(people, ch, (id) => was.get(id)?.first)) {
        const next = accounts.get(p.id);
        if (!next || room.out?.includes(p.id) || (await hostAs(env, next, r.id, t, open)) !== 'opus') continue;
        const [moved] = await db.batch([
          db.prepare("UPDATE open_sessions SET host_user_id = ?1, updated_at = ?2 WHERE id = ?3 AND host_user_id = ?4 AND status = 'open'").bind(next, t, r.id, r.host),
          db.prepare('DELETE FROM open_session_joins WHERE session_id = ?1 AND user_id = ?2 AND EXISTS (SELECT 1 FROM open_sessions WHERE id = ?1 AND host_user_id = ?2)').bind(r.id, next),
          db.prepare("INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) SELECT ?1, ?2, 'accepted', ?3, ?3 WHERE EXISTS (SELECT 1 FROM open_sessions WHERE id = ?1 AND host_user_id = ?4) ON CONFLICT (session_id, user_id) DO UPDATE SET status = 'accepted', updated_at = ?3").bind(r.id, r.host, t, next),
          db.prepare("UPDATE notifications SET user_id = ?1 WHERE user_id = ?2 AND ref_id = ?3 AND kind = 'session_request' AND EXISTS (SELECT 1 FROM open_sessions WHERE id = ?3 AND host_user_id = ?1)").bind(next, r.host, r.id),
          db.prepare('UPDATE session_people SET walked = 0 WHERE session_id = ?1 AND user_id = ?2').bind(r.id, r.host),
        ]);
        if (moved?.meta.changes) { await notify(env, next, 'session_host', r.host, r.id, { title: r.title ?? '' }).catch(() => undefined); hit = true; }
        break;
      }
  }
  return hit;
}

/**
 * This Discord account was just connected to this Opus account: the Sessions it was in before become part of that
 * member's own, private history. Only rows nobody has claimed: a record never moves from one account to another.
 */
export async function claimHistory(env: Env, userId: string, discordId: string): Promise<number> {
  if (!(await sharedReady(env.DB))) return 0;
  const [w] = await env.DB.batch([
    env.DB.prepare('UPDATE session_people SET user_id = ?1 WHERE discord_id = ?2 AND user_id IS NULL').bind(userId, discordId),
    // Shown as they are on Opus from now on.
    env.DB.prepare('DELETE FROM discord_people WHERE discord_id = ?').bind(discordId),
  ]);
  return w?.meta.changes ?? 0;
}
/** Their Opus account is being deleted: their part in every Session's record goes with it. */
export async function forgetPeople(env: Env, userId: string) {
  if (await sharedReady(env.DB)) await env.DB.batch([
    env.DB.prepare("UPDATE discord_sessions SET host_discord_id = '' WHERE host_discord_id IN (SELECT discord_id FROM session_people WHERE user_id = ?1 UNION SELECT discord_id FROM discord_links WHERE user_id = ?1)").bind(userId),
    env.DB.prepare('DELETE FROM session_people WHERE user_id = ?').bind(userId),
  ]);
}
/** What was kept of people without an Opus account goes a year after they were last in a Session. */
export async function tidyPeople(env: Env, t = now()) {
  if (!(await sharedReady(env.DB))) return;
  const old = t - 365 * 86_400_000;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM session_people WHERE user_id IS NULL AND last_at < ?').bind(old),
    env.DB.prepare('DELETE FROM discord_sessions WHERE ended_at < ?1 AND NOT EXISTS (SELECT 1 FROM session_people p WHERE p.session_id = discord_sessions.id)').bind(old),
    env.DB.prepare('DELETE FROM discord_people WHERE updated_at < ?1 AND NOT EXISTS (SELECT 1 FROM session_people p WHERE p.discord_id = discord_people.discord_id)').bind(old),
  ]);
}

/**
 * So a call that starts in Discord shows on Opus with nobody looking at Opus: every few minutes the server's own public
 * widget (free, no connection held) is asked whether anyone is in voice, and only then is the listener woken. With
 * `DISCORD_GATEWAY=always` it is simply kept awake.
 */
export async function wakeListener(env: Env) {
  if (!linkOn(env) || !gatewayOn(env) || !(await sharedReady(env.DB)) || !(await readScope(env)).categories.length) return;
  const always = String(env.DISCORD_GATEWAY ?? '') === 'always';
  if (!always) {
    const r = await discordFetch(`https://discord.com/api/guilds/${guildId(env)}/widget.json`, { signal: AbortSignal.timeout(4000) }).catch(() => null);
    const w = r?.ok ? ((await r.json().catch(() => null)) as { members?: { channel_id?: string | null }[] } | null) : null;
    if (!w?.members?.some((m) => m?.channel_id)) return;
  }
  await wantGateway(env, guildId(env));
}
