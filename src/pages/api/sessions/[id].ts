import type { APIRoute } from 'astro';
import { actOnSession } from '@/server/open-sessions';
import { callPeople, pullMe, removeFromCall, setRoomLock } from '@/server/discord-link';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST { action: join | leave | accept | decline | cancel | lock | unlock, userId? }. The host approves each person. */
export const POST: APIRoute = async ({ locals, request, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson<{ action?: unknown; userId?: unknown }>(request);
    // The host locks or unlocks the call in Discord from here.
    if (body.action === 'lock' || body.action === 'unlock') return json(await setRoomLock(locals.runtime.env, locals.user, params.id ?? '', body.action === 'lock'));
    if (body.action === 'pull') return json(await pullMe(locals.runtime.env, locals.user, params.id ?? ''));
    if (body.action === 'remove-from-call') return json(await removeFromCall(locals.runtime.env, locals.user, params.id ?? '', body.userId));
    return json(await actOnSession(locals.runtime.env, locals.user, params.id ?? '', body.action, body.userId));
  } catch (e) { return fail(e); }
};

/** GET: who is in the session's call right now (signed-in members only). `{ members: [], others: [] }` when nobody or no call. */
export const GET: APIRoute = async ({ locals, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const id = String(params.id ?? '').slice(0, 40);
    // Invite-only sessions are seen by their own people only.
    const row = await locals.runtime.env.DB.prepare("SELECT s.host_user_id, s.visibility, (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?2 AND j.status = 'accepted') AS inside FROM open_sessions s WHERE s.id = ?1")
      .bind(id, locals.user.id).first<{ host_user_id: string; visibility: string | null; inside: number | null }>().catch(() => null);
    if (!row || (row.visibility === 'invite' && row.host_user_id !== locals.user.id && !row.inside)) return json({ members: [], others: [] });
    return json((await callPeople(locals.runtime.env, id)) ?? { members: [], others: [] });
  } catch (e) { return fail(e); }
};
