import type { APIRoute } from 'astro';
import { liveStatus, myStatus, saveStatus } from '@/server/status';
import { modesFor } from '@/server/online';
import { marksFor } from '@/server/presence';
import { getMyProfile } from '@/server/profiles';
import { fail, json, readJson, HttpError } from '@/server/util';

export const prerender = false;

const mine = async (env: Env, userId: string) => {
  const p = await getMyProfile(env.DB, userId);
  return p && p.status === 'published' ? p.id : null;
};

/** GET: who is online, today's notes, which studios are open. Also the heartbeat: a signed-in call marks them seen. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const env = locals.runtime.env;
    const all = await liveStatus(env);
    // What members are creating is for members: a visitor never sees Session names or who is in them.
    // Cut down for this viewer: each member's own setting, then private Sessions told only as "in a private Session".
    let live = { ...all, creating: locals.user ? await marksFor(env.DB, all.creating, locals.user.id) : {} };
    // Someone blocked either way never sees the other's Online dot, note or Session activity.
    if (locals.user) {
      const { results } = await env.DB.prepare(`SELECT p.id FROM blocks k JOIN profiles p
          ON p.owner_user_id = CASE WHEN k.blocker_id = ?1 THEN k.blocked_id ELSE k.blocker_id END
        WHERE k.blocker_id = ?1 OR k.blocked_id = ?1 LIMIT 2000`).bind(locals.user.id).all<{ id: string }>().catch(() => ({ results: [] as { id: string }[] }));
      if (results.length) {
        const hide = new Set(results.map((r) => r.id));
        const keep = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !hide.has(k)));
        live = { ...live, online: live.online.filter((id) => !hide.has(id)), notes: keep(live.notes), creating: keep(live.creating) };
      }
    }
    // Do Not Disturb and Away, told only about the viewer's own connections who are shown online to them.
    if (locals.user) live = { ...live, modes: await modesFor(env, locals.user.id, live.online) } as typeof live;
    if (!locals.user || !url.searchParams.has('me')) return json(live);
    return json({ ...live, me: await myStatus(env, locals.user.id, await mine(env, locals.user.id)) });
  } catch (e) { return fail(e); }
};

/** POST { note?, showOnline?, showActivity?, activity?: 'all' | 'connections' | 'none' }: the member's own status. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in first.');
    const env = locals.runtime.env;
    return json({ me: await saveStatus(env, locals.user.id, await mine(env, locals.user.id), await readJson(request)) });
  } catch (e) { return fail(e); }
};
