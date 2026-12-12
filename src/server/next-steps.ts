/**
 * "Every new member should have an obvious next step" (Bogo 2026-12-12). Home shows the one thing to do next, worked
 * out from what the member has really done and why they said they came (src/lib/intent.ts). Each step disappears
 * once it is done; when nothing is left, nothing is drawn. No tutorial, no checklist of ten things.
 */
import { intentOf, type Intent } from '@/lib/intent';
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

  if (!p) { add({ key: 'profile', title: 'Set up your profile', line: 'A photo, your name, what you do and your city. About a minute.', href: '/start', act: 'Start' }); return { steps, intent, city: null }; }
  if (!user.emailConfirmed) add({ key: 'email', title: 'Confirm your email', line: 'It puts you in World and lets you connect and message.', href: '/start', act: 'Enter the code' });
  if (p.status !== 'published') add({ key: 'live', title: 'Go live in World', line: p.photo_key ? 'Your page is saved as a draft only you can see.' : 'Add a photo of yourself and your page can go public.', href: '/account/profile', act: 'Finish your page' });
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
  const people: Step = { key: 'people', title: city ? `Meet people in ${city}` : 'Meet people near you', line: 'Open someone’s page and tap Connect. That is how working together starts here.', href: '/world', act: 'Open World' };
  const work: Step = { key: 'work', title: 'Add something you’ve worked on', line: 'Search the song, tap what you did. It becomes your résumé.', href: '/works/add', act: 'Add a work' };
  const demo: Step = { key: 'demo', title: 'Upload an unfinished song', line: 'Private until you say otherwise. Say what it needs and the right people can find it.', href: '/demos/new', act: 'Upload a Demo' };
  const session: Step = { key: 'session', title: 'Make music with someone live', line: 'Join a session that is open now, or start your own in two taps.', href: '/world?show=sessions', act: 'See sessions' };
  const list: Step = { key: 'list', title: 'List your studio', line: 'A free page with your rooms and hours. Artists ask to book; you approve.', href: '/business', act: 'List it' };
  const studios: Step = { key: 'studios', title: 'Find a studio', line: 'Rooms you can ask to book, by city.', href: '/studios', act: 'Browse studios' };
  const bio: Step = { key: 'bio', title: 'Say who you are in a line', line: 'A short bio is what people read before they connect.', href: '/account/profile', act: 'Add a bio' };

  const done: Record<string, boolean> = { people: conns > 0, work: works > 0, demo: !demos || myDemos > 0, session: sessions > 0, list: studio > 0, studios: false, bio: !!(p.bio && p.bio.trim()) };
  // The reason they came leads; then the things that make Opus worth returning to, in the order they pay off.
  const first: Record<string, Step[]> = { create: [people, session], finish: [demo, people], showcase: [work, bio], studio: [studios, people], list: [list], explore: [people] };
  const order = [...(intent ? first[intent.key] ?? [] : []), people, work, demo, session, bio];
  for (const s of order) if (!done[s.key] && !(s.key === 'studios' && intent?.key !== 'studio')) add(s);
  // "Find a studio" is a visit, not a task: offered once at the top for a week's worth of visits is noise, so only while it leads.
  return { steps: steps.slice(0, max), intent, city };
}
