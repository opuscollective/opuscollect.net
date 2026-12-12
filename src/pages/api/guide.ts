import type { APIRoute } from 'astro';
import { cleanSeen, mergeSeen } from '@/lib/guide';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

const KEY = (userId: string) => 'guide:' + userId;

async function read(env: Env, userId: string) {
  try { return cleanSeen(JSON.parse((await env.WAITLIST.get(KEY(userId))) || '{}')); } catch { return {}; }
}

/** GET /api/guide: the guidance this member has already put away ({ id: version }). Private to the member. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ seen: await read(locals.runtime.env, locals.user.id) }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (e) { return fail(e); }
};

/** POST /api/guide { seen: { id: version } }: remember dismissals (merged, never lowered). { reset: true } forgets them. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const b = await readJson<{ seen?: unknown; reset?: unknown }>(request, 4000);
    const env = locals.runtime.env;
    if (b.reset === true) { await env.WAITLIST.delete(KEY(locals.user.id)); return json({ ok: true, seen: {} }); }
    const next = mergeSeen(await read(env, locals.user.id), cleanSeen(b.seen));
    await env.WAITLIST.put(KEY(locals.user.id), JSON.stringify(next));
    return json({ ok: true, seen: next });
  } catch (e) { return fail(e); }
};
