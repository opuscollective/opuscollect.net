/** The facts behind First steps (src/lib/first-steps.ts), counted from existing rows. Nothing is stored for it. */
import { FIRST_STEPS_ID, firstSteps, type FirstStep } from '@/lib/first-steps';
import { cleanSeen } from '@/lib/guide';
import { DEMOS_ENABLED } from '@/lib/demos';
import { isMusicSpecialty } from '@/data/specialties';
import { artistLinkOn } from './connected';
import { demosOn, getIntent } from './next-steps';
import type { SessionUser } from './session';

export async function firstStepsFor(env: Env, user: SessionUser, t = Date.now()): Promise<FirstStep[]> {
  if (!user.emailConfirmed) return [];
  const seen = await env.WAITLIST.get('guide:' + user.id).then((v) => cleanSeen(JSON.parse(v || '{}'))).catch(() => ({} as Record<string, number>));
  if (seen[FIRST_STEPS_ID]) return [];
  const db = env.DB;
  const p = await db.prepare(`SELECT p.id, p.primary_specialty AS spec, (SELECT COALESCE(m.name, pl.name) FROM places pl LEFT JOIN places m ON m.id = pl.metro_id WHERE pl.id = p.place_id) AS city
    FROM profiles p WHERE p.owner_user_id = ? AND p.kind = 'musician' AND p.status = 'published'`).bind(user.id).first<{ id: string; spec: string; city: string | null }>();
  if (!p) return [];
  const sounds = DEMOS_ENABLED && (await demosOn(db));
  const n = async (q: string, ...b: unknown[]) => (await db.prepare(q).bind(...b).first<{ n: number }>())?.n ?? 0;
  const [works, soundCount, photos, accepted, asked, sessions, intent] = await Promise.all([
    n('SELECT COUNT(*) AS n FROM releases WHERE owner_user_id = ?', user.id),
    sounds ? n('SELECT COUNT(*) AS n FROM demos WHERE owner_user_id = ?', user.id) : 0,
    n('SELECT COUNT(*) AS n FROM profile_gallery WHERE profile_id = ?', p.id),
    n("SELECT COUNT(*) AS n FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status = 'accepted'", user.id),
    n("SELECT COUNT(*) AS n FROM connections WHERE requester_id = ? AND status = 'pending'", user.id),
    // A Session that has started, was not canceled, and that they hosted or were let into. One still to come is not done yet.
    n(`SELECT COUNT(*) AS n FROM open_sessions s WHERE s.status <> 'canceled' AND s.start_at <= ?2
       AND (s.host_user_id = ?1 OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?1 AND j.status = 'accepted'))`, user.id, t),
    getIntent(env, user.id),
  ]);
  return firstSteps({ live: true, music: isMusicSpecialty(p.spec), releases: artistLinkOn(env), sounds, city: p.city ?? '', works, soundCount, photos, accepted, asked, sessions }, intent?.key);
}
