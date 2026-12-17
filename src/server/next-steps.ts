/**
 * "Every new member should have an obvious next step" (Bogo 2026-12-12). The one thing to do next, worked out from what
 * the member has really done and why they said they came (src/lib/intent.ts). Each step disappears once it is done.
 * Since the 2026-12-14 mobile pass only the first-run steps (`FIRST_RUN`) are drawn, as one compact row (title and a
 * small action, no paragraph): on Discover, and on Home for a member with no profile. `line` stays short for any
 * place that wants one more word. Also here: the quick actions on Discover and the one action of an empty Discover.
 */
import { intentOf, type Intent } from '@/lib/intent';
import { DEMOS_ENABLED } from '@/lib/demos';
import { earlyAccess, invitesLeft } from './access';
import { hasTable } from './schema';
import type { SessionUser } from './session';

export interface Step { key: string; title: string; line: string; href: string; act: string }

const KEY = (userId: string) => `intent:${userId}`;
export async function getIntent(env: Env, userId: string): Promise<Intent | null> {
  try { return intentOf(await env.WAITLIST.get(KEY(userId))); } catch { return null; }
}
export async function setIntent(env: Env, userId: string, key: unknown): Promise<Intent | null> {
  const i = intentOf(key);
  if (i) await env.WAITLIST.put(KEY(userId), i.key);
  return i;
}
export async function demosOn(db: D1Database) { return hasTable(db, 'demos'); }

export async function nextSteps(env: Env, user: SessionUser, max = 3): Promise<{ steps: Step[]; intent: Intent | null; city: string | null }> {
  const db = env.DB;
  const n = async (q: string, ...b: unknown[]) => (await db.prepare(q).bind(...b).first<{ n: number }>().catch(() => null))?.n ?? 0;
  const p = await db.prepare(`SELECT p.id, p.status, p.photo_key, p.bio, (SELECT COALESCE(m.name, pl.name) FROM places pl LEFT JOIN places m ON m.id = pl.metro_id WHERE pl.id = p.place_id) AS city
    FROM profiles p WHERE p.owner_user_id = ? AND p.kind = 'musician'`).bind(user.id).first<{ id: string; status: string; photo_key: string | null; bio: string | null; city: string | null }>().catch(() => null);
  const intent = await getIntent(env, user.id);
  const steps: Step[] = [];
  const add = (s: Step) => { if (!steps.some((x) => x.key === s.key || x.href === s.href)) steps.push(s); };

  if (!p) { add({ key: 'profile', title: 'Set up your profile', line: 'About a minute.', href: '/start', act: 'Start' }); return { steps, intent, city: null }; }
  if (!user.emailConfirmed) add({ key: 'email', title: 'Confirm your email', line: 'Then you can connect.', href: '/start', act: 'Confirm' });
  if (p.status !== 'published') add({ key: 'live', title: p.photo_key ? 'Publish your page' : 'Add a photo to go live', line: 'Only you can see it now.', href: '/account/profile', act: 'Finish' });
  if (steps.length) return { steps: steps.slice(0, max), intent, city: p.city };

  const demos = await demosOn(db);
  const [works, conns, studio, myDemos, sessions] = await Promise.all([
    n('SELECT COUNT(*) AS n FROM releases WHERE owner_user_id = ?', user.id),
    n("SELECT COUNT(*) AS n FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status IN ('pending', 'accepted')", user.id),
    n("SELECT COUNT(*) AS n FROM profiles WHERE owner_user_id = ? AND kind = 'studio'", user.id),
    demos ? n('SELECT COUNT(*) AS n FROM demos WHERE owner_user_id = ?', user.id) : Promise.resolve(0),
    n('SELECT (SELECT COUNT(*) FROM open_sessions WHERE host_user_id = ?1) + (SELECT COUNT(*) FROM open_session_joins WHERE user_id = ?1) AS n', user.id),
  ]);
  const city = p.city;
  const people: Step = { key: 'people', title: city ? `Meet people in ${city}` : 'Meet people near you', line: 'Tap Connect on someone’s page.', href: '/world', act: 'Open World' };
  const work: Step = { key: 'work', title: 'Add your first work', line: 'Search a song, tap what you did.', href: '/works/add', act: 'Add work' };
  const demo: Step = { key: 'demo', title: 'Upload sound', line: 'Private until you share it.', href: '/sounds/new', act: 'Upload' };
  const session: Step = { key: 'session', title: 'Join a session', line: 'Live now, or start your own.', href: '/world?show=sessions', act: 'Sessions' };
  const list: Step = { key: 'list', title: 'List your studio', line: 'Free. You approve bookings.', href: '/business', act: 'List it' };
  const studios: Step = { key: 'studios', title: 'Find a studio', line: 'Rooms by city.', href: '/studios', act: 'Studios' };
  const bio: Step = { key: 'bio', title: 'Add a short bio', line: 'People read it before they connect.', href: '/account/profile', act: 'Add bio' };

  const done: Record<string, boolean> = { people: conns > 0, work: works > 0, demo: !demos || myDemos > 0, session: sessions > 0, list: studio > 0, studios: false, bio: !!(p.bio && p.bio.trim()) };
  // The reason they came leads; then the things that make Opus worth returning to, in the order they pay off.
  const first: Record<string, Step[]> = { create: [people, session], finish: [demo, people], showcase: [work, bio], studio: [studios, people], list: [list], explore: [people] };
  const order = [...(intent ? first[intent.key] ?? [] : []), people, work, demo, session, bio];
  for (const s of order) if (!done[s.key] && !(s.key === 'studios' && intent?.key !== 'studio')) add(s);
  // "Find a studio" is a visit, not a task: offered once at the top for a week's worth of visits is noise, so only while it leads.
  return { steps: steps.slice(0, max), intent, city };
}

/** The steps that make someone a member others can see. Only these are drawn as "next" (see the top of this file). */
export const FIRST_RUN = new Set(['profile', 'email', 'live']);

export interface Action { key: 'demo' | 'session' | 'work' | 'invite' | 'photo' | 'world' | 'profile'; label: string; href: string }
/** What this member can do right now, from what works for them: a page that would only refuse them is not offered. */
export async function quickActions(env: Env, user: SessionUser): Promise<Action[]> {
  const db = env.DB;
  const p = await db.prepare("SELECT status FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(user.id).first<{ status: string }>().catch(() => null);
  const live = p?.status === 'published';
  const [demos, invites] = await Promise.all([
    DEMOS_ENABLED && user.emailVerified ? demosOn(db).catch(() => false) : Promise.resolve(false),
    live && user.role !== 'admin' ? (earlyAccess(env) ? invitesLeft(db, user).catch(() => 0) : Promise.resolve(1)) : Promise.resolve(0),
  ]);
  const out: Action[] = [];
  if (demos && p) out.push({ key: 'demo', label: 'Upload sound', href: '/sounds/new' });
  if (live) out.push({ key: 'session', label: 'Start session', href: '/sessions/new' });
  if (p) out.push({ key: 'work', label: 'Add work', href: '/works/add' });
  if (invites > 0) out.push({ key: 'invite', label: 'Invite', href: '/account/invite' });
  return out;
}

/** The one action of an empty Discover, from the member's state: their profile, then a photo, a first work, a demo, World. */
export async function emptyAction(env: Env, user: SessionUser): Promise<Action> {
  const db = env.DB;
  const p = await db.prepare("SELECT photo_key FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(user.id).first<{ photo_key: string | null }>().catch(() => null);
  if (!p) return { key: 'profile', label: 'Set up your profile', href: '/start' };
  if (!p.photo_key) return { key: 'photo', label: 'Add a photo', href: '/account/profile' };
  const works = (await db.prepare('SELECT COUNT(*) AS n FROM releases WHERE owner_user_id = ?').bind(user.id).first<{ n: number }>().catch(() => null))?.n ?? 0;
  if (!works) return { key: 'work', label: 'Add your first work', href: '/works/add' };
  if (DEMOS_ENABLED && user.emailVerified && (await demosOn(db).catch(() => false))) return { key: 'demo', label: 'Upload sound', href: '/sounds/new' };
  return { key: 'world', label: 'Explore World', href: '/world' };
}
