import type { APIRoute } from 'astro';
import { createRequest, listRequests, sessionRequestsReady } from '@/server/session-requests';
import { getAvailability } from '@/server/availability';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** GET: { incoming, outgoing, confirmed, closed } for the signed-in member. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    if (!(await sessionRequestsReady(env.DB))) return json({ ready: false, incoming: [], outgoing: [], confirmed: [], closed: [] });
    const mine = await getAvailability(env, locals.user.id);
    return json({ ready: true, ...(await listRequests(env.DB, locals.user.id, mine.status === 'off' && !mine.weekly.length ? null : mine.tz)) });
  } catch (e) { return fail(e); }
};

/** POST { to: handle, type, mode: remote | in_person, start: UTC ms, minutes, location?, details?, refKind?: demo | work, refId? }. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await createRequest(locals.runtime.env, locals.user, await readJson(request)), { status: 201 });
  } catch (e) { return fail(e); }
};
