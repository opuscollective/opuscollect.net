import type { APIRoute } from 'astro';
import { cleanDay, publicAvailability } from '@/server/availability';
import { sessionRequestsReady } from '@/server/session-requests';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET /api/availability/<handle>?minutes=60&from=YYYY-MM-DD&days=14: what a signed-in member may see of another's
 * availability (published free start times only). `{ available: false }` when there is nothing to offer them.
 */
export const GET: APIRoute = async ({ locals, params, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    if (!(await sessionRequestsReady(env.DB))) return json({ available: false });
    const handle = String(params.handle ?? '').replace(/^@/, '').toLowerCase().slice(0, 60);
    const p = await env.DB.prepare("SELECT owner_user_id AS id FROM profiles WHERE handle = ? AND kind = 'musician' AND status = 'published'").bind(handle).first<{ id: string }>();
    const a = p ? await publicAvailability(env, p.id, locals.user.id, { minutes: Number(url.searchParams.get('minutes')) || undefined, from: cleanDay(url.searchParams.get('from')), days: Number(url.searchParams.get('days')) || undefined }) : null;
    return json(a ? { available: true, availability: a.showTz ? a : { ...a, tz: undefined, tzLabel: undefined } } : { available: false });
  } catch (e) { return fail(e); }
};
