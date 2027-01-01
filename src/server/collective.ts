/**
 * Opus Collective on the server: membership (established once, when a profile is completed) and the few real numbers
 * its page and its landmark show. Everything here is safe before migration 0058 is on a database: membership then
 * follows the profile's own state and nothing is recorded.
 *
 * Membership grants nothing. No access check, role or admin rule may read org_memberships.
 */
import { COLLECTIVE, type CollectiveFacts } from '../lib/collective.ts';
import { confirmedOwner, hiddenOwners, revokedOwners } from './directory.ts';
import { narrowed } from './identity.ts';
import { maySee } from '../lib/profile-identity.ts';
import { hasInWorld, hasTable } from './schema.ts';
import { population } from './population.ts';
import { liveStatus } from './status.ts';
import { liveSummary } from './live.ts';
import { mediaUrl } from './profiles.ts';
import { now } from './util.ts';

const ready = (db: D1Database) => hasTable(db, 'org_memberships');

/**
 * A member completed their profile: they are in Opus Collective from now on. Called at the two places a profile is
 * published (profiles.ts). Once per person: a second publish changes nothing. Someone who had already published before
 * (this was not their first time) is recorded without a welcome still to come. Never stops a publish from succeeding.
 */
export async function joinCollective(db: D1Database, userId: string): Promise<void> {
  try {
    if (!(await ready(db))) return;
    const t = now();
    await db.prepare(`INSERT OR IGNORE INTO org_memberships (org_id, user_id, joined_at, source, welcomed_at)
      SELECT ?1, ?2, COALESCE((SELECT MIN(a.created_at) FROM audit_log a WHERE a.user_id = ?2 AND a.action = 'profile.published'), ?3), 'profile', CASE WHEN (SELECT COUNT(*) FROM audit_log a WHERE a.user_id = ?2 AND a.action = 'profile.published') > 1 THEN ?3 END`)
      .bind(COLLECTIVE.id, userId, t).run();
  } catch (e) { console.error('joinCollective', e); }
}

const isPublished = (db: D1Database, userId: string) =>
  db.prepare("SELECT created_at FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first<{ created_at: number }>();

/**
 * Whether this person is a member today, and since when. Membership follows the profile: a profile taken down is not
 * shown as a member, and the record (with its first date) is waiting when it comes back. A member from before the
 * table existed is recorded the first time they look, with the date they first published.
 */
export async function membership(db: D1Database, userId: string): Promise<{ since: number | null } | null> {
  const p = await isPublished(db, userId);
  if (!p) return null;
  if (!(await ready(db))) return { since: null };
  const read = () => db.prepare('SELECT joined_at FROM org_memberships WHERE org_id = ? AND user_id = ?').bind(COLLECTIVE.id, userId).first<{ joined_at: number }>();
  let row = await read();
  if (!row) {
    await db.prepare(`INSERT OR IGNORE INTO org_memberships (org_id, user_id, joined_at, source, welcomed_at)
      SELECT ?1, ?2, COALESCE((SELECT MIN(a.created_at) FROM audit_log a WHERE a.user_id = ?2 AND a.action = 'profile.published'), ?3), 'existing', ?4`)
      .bind(COLLECTIVE.id, userId, p.created_at, now()).run();
    row = await read();
  }
  return { since: row?.joined_at ?? null };
}

/** The welcome belongs to the moment of joining: past a day it is too late to be one, so it is never due again. */
const WELCOME_WINDOW = 24 * 60 * 60 * 1000;
/** Whether the welcome is still to be shown: a member who has just completed their profile and has not seen it. */
export async function welcomeDue(db: D1Database, userId: string): Promise<boolean> {
  if (!(await ready(db))) return false;
  return !!(await db.prepare('SELECT 1 AS ok FROM org_memberships WHERE org_id = ? AND user_id = ? AND welcomed_at IS NULL AND joined_at > ?').bind(COLLECTIVE.id, userId, now() - WELCOME_WINDOW).first().catch(() => null));
}
/** The welcome was shown or skipped. It is never due again. */
export async function markWelcomed(db: D1Database, userId: string): Promise<void> {
  if (!(await ready(db))) return;
  await db.prepare('UPDATE org_memberships SET welcomed_at = ?3 WHERE org_id = ?1 AND user_id = ?2 AND welcomed_at IS NULL').bind(COLLECTIVE.id, userId, now()).run();
}

/** The people World lists: published, confirmed or invited, "Show me in World" on. The same rule as publicMusicians. */
async function listed(db: D1Database) {
  return `p.kind = 'musician' AND p.status = 'published' ${(await hasInWorld(db)) ? 'AND p.in_world = 1' : ''} ${await confirmedOwner(db, 'p.owner_user_id')}
    AND p.owner_user_id NOT IN (SELECT value FROM json_each(?1))`;
}

let memo: { at: number; v: CollectiveFacts } | null = null;
/**
 * The numbers, the same for every member (a number that changed with who you have blocked, or who has blocked you, would
 * say so). Places are counted only as far as each member shows theirs: a hidden place is in neither count, a region-only
 * one is never in Birmingham's. Invisible members are not online. Private Sessions are not counted.
 */
export async function collectiveFacts(env: Env, t = Date.now()): Promise<CollectiveFacts> {
  if (memo && t - memo.at < 30_000 && t >= memo.at) return memo.v;
  const db = env.DB;
  // How many people, in the world and in Birmingham, is Opus Population: counted in one place (population.ts).
  const [pop, gone, online, live] = await Promise.all([
    population(env),
    revokedOwners(env),
    liveStatus(env, t).then((s) => s.online).catch(() => [] as string[]),
    liveSummary(env).then((l) => l.total).catch(() => 0),
  ]);
  const r = await db.prepare(`SELECT COUNT(DISTINCT CASE WHEN COALESCE(p.location_visibility, 'city') <> 'hidden' THEN pl.country END) AS countries,
      SUM(CASE WHEN p.id IN (SELECT value FROM json_each(?2)) THEN 1 ELSE 0 END) AS online
    FROM profiles p LEFT JOIN places pl ON pl.id = p.place_id WHERE ${await listed(db)}`)
    .bind(JSON.stringify([...gone]), JSON.stringify(online)).first<{ countries: number; online: number | null }>();
  const v = { members: pop.world, countries: r?.countries ?? 0, birmingham: pop.cities.find((c) => c.id === COLLECTIVE.founded.metroId)?.n ?? 0, online: r?.online ?? 0, live };
  memo = { at: t, v };
  return v;
}

export interface NewMember { id: string; name: string; href: string; photo: string | null; verified: boolean }
/** The newest people listed, for the page's one row of faces. Nobody blocked either way, and not the reader. */
export async function newestMembers(env: Env, viewerId: string, max = 12): Promise<NewMember[]> {
  const [out, vis] = await Promise.all([hiddenOwners(env, viewerId), narrowed(env.DB)]), hide = new Set(out); hide.add(viewerId);
  const { results } = await env.DB.prepare(`SELECT p.id, p.handle, p.display_name, p.photo_key, p.verification FROM profiles p
    WHERE ${await listed(env.DB)} ORDER BY p.created_at DESC LIMIT ?2`).bind(JSON.stringify([...hide]), max * 3)
    .all<{ id: string; handle: string; display_name: string; photo_key: string | null; verification: string | null }>();
  // Someone who keeps the day they joined to themselves is not shown as new.
  return results.filter((r) => { const v = vis.get(r.id); return !v || maySee(v, 'joined', 'all'); }).slice(0, max).map((r) => ({ id: r.id, name: r.display_name, href: '/' + r.handle, photo: mediaUrl(r.photo_key) ?? null, verified: r.verification === 'verified' }));
}
