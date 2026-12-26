/**
 * Who did what, on which song (docs/credits.md). One row per person, role and place (a song, or the whole release).
 *
 * The rules, all of them enforced here:
 * - Only the release's owner writes its credits. Naming a member asks them; nothing shows as theirs until they say yes.
 * - A member who worked on somebody else's release asks its owner. They can take that back, and can never approve it.
 * - A name alone never becomes a member. The owner points a name at a member, and the member agrees.
 * - Something found in a public source is a suggestion until the owner keeps it, read again from what Opus stored.
 * - A whole-release credit is never copied to songs by Opus.
 * - One person is told once about one release, however many songs or roles it is.
 */
import { LIMITS, isCreditRole, type CreditRole } from '@/data/music';
import { askText, byPerson, personKey, tidyName, type CreditRow, type SongRow } from '@/lib/credit-lines';
import { creditShows, isAsk } from '@/lib/credits';
import { notYet, type FoundPerson } from '@/lib/credit-import';
import { isBlockedEitherWay } from './connections';
import { noticeMail, sendMail } from './email';
import { notify } from './notify';
import { mediaUrl } from './profiles';
import { limit } from './ratelimit';
import { displayMeta, getReleaseMeta } from './release-meta';
import { creditsReady } from './schema';
import type { SessionUser } from './session';
import { HttpError, audit, now, randomId, str } from './util';

const DAY = 86_400_000;

export interface Song extends SongRow { isrc: string; ms: number }
interface Rel { id: string; owner_user_id: string; title: string; status: string; links: string; medium?: string | null }
interface Me { name: string; handle: string }

const links = (r: Rel): { spotify?: string; appleMusic?: string } => { try { return JSON.parse(r.links) as { spotify?: string }; } catch { return {}; } };
const profile = (db: D1Database, userId: string) => db.prepare("SELECT display_name AS name, handle FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(userId).first<Me>();

async function owned(db: D1Database, user: SessionUser, id: unknown): Promise<Rel> {
  const r = await db.prepare('SELECT * FROM releases WHERE id = ?').bind(str(id, 40)).first<Rel>();
  if (!r || r.owner_user_id !== user.id) throw new HttpError(404, 'Release not found.');
  return r;
}

// ---------- reads ----------

export async function songsOf(db: D1Database, releaseId: string): Promise<Song[]> {
  const ready = await creditsReady(db);
  const { results } = await db.prepare(`SELECT id, position, title${ready ? ', isrc, duration_ms' : ''} FROM release_tracks WHERE release_id = ? ORDER BY position, created_at`).bind(releaseId)
    .all<{ id: string; position: number; title: string; isrc?: string | null; duration_ms?: number | null }>();
  return results.map((t) => ({ id: t.id, position: t.position, title: t.title, isrc: t.isrc ?? '', ms: t.duration_ms ?? 0 }));
}

export async function rowsOf(db: D1Database, releaseId: string): Promise<(CreditRow & { note: string })[]> {
  const ready = await creditsReady(db);
  const { results } = await db.prepare(`SELECT c.id, c.track_id, c.role, c.name, c.status, c.note, c.user_id, c.created_by, ${ready ? 'c.source, c.source_id, c.detail,' : ''} p.handle, p.display_name, p.photo_key, p.status AS pstatus
      FROM release_credits c LEFT JOIN profiles p ON p.owner_user_id = c.user_id AND p.kind = 'musician' WHERE c.release_id = ? ORDER BY c.created_at, c.rowid`).bind(releaseId)
    .all<{ id: string; track_id: string | null; role: string; name: string; status: string; note: string; user_id: string | null; created_by: string | null; source?: string | null; source_id?: string | null; detail?: string; handle: string | null; display_name: string | null; photo_key: string | null; pstatus: string | null }>();
  return results.map((c) => {
    const on = c.pstatus === 'published';
    return { id: c.id, trackId: c.track_id, role: c.role, name: on && c.status === 'confirmed' ? c.display_name ?? c.name : c.name, status: c.status, note: c.note, userId: c.user_id, createdBy: c.created_by,
      source: c.source ?? null, sourceId: c.source_id ?? null, detail: c.detail ?? '', handle: on ? c.handle : null, photoKey: on ? c.photo_key : null };
  });
}

/**
 * A release's songs, from the source it links to when Opus has none yet, so there is something to hang a credit on.
 * One statement, so two people arriving together can't add the list twice. A one-song release needs no songs: it is the song.
 */
export async function ensureSongs(env: Env, r: Rel): Promise<Song[]> {
  const db = env.DB, have = await songsOf(db, r.id);
  if (have.length || r.medium) return have;
  const tracks = displayMeta(await getReleaseMeta(env, r.id, links(r))).tracks;
  if (tracks.length < 2) return have;
  const rows = tracks.slice(0, LIMITS.tracks).map((t, i) => ({ id: randomId(), n: i + 1, title: t.title.slice(0, 120), ms: Math.round(t.ms) || null })), ready = await creditsReady(db);
  await db.prepare(`INSERT INTO release_tracks (id, release_id, position, title, created_at${ready ? ', duration_ms' : ''})
      SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.n'), json_extract(value, '$.title'), ?2${ready ? ", json_extract(value, '$.ms')" : ''} FROM json_each(?3)
      WHERE NOT EXISTS (SELECT 1 FROM release_tracks WHERE release_id = ?1)`).bind(r.id, now(), JSON.stringify(rows)).run();
  return songsOf(db, r.id);
}

/** Songs named by id, or by their number ("p:4") when the page was drawn before Opus had them. */
function songIds(v: unknown, songs: Song[]): string[] {
  const out = new Set<string>();
  for (const x of (Array.isArray(v) ? v : []).slice(0, LIMITS.tracks)) {
    const ref = str(x, 40), n = /^p:(\d+)$/.exec(ref)?.[1], s = n ? songs.find((t) => t.position === Number(n)) : songs.find((t) => t.id === ref);
    if (!s) throw new HttpError(409, 'The songs on this release have changed. Reload the page and try again.');
    out.add(s.id);
  }
  return [...out];
}
const roleList = (v: unknown): CreditRole[] => [...new Set((Array.isArray(v) ? v : [v]).filter(isCreditRole))].slice(0, 20);

// ---------- writing ----------

/** Who a credit is for: the person writing, another member, or somebody known only by name. */
type Who = { userId: string | null; name: string; status: 'confirmed' | 'pending' | 'unlinked' };
interface Put { trackId: string | null; role: string; detail?: string; source?: string | null; sourceId?: string | null }

/** A member the owner may name: published, not blocked either way, and not somebody who already said no to this release. */
async function member(db: D1Database, user: SessionUser, r: Rel, by: { handle: string } | { userId: string }): Promise<Who> {
  const [col, key] = 'handle' in by ? ['handle', by.handle] : ['owner_user_id', by.userId];
  const p = await db.prepare(`SELECT owner_user_id, display_name, status FROM profiles WHERE ${col} = ? AND kind = 'musician'`).bind(key).first<{ owner_user_id: string; display_name: string; status: string }>();
  if (p?.owner_user_id === user.id) return { userId: user.id, name: p.display_name, status: 'confirmed' };
  if (!p || p.status !== 'published' || (await isBlockedEitherWay(db, user.id, p.owner_user_id))) throw new HttpError(404, 'That member isn’t available.');
  if (!user.emailVerified) throw new HttpError(403, 'Confirm your email before crediting other members.');
  const said = await db.prepare("SELECT SUM(status = 'declined') AS no, SUM(status = 'confirmed') AS yes FROM release_credits WHERE release_id = ? AND user_id = ?").bind(r.id, p.owner_user_id).first<{ no: number | null; yes: number | null }>();
  if (said?.no && !said.yes) throw new HttpError(409, `${p.display_name} declined a credit on this release, so they won’t be asked again.`);
  return { userId: p.owner_user_id, name: p.display_name, status: 'pending' };
}
function named(v: unknown): Who {
  const name = tidyName(str(v, 80));
  if (name.length < 2) throw new HttpError(400, 'Search for a member, or type the person’s name.', 'name');
  return { userId: null, name, status: 'unlinked' };
}

/** Adds credits; one that is already there is left as it is. Returns how many are new. */
async function put(env: Env, r: Rel, by: string, who: Who, rows: Put[], note = ''): Promise<number> {
  const db = env.DB;
  if (!rows.length) return 0;
  const n = await db.prepare('SELECT COUNT(*) AS n FROM release_credits WHERE release_id = ?').bind(r.id).first<{ n: number }>();
  if ((n?.n ?? 0) + rows.length > LIMITS.credits) throw new HttpError(400, `A release can hold up to ${LIMITS.credits} credits.`);
  const ready = await creditsReady(db), t = now(), done = who.status === 'confirmed' ? t : null;
  const data = JSON.stringify(rows.map((x) => ({ id: randomId(), t: x.trackId, r: x.role, d: (x.detail ?? '').slice(0, 80), s: x.source ?? null, i: x.sourceId || null })));
  const res = await db.prepare(`INSERT OR IGNORE INTO release_credits (id, release_id, track_id, role, user_id, name, status, note, created_by, created_at, responded_at${ready ? ', source, source_id, detail' : ''})
      SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.t'), json_extract(value, '$.r'), ?2, ?3, ?4, ?5, ?6, ?7, ?8${ready ? ", json_extract(value, '$.s'), json_extract(value, '$.i'), json_extract(value, '$.d')" : ''} FROM json_each(?9)`)
    .bind(r.id, who.userId, who.name, who.status, note, by, t, done, data).run();
  return res.meta.changes ?? 0;
}

const waiting = (db: D1Database, r: Rel, userId: string) => db.prepare("SELECT 1 FROM release_credits WHERE release_id = ? AND user_id = ? AND status = 'pending' AND created_by IS NOT user_id LIMIT 1").bind(r.id, userId).first();

/** Tells a member they were credited: once per release while an answer is waited for, with everything in one sentence. */
async function ask(env: Env, user: SessionUser, r: Rel, userId: string, origin: string, first: boolean) {
  const db = env.DB;
  await audit(db, user.id, 'credit.requested', { release: r.id });
  await notify(env, userId, 'credit_request', user.id, r.id, { title: r.title, href: '/r/' + r.id });
  if (!first) return;
  try {
    const [to, me, rows, songs] = await Promise.all([db.prepare('SELECT email FROM users WHERE id = ?').bind(userId).first<{ email: string }>(), profile(db, user.id), rowsOf(db, r.id), songsOf(db, r.id)]);
    if (!to) return;
    const mine = rows.filter((c) => c.userId === userId && c.status === 'pending'), from = me?.name ?? 'An Opus member', note = mine.find((c) => c.note)?.note;
    const what = byPerson(mine, songs)[0];
    await sendMail(env, noticeMail(to.email, `${from} credited you on “${r.title}”`, 'You’ve been credited',
      `${from} credited you on “${r.title}”${what ? `: ${askText(what, songs.length)}` : ''}.${note ? ` They wrote: “${note}”` : ''} Confirm it to add the release to your Opus profile, or decline if it isn’t right.`,
      'Review credit', `${origin}/r/${r.id}`, 'Credits only appear on your profile after you confirm them.'));
  } catch (e) { console.error('credit email', e); }
}

/** A notice that waits for an answer stops waiting once nothing is left to answer. */
export async function settleCredits(db: D1Database, releaseId: string) {
  const open = (kind: string, who: string, by: string) => db.prepare(`UPDATE notifications SET read_at = ?1 WHERE kind = '${kind}' AND ref_id = ?2 AND read_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM release_credits c WHERE c.release_id = ?2 AND c.user_id = notifications.${who} AND c.status = 'pending' AND c.created_by ${by} c.user_id)`).bind(now(), releaseId);
  await db.batch([open('credit_request', 'user_id', 'IS NOT'), open('credit_ask', 'actor_id', '=')]).catch((e) => console.error('settleCredits', e));
}

/** Somebody already on the release, named by one of their credits, so a member without a public page stays the member they are. */
async function already(db: D1Database, user: SessionUser, r: Rel, creditId: string, adding: boolean): Promise<Who> {
  const c = await db.prepare('SELECT user_id, name FROM release_credits WHERE id = ? AND release_id = ?').bind(creditId, r.id).first<{ user_id: string | null; name: string }>();
  if (!c) throw new HttpError(409, 'That credit has changed. Reload the page and try again.');
  if (!c.user_id) return named(c.name);
  return adding ? member(db, user, r, { userId: c.user_id }) : { userId: c.user_id, name: c.name, status: c.user_id === user.id ? 'confirmed' : 'pending' };
}

export interface PlaceInput { /** One of their credits here. */ credit?: unknown; handle?: unknown; name?: unknown; roles?: unknown; whole?: unknown; add?: unknown; remove?: unknown; detail?: unknown; note?: unknown }

/**
 * One person, one or more roles, and where: the whole release, or the songs chosen. `add` and `remove` are what changed on
 * the screen, so a song the owner didn't touch stays as it was. A role is either project-wide or on songs: choosing one takes
 * the other away, except for a member's confirmed credit, which stays until somebody removes it.
 */
export async function placeCredits(env: Env, user: SessionUser, id: unknown, body: PlaceInput, origin: string) {
  const db = env.DB, r = await owned(db, user, id);
  await limit(db, `credit-edit:${user.id}`, 300, 10 * 60_000);
  const roles = roleList(body.roles);
  if (!roles.length) throw new HttpError(400, 'Choose what they did.', 'role');
  const whole = body.whole === true, songs = whole ? await songsOf(db, r.id) : await ensureSongs(env, r);
  const add = whole ? [] : songIds(body.add, songs), drop = songIds(body.remove, songs).filter((x) => !add.includes(x));
  if (!whole && !add.length && !drop.length) throw new HttpError(400, 'Choose at least one song, or the entire release.', 'where');
  const handle = str(body.handle, 40), on = str(body.credit, 40), who = on ? await already(db, user, r, on, whole || add.length > 0) : handle ? await member(db, user, r, { handle }) : named(body.name), note = str(body.note, 400), detail = tidyName(str(body.detail, 80));
  const asks = who.status === 'pending' && (whole || add.length > 0);
  if (asks) await limit(db, `credit-request:${user.id}`, 100, DAY);
  const first = asks && !(await waiting(db, r, who.userId!));

  const added = await put(env, r, user.id, who, roles.flatMap((role) => (whole ? [null] : add).map((trackId) => ({ trackId, role, detail: role === 'instrumentalist' ? detail : '' }))), note);
  const same = who.userId ? 'user_id = ?2' : 'user_id IS NULL AND lower(name) = lower(?2)', key = who.userId ?? who.name, rj = JSON.stringify(roles);
  const inRoles = `release_id = ?1 AND ${same} AND role IN (SELECT value FROM json_each(?3))`, undone: D1PreparedStatement[] = [];
  if (drop.length) undone.push(db.prepare(`DELETE FROM release_credits WHERE ${inRoles} AND track_id IN (SELECT value FROM json_each(?4))`).bind(r.id, key, rj, JSON.stringify(drop)));
  if (whole) undone.push(db.prepare(`DELETE FROM release_credits WHERE ${inRoles} AND track_id IS NOT NULL AND NOT (status = 'confirmed' AND user_id <> ?4) AND status <> 'declined'`).bind(r.id, key, rj, user.id));
  else if (add.length) undone.push(db.prepare(`DELETE FROM release_credits WHERE ${inRoles} AND track_id IS NULL AND NOT (status = 'confirmed' AND user_id <> ?4) AND status <> 'declined'`).bind(r.id, key, rj, user.id));
  if (detail && roles.includes('instrumentalist') && (await creditsReady(db)))
    undone.push(db.prepare(`UPDATE release_credits SET detail = ?3 WHERE release_id = ?1 AND ${same} AND role = 'instrumentalist' AND ${whole ? 'track_id IS NULL AND ?4 IS NOT NULL' : 'track_id IN (SELECT value FROM json_each(?4))'}`).bind(r.id, key, detail, JSON.stringify(add)));
  const res = undone.length ? await db.batch(undone) : [];
  await keepArtist(db, r, user);
  if (asks && added) await ask(env, user, r, who.userId!, origin, first);
  await settleCredits(db, r.id);
  return { added, removed: res.slice(0, drop.length ? 1 : 0).reduce((n, x) => n + (x.meta.changes ?? 0), 0), asked: asks && added > 0, name: who.name };
}

/** A work always has its artist: when its last project-wide one goes while songs carry one, nothing is needed; with none at all, the owner is it. */
async function keepArtist(db: D1Database, r: Rel, user: SessionUser) {
  const me = await profile(db, user.id);
  if (!me) return;
  await db.prepare(`INSERT INTO release_credits (id, release_id, role, user_id, name, status, created_by, created_at, responded_at)
      SELECT ?1, ?2, 'primary-artist', ?3, ?4, 'confirmed', ?3, ?5, ?5 WHERE NOT EXISTS (SELECT 1 FROM release_credits WHERE release_id = ?2 AND status <> 'declined')`).bind(randomId(), r.id, user.id, me.name, now()).run();
}

/** The owner takes credits off their release. */
export async function removeCredits(env: Env, user: SessionUser, id: unknown, ids: unknown) {
  const db = env.DB, r = await owned(db, user, id), list = (Array.isArray(ids) ? ids : [ids]).map((x) => str(x, 40)).filter(Boolean).slice(0, LIMITS.credits);
  const res = await db.prepare('DELETE FROM release_credits WHERE release_id = ? AND id IN (SELECT value FROM json_each(?))').bind(r.id, JSON.stringify(list)).run();
  if (!res.meta.changes) throw new HttpError(404, 'That credit is already gone.');
  await keepArtist(db, r, user);
  await settleCredits(db, r.id);
}

/** Gives other songs the same people one song has. A member is asked about each new song, in one request. */
export async function copySong(env: Env, user: SessionUser, id: unknown, body: { from?: unknown; to?: unknown }, origin: string) {
  const db = env.DB, r = await owned(db, user, id);
  await limit(db, `credit-edit:${user.id}`, 300, 10 * 60_000);
  const songs = await songsOf(db, r.id), [from] = songIds([body.from], songs), to = songIds(body.to, songs).filter((x) => x !== from);
  if (!from || !to.length) throw new HttpError(400, 'Choose which songs to copy to.');
  const people = new Map<string, CreditRow[]>();
  for (const c of (await rowsOf(db, r.id)).filter((x) => x.trackId === from && x.status !== 'declined' && !isAsk(x, r.owner_user_id))) people.set(personKey(c), [...(people.get(personKey(c)) ?? []), c]);
  let added = 0;
  for (const mine of people.values()) {
    const c = mine[0]!, other = !!c.userId && c.userId !== user.id;
    if (other && ((await isBlockedEitherWay(db, user.id, c.userId!)) || !user.emailVerified)) continue;
    const first = other && !(await waiting(db, r, c.userId!));
    const n = await put(env, r, user.id, { userId: c.userId, name: c.name, status: other ? 'pending' : c.userId ? 'confirmed' : 'unlinked' },
      to.flatMap((trackId) => mine.map((x) => ({ trackId, role: x.role, detail: x.detail ?? '' }))));
    added += n;
    if (n && other) await ask(env, user, r, c.userId!, origin, first);
  }
  return { added };
}

/** "This name is this member": every credit under exactly that name becomes theirs to confirm. The name comes back if they say it isn't them. */
export async function linkName(env: Env, user: SessionUser, id: unknown, body: { name?: unknown; handle?: unknown }, origin: string) {
  const db = env.DB, r = await owned(db, user, id), from = named(body.name), who = await member(db, user, r, { handle: str(body.handle, 40) });
  if (who.status === 'pending' && (await db.prepare("SELECT 1 FROM release_credits WHERE release_id = ? AND user_id = ? AND status = 'pending' AND created_by = user_id LIMIT 1").bind(r.id, who.userId).first()))
    throw new HttpError(409, `${who.name} has already asked to be credited here. Answer that first.`);
  const other = who.status === 'pending', first = other && !(await waiting(db, r, who.userId!)), t = now();
  if (other) await limit(db, `credit-request:${user.id}`, 100, DAY);
  const was = (await creditsReady(db)) ? ', was_name = name' : '';
  const [res, twin] = await db.batch([
    db.prepare(`UPDATE OR IGNORE release_credits SET user_id = ?3, name = ?4, status = ?5, created_by = ?6, responded_at = ?7${was} WHERE release_id = ?1 AND user_id IS NULL AND lower(name) = lower(?2)`)
      .bind(r.id, from.name, who.userId, who.name, who.status, user.id, other ? null : t),
    // What is left under the name is a credit that member already has.
    db.prepare(`DELETE FROM release_credits WHERE release_id = ?1 AND user_id IS NULL AND lower(name) = lower(?2)
        AND EXISTS (SELECT 1 FROM release_credits c WHERE c.release_id = ?1 AND c.user_id = ?3 AND c.status IN ('confirmed', 'pending') AND c.role = release_credits.role AND c.track_id IS release_credits.track_id)`).bind(r.id, from.name, who.userId),
  ]);
  if (!res!.meta.changes && !twin!.meta.changes) throw new HttpError(404, 'Nobody is credited under that name any more.');
  if (other && res!.meta.changes) await ask(env, user, r, who.userId!, origin, first);
  return { asked: other, name: who.name };
}

// ---------- the credited member ----------

/** A credit that isn't the member's: gone from their side. A name that was pointed at them goes back to being a name. */
const REFUSE = "UPDATE release_credits SET status = 'declined', responded_at = ?1 WHERE id IN (SELECT value FROM json_each(?2)) AND user_id = ?3 AND status <> 'declined'";

/** The member answers what a release credits them with: all of it, or the credits named. Their own requests are the owner's to answer. */
export async function answerCredits(env: Env, user: SessionUser, releaseId: unknown, action: unknown, only?: string[], single = false) {
  const db = env.DB, r = await db.prepare('SELECT * FROM releases WHERE id = ?').bind(str(releaseId, 40)).first<Rel>();
  if (!r) throw new HttpError(404, 'Credit not found.');
  if (action !== 'confirm' && action !== 'decline') throw new HttpError(400, 'Unknown action.');
  const { results } = await db.prepare('SELECT id, status, created_by FROM release_credits WHERE release_id = ? AND user_id = ?').bind(r.id, user.id).all<{ id: string; status: string; created_by: string | null }>();
  const mineToAsk = (c: { created_by: string | null }) => c.created_by === user.id && r.owner_user_id !== user.id;
  const rows = results.filter((c) => (only ? only.includes(c.id) && (single || c.status === 'pending' && !mineToAsk(c)) : c.status === 'pending' && !mineToAsk(c)));
  if (!rows.length) throw new HttpError(404, 'Credit not found.');
  const t = now();
  if (action === 'confirm') {
    if (r.owner_user_id !== user.id && (await isBlockedEitherWay(db, user.id, r.owner_user_id))) throw new HttpError(404, 'Credit not found.');
    const ok = rows.filter((c) => c.status !== 'confirmed' && !mineToAsk(c));
    if (!ok.length) throw new HttpError(400, rows.some((c) => c.status === 'pending') ? 'The owner of this release answers that.' : 'This credit is already confirmed.');
    const ids = JSON.stringify(ok.map((c) => c.id));
    await db.batch([
      db.prepare("UPDATE release_credits SET status = 'confirmed', responded_at = ?1 WHERE id IN (SELECT value FROM json_each(?2)) AND user_id = ?3").bind(t, ids, user.id),
      // The owner moved a confirmed role from the whole release to songs (or back): the yes to the new place retires the old one.
      db.prepare(`DELETE FROM release_credits WHERE release_id = ?1 AND user_id = ?2 AND status = 'confirmed' AND id NOT IN (SELECT value FROM json_each(?3))
          AND EXISTS (SELECT 1 FROM release_credits c WHERE c.id IN (SELECT value FROM json_each(?3)) AND c.user_id = ?2 AND c.role = release_credits.role AND (c.track_id IS NULL) <> (release_credits.track_id IS NULL))`).bind(r.id, user.id, ids),
    ]);
  } else {
    // A credit they put there themselves is simply taken back; one somebody gave them is remembered as declined, so they aren't asked again.
    const own = rows.filter(mineToAsk).map((c) => c.id), given = JSON.stringify(rows.filter((c) => !mineToAsk(c)).map((c) => c.id)), jobs = [db.prepare('DELETE FROM release_credits WHERE id IN (SELECT value FROM json_each(?)) AND user_id = ?').bind(JSON.stringify(own), user.id)];
    if (await creditsReady(db)) jobs.push(db.prepare(`INSERT OR IGNORE INTO release_credits (id, release_id, track_id, role, user_id, name, status, note, created_by, created_at, source, source_id, detail)
        SELECT id || '-n', release_id, track_id, role, NULL, was_name, 'unlinked', '', created_by, created_at, source, source_id, detail FROM release_credits
        WHERE id IN (SELECT value FROM json_each(?1)) AND user_id = ?2 AND status = 'pending' AND was_name IS NOT NULL`).bind(given, user.id));
    jobs.push(db.prepare(REFUSE).bind(t, given, user.id));
    await db.batch(jobs);
  }
  await audit(db, user.id, `credit.${action}`, { release: r.id, n: rows.length });
  await settleCredits(db, r.id);
  // The person who asked hears a yes. A no is silent, as everywhere on Opus.
  if (action === 'confirm') await notify(env, r.owner_user_id, 'credit_accepted', user.id, r.id, { title: r.title, href: '/r/' + r.id }, { once: true });
}

export async function respondToCredit(env: Env, user: SessionUser, creditId: string, action: unknown) {
  const c = await env.DB.prepare('SELECT id, release_id FROM release_credits WHERE id = ? AND user_id = ?').bind(str(creditId, 40), user.id).first<{ id: string; release_id: string }>();
  if (!c) throw new HttpError(404, 'Credit not found.');
  return answerCredits(env, user, c.release_id, action, [c.id], true);
}

export interface CreditRequest { releaseId: string; releaseTitle: string; releaseStatus: string; coverKey: string | null; what: string; note: string; from: string; fromHandle: string | null; at: number; ids: string[] }

/** What waits for this member's yes, one entry per release. */
export async function myCreditRequests(db: D1Database, userId: string): Promise<CreditRequest[]> {
  const { results } = await db.prepare(`
    SELECT c.id, c.role, c.note, c.created_at, c.name, c.created_by, t.id AS track_id, t.title AS track_title, t.position, r.id AS release_id, r.title AS release_title, r.status AS release_status, r.cover_key,
           (SELECT COUNT(*) FROM release_tracks x WHERE x.release_id = r.id) AS total,
           p.display_name AS from_name, CASE WHEN p.status = 'published' THEN p.handle END AS from_handle
    FROM release_credits c JOIN releases r ON r.id = c.release_id
    LEFT JOIN release_tracks t ON t.id = c.track_id
    LEFT JOIN profiles p ON p.owner_user_id = r.owner_user_id AND p.kind = 'musician'
    WHERE c.user_id = ?1 AND c.status = 'pending' AND c.created_by IS NOT ?1
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ?1 AND b.blocked_id = r.owner_user_id) OR (b.blocker_id = r.owner_user_id AND b.blocked_id = ?1))
    ORDER BY c.created_at DESC LIMIT 1000`).bind(userId)
    .all<{ id: string; role: string; note: string; created_at: number; name: string; created_by: string | null; track_id: string | null; track_title: string | null; position: number | null; release_id: string; release_title: string; release_status: string; cover_key: string | null; total: number; from_name: string | null; from_handle: string | null }>();
  const by = new Map<string, typeof results>();
  for (const c of results) by.set(c.release_id, [...(by.get(c.release_id) ?? []), c]);
  return [...by.values()].slice(0, 50).map((rows) => {
    const c = rows[0]!, songs = rows.filter((x) => x.track_id).map((x) => ({ id: x.track_id!, position: x.position!, title: x.track_title! }));
    const p = byPerson(rows.map((x) => ({ id: x.id, trackId: x.track_id, role: x.role, name: x.name, status: 'pending', userId, createdBy: x.created_by, handle: null, photoKey: null })), songs)[0]!;
    return { releaseId: c.release_id, releaseTitle: c.release_title, releaseStatus: c.release_status, coverKey: c.cover_key, what: askText(p, c.total), note: rows.find((x) => x.note)?.note ?? '',
      from: c.from_name ?? 'An Opus member', fromHandle: c.from_handle, at: c.created_at, ids: rows.map((x) => x.id) };
  });
}

// ---------- "I worked on this" ----------

export interface ClaimInput { role?: unknown; roles?: unknown; songs?: unknown; detail?: unknown; remove?: unknown }

/**
 * A member puts themselves on a published work. On their own it is theirs to say. On anybody else's it is a request the
 * owner answers, and until then only the two of them see it. Nobody can name themselves the artist of somebody else's release.
 */
export async function claimCredit(env: Env, user: SessionUser, releaseId: string, body: ClaimInput) {
  const db = env.DB, roles = roleList(body.roles ?? body.role);
  const r = await db.prepare("SELECT * FROM releases WHERE id = ? AND status = 'published'").bind(str(releaseId, 40)).first<Rel>(), mine = r?.owner_user_id === user.id;
  if (!r || (!mine && (await isBlockedEitherWay(db, user.id, r.owner_user_id)))) throw new HttpError(404, 'That work isn’t on Opus.');
  if (body.remove === true) {
    await db.prepare(`DELETE FROM release_credits WHERE release_id = ?1 AND user_id = ?2 AND status <> 'declined'${roles.length ? ' AND role IN (SELECT value FROM json_each(?3))' : ' AND ?3 IS NOT NULL'}${mine || roles.length ? '' : " AND status = 'pending' AND created_by = user_id"}`).bind(r.id, user.id, JSON.stringify(roles)).run();
    if (mine) await keepArtist(db, r, user);
    await settleCredits(db, r.id);
    return { ok: true, on: false, asked: false };
  }
  if (!roles.length) throw new HttpError(400, 'Pick what you did on it.');
  const me = await profile(db, user.id);
  if (!me) throw new HttpError(403, 'Set up your Opus profile first, so the credit has a name.');
  if (!mine) {
    if (!(await db.prepare("SELECT 1 FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(user.id).first())) throw new HttpError(403, 'Publish your profile first, so the owner can see who is asking.');
    if (roles.includes('primary-artist')) throw new HttpError(403, 'Only the owner of this release can name its artist. Ask them to add you.');
    if (!user.emailVerified) throw new HttpError(403, 'Confirm your email first.');
  }
  await limit(db, `credit-claim:${user.id}`, 60, DAY);
  const at = Array.isArray(body.songs) && body.songs.length ? songIds(body.songs, await ensureSongs(env, r)) : [null];
  // Said no before, and now says it is theirs after all: that old answer makes way for the request.
  await db.prepare("DELETE FROM release_credits WHERE release_id = ? AND user_id = ? AND status = 'declined'").bind(r.id, user.id).run();
  const detail = tidyName(str(body.detail, 80));
  const n = await put(env, r, user.id, { userId: user.id, name: me.name, status: mine ? 'confirmed' : 'pending' }, roles.flatMap((role) => at.map((trackId) => ({ trackId, role, detail: role === 'instrumentalist' ? detail : '' }))));
  if (n) await audit(db, user.id, 'credit.claimed', { release: r.id, roles });
  if (n && !mine) await notify(env, r.owner_user_id, 'credit_ask', user.id, r.id, { title: r.title, href: `/works/${r.id}/credits` });
  return { ok: true, on: true, asked: !mine };
}

/** The owner answers a member who says they worked on it: exactly the credits they were shown. A yes is the owner's word, so the credit then reads Confirmed. */
export async function answerAsk(env: Env, user: SessionUser, id: unknown, ids: unknown, yes: boolean) {
  const db = env.DB, r = await owned(db, user, id), list = JSON.stringify((Array.isArray(ids) ? ids : []).map((x) => str(x, 40)).slice(0, LIMITS.credits));
  const c = await db.prepare("SELECT user_id, name FROM release_credits WHERE release_id = ?1 AND id IN (SELECT value FROM json_each(?2)) AND user_id = created_by AND user_id <> ?3 AND status = 'pending' LIMIT 1").bind(r.id, list, user.id).first<{ user_id: string; name: string }>();
  if (!c) throw new HttpError(404, 'That request was already answered.');
  if (yes && (await isBlockedEitherWay(db, user.id, c.user_id))) throw new HttpError(404, 'That member isn’t available.');
  const theirs = "release_id = ?1 AND user_id = ?2 AND created_by = ?2 AND status = 'pending' AND id IN (SELECT value FROM json_each(?3))";
  if (!yes) await db.prepare(`DELETE FROM release_credits WHERE ${theirs}`).bind(r.id, c.user_id, list).run();
  else await db.batch([
    // The same name typed for the same thing was a stand-in for the person the owner has just said this is.
    db.prepare(`DELETE FROM release_credits WHERE release_id = ?1 AND user_id IS NULL AND lower(name) = lower(?4)
        AND EXISTS (SELECT 1 FROM release_credits c WHERE c.release_id = ?1 AND c.user_id = ?2 AND c.id IN (SELECT value FROM json_each(?3)) AND c.role = release_credits.role AND c.track_id IS release_credits.track_id)`).bind(r.id, c.user_id, list, c.name),
    db.prepare(`UPDATE release_credits SET status = 'confirmed', created_by = ?4, responded_at = ?5 WHERE ${theirs}`).bind(r.id, c.user_id, list, user.id, now()),
  ]);
  await audit(db, user.id, yes ? 'credit.approved' : 'credit.refused', { release: r.id });
  await settleCredits(db, r.id);
  if (yes) await notify(env, c.user_id, 'credit_approved', user.id, r.id, { title: r.title, href: '/r/' + r.id });
}

// ---------- corrections ----------

export interface Correction { id: string; body: string; song: string; name: string; handle: string | null; at: number }

/** Anyone who can see a release can tell its owner a credit is wrong. Private to the two of them; nothing changes by itself. */
export async function suggestCorrection(env: Env, user: SessionUser, releaseId: unknown, body: { text?: unknown; song?: unknown }) {
  const db = env.DB, r = await db.prepare("SELECT * FROM releases WHERE id = ? AND status = 'published'").bind(str(releaseId, 40)).first<Rel>();
  if (!r || (await isBlockedEitherWay(db, user.id, r.owner_user_id))) throw new HttpError(404, 'That work isn’t on Opus.');
  if (!(await creditsReady(db))) throw new HttpError(503, 'Corrections aren’t available right now.');
  if (r.owner_user_id === user.id) throw new HttpError(400, 'This is your release. Change its credits yourself.');
  if (!user.emailVerified || !(await profile(db, user.id))) throw new HttpError(403, 'Set up your profile and confirm your email first.');
  const text = str(body.text, 600);
  if (text.length < 4) throw new HttpError(400, 'Say what should change.', 'text');
  await limit(db, `credit-fix:${user.id}`, 10, DAY);
  const [song] = body.song ? songIds([body.song], await songsOf(db, r.id)) : [null];
  await db.prepare('INSERT INTO credit_corrections (id, release_id, track_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(randomId(), r.id, song ?? null, user.id, text, now()).run();
  await notify(env, r.owner_user_id, 'credit_correction', user.id, r.id, { title: r.title, href: `/works/${r.id}/credits` });
}
export async function answerCorrection(env: Env, user: SessionUser, id: unknown, correction: unknown, done: boolean) {
  const db = env.DB, r = await owned(db, user, id);
  if (!(await creditsReady(db))) throw new HttpError(404, 'That was already answered.');
  const c = await db.prepare("UPDATE credit_corrections SET status = ?, answered_at = ? WHERE id = ? AND release_id = ? AND status = 'open' RETURNING user_id").bind(done ? 'done' : 'dismissed', now(), str(correction, 40), r.id).first<{ user_id: string }>();
  if (!c) throw new HttpError(404, 'That was already answered.');
  if (done) await notify(env, c.user_id, 'credit_corrected', user.id, r.id, { title: r.title, href: '/r/' + r.id });
}
async function openCorrections(db: D1Database, releaseId: string): Promise<Correction[]> {
  if (!(await creditsReady(db))) return [];
  const { results } = await db.prepare(`SELECT c.id, c.body, c.created_at, t.title AS song, p.display_name, p.handle, p.status FROM credit_corrections c
      LEFT JOIN release_tracks t ON t.id = c.track_id LEFT JOIN profiles p ON p.owner_user_id = c.user_id AND p.kind = 'musician' WHERE c.release_id = ? AND c.status = 'open' ORDER BY c.created_at LIMIT 50`).bind(releaseId)
    .all<{ id: string; body: string; created_at: number; song: string | null; display_name: string | null; handle: string | null; status: string | null }>();
  return results.map((c) => ({ id: c.id, body: c.body, song: c.song ?? '', name: c.display_name ?? 'An Opus member', handle: c.status === 'published' ? c.handle : null, at: c.created_at }));
}

// ---------- the owner's desk, and what public sources say ----------

export interface Desk {
  title: string; songs: { id: string; n: number; title: string }[]; me: { handle: string; name: string };
  credits: { id: string; song: string | null; role: string; name: string; status: string; handle: string | null; photo: string | null; self: boolean; ask: boolean; source: string; detail: string }[];
  found: { at: number; notes: string[]; people: ReturnType<typeof notYet> } | null; canFind: boolean; corrections: Correction[];
}
export async function creditDesk(env: Env, user: SessionUser, id: unknown): Promise<Desk> {
  const db = env.DB, r = await owned(db, user, id), have = await songsOf(db, r.id), me = await profile(db, user.id), ready = await creditsReady(db);
  // Before the songs are on Opus the source's list stands in, by number; the first credit on one of them brings the list over.
  const stand = have.length || r.medium ? [] : displayMeta(await getReleaseMeta(env, r.id, links(r))).tracks;
  const songs = have.length ? have.map((s) => ({ id: s.id, n: s.position, title: s.title })) : stand.length > 1 ? stand.map((t, i) => ({ id: 'p:' + (i + 1), n: i + 1, title: t.title })) : [];
  const [rows, corrections, doc] = await Promise.all([rowsOf(db, r.id), openCorrections(db, r.id), ready ? readFound(env, r.id) : null]);
  return {
    title: r.title, songs, me: { handle: me?.handle ?? '', name: me?.name ?? '' }, corrections, canFind: ready && !r.medium && !!(links(r).spotify || links(r).appleMusic),
    credits: rows.filter((c) => c.status !== 'declined').map((c) => ({ id: c.id, song: c.trackId, role: c.role, name: c.name, status: c.status, handle: c.handle, photo: c.photoKey ? mediaUrl(c.photoKey) : null, self: c.userId === user.id,
      ask: isAsk(c, r.owner_user_id), source: c.source ?? '', detail: c.detail ?? '' })),
    found: doc ? { at: doc.at, notes: doc.notes, people: suggest(doc, have, rows) } : null,
  };
}

export interface FoundDoc { at: number; people: FoundPerson[]; facts: { n: number; title: string }[]; notes: string[]; skip: string[] }
const foundKey = (id: string) => `cimp:v1:${id}`;
const readFound = async (env: Env, id: string) => (await env.WAITLIST.get(foundKey(id), 'json').catch(() => null)) as FoundDoc | null;
const suggest = (doc: FoundDoc, songs: Song[], rows: CreditRow[]) => notYet(doc.people.filter((p) => !doc.skip.includes(p.key)), doc.facts, songs, rows.filter((c) => c.status !== 'declined').map((c) => ({ role: c.role, trackId: c.trackId, name: c.name, sourceId: c.sourceId })));

/** Asks the public sources what they know about this release. The owner's press, never by itself. */
export async function findCredits(env: Env, user: SessionUser, id: unknown) {
  const db = env.DB, r = await owned(db, user, id);
  if (r.medium || !(await creditsReady(db))) throw new HttpError(503, 'Looking for credits isn’t available right now.');
  await limit(db, `credit-find:${user.id}`, 20, 60 * 60_000);
  const songs = await ensureSongs(env, r), { lookUp } = await import('./credit-import'), was = await readFound(env, r.id);
  const { isrcs, ...doc } = await lookUp(env, r.id, r.title, links(r), songs);
  if (isrcs.length) await db.prepare(`UPDATE release_tracks SET isrc = coalesce(isrc, (SELECT json_extract(value, '$.isrc') FROM json_each(?1) WHERE json_extract(value, '$.id') = release_tracks.id))
      WHERE release_id = ?2 AND id IN (SELECT json_extract(value, '$.id') FROM json_each(?1))`).bind(JSON.stringify(isrcs), r.id).run();
  await env.WAITLIST.put(foundKey(r.id), JSON.stringify({ ...doc, skip: was?.skip ?? [] } satisfies FoundDoc), { expirationTtl: 60 * 86_400 });
}

/** The owner keeps what was found: as themselves, as a member (who is asked), as the name it came with, or not at all. */
export async function takeFound(env: Env, user: SessionUser, id: unknown, body: { key?: unknown; all?: unknown; as?: unknown; handle?: unknown }, origin: string) {
  const db = env.DB, r = await owned(db, user, id), doc = await readFound(env, r.id);
  if (!doc || !(await creditsReady(db))) throw new HttpError(404, 'Look for credits again first.');
  await limit(db, `credit-edit:${user.id}`, 300, 10 * 60_000);
  const key = str(body.key, 120), left = suggest(doc, await songsOf(db, r.id), await rowsOf(db, r.id)), take = body.all === true ? left : left.filter((p) => p.key === key);
  if (!take.length) throw new HttpError(404, 'That suggestion is already in place.');
  if (body.as === 'skip') { await env.WAITLIST.put(foundKey(r.id), JSON.stringify({ ...doc, skip: [...new Set([...doc.skip, ...take.map((p) => p.key)])] }), { expirationTtl: 60 * 86_400 }); return { added: 0, asked: false }; }
  const me = body.as === 'me' && body.all !== true ? await profile(db, user.id) : null, handle = body.all === true ? '' : str(body.handle, 40);
  const who: Who | null = me ? { userId: user.id, name: me.name, status: 'confirmed' } : handle ? await member(db, user, r, { handle }) : null;
  if (who?.status === 'pending') await limit(db, `credit-request:${user.id}`, 100, DAY);
  const first = who?.status === 'pending' && !(await waiting(db, r, who.userId!));
  let added = 0;
  for (const p of take) added += await put(env, r, user.id, who ?? named(p.name), p.items.map((i) => ({ trackId: i.trackId, role: i.role, detail: i.detail, source: p.source, sourceId: p.sourceId })));
  if (who) await env.WAITLIST.put(foundKey(r.id), JSON.stringify({ ...doc, skip: [...new Set([...doc.skip, ...take.map((p) => p.key)])] }), { expirationTtl: 60 * 86_400 });
  if (added && who?.status === 'pending') await ask(env, user, r, who.userId!, origin, first);
  return { added, asked: who?.status === 'pending' };
}

/** What one visitor may see of a release's credits. */
export const visibleCredits = <T extends CreditRow>(rows: T[], ownerId: string, viewerId: string | null) => rows.filter((c) => creditShows(c, ownerId, viewerId));
