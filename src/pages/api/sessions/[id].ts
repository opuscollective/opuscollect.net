import type { APIRoute } from 'astro';
import { actOnSession } from '@/server/open-sessions';
import { callPeople, pullMe, removeFromCall, roomLock, setRoomLock } from '@/server/discord-link';
import { HttpError, fail, json, readJson } from '@/server/util';
import { activityOpen } from '@/server/status';

export const prerender = false;

/** POST { action: join | leave | accept | decline | remove | cancel | lock | unlock | remove-from-call | pull, userId? }. The host approves each person. */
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

/**
 * GET: the Session's state and who Discord says is in its call right now (signed-in members only).
 * `{ state: 'live' | 'soon' | 'ended' | 'gone', locked, members, others }`. An invite-only Session answers 'gone' to
 * anyone outside it, the same as one that does not exist.
 */
export const GET: APIRoute = async ({ locals, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, id = String(params.id ?? '').slice(0, 40), t = Date.now();
    const none = { state: 'gone' as const, locked: null, members: [], others: [] };
    const row = await env.DB.prepare(`SELECT s.host_user_id, s.visibility, s.status, s.start_at, s.end_at,
        (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?2 AND j.status = 'accepted') AS inside,
        (SELECT 1 FROM open_session_invites i WHERE i.session_id = s.id AND i.user_id = ?2) AS invited FROM open_sessions s WHERE s.id = ?1`)
      .bind(id, locals.user.id).first<{ host_user_id: string; visibility: string | null; status: string; start_at: number; end_at: number | null; inside: number | null; invited: number | null }>().catch(() => null);
    if (!row || (row.visibility === 'invite' && row.host_user_id !== locals.user.id && !row.inside && !row.invited)) return json(none, { headers: { 'cache-control': 'private, no-store' } });
    const state = row.status !== 'open' || (row.end_at ?? row.start_at + 4 * 3_600_000) <= t ? 'ended' : row.start_at > t ? 'soon' : 'live';
    const call = state === 'live' ? await callPeople(env, id).catch(() => null) : null;
    const lock = state === 'ended' ? null : await roomLock(env, id).catch(() => null);
    // Someone outside the Session sees only the people whose own setting shows their activity to everyone (the host is named by the listing itself).
    const insider = row.host_user_id === locals.user.id || !!row.inside;
    const ok = insider ? () => true : await activityOpen(env);
    const members = (call?.members ?? []).filter((m) => m.userId === row.host_user_id || ok(m.userId));
    return json({ state, locked: lock ? lock.locked : null, members, others: insider ? call?.others ?? [] : [] }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};
