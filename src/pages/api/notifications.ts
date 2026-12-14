import type { APIRoute } from 'astro';
import { listNotifications, readNotifications, seenNotifications, setNoticeMail } from '@/server/notify';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** GET /api/notifications: everything waiting for the member or that happened to them, newest first (src/server/notify.ts). */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json({ items: await listNotifications(locals.runtime.env.DB, locals.user.id) });
  } catch (e) { return fail(e); }
};

/** POST /api/notifications { action: 'read', id? }: mark one read, or all. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const b = await readJson<{ action?: unknown; id?: unknown }>(request, 1_000);
    // 'seen': Home was opened, so everything that isn't waiting for an answer is read.
    if (b.action === 'seen') { await seenNotifications(locals.runtime.env.DB, locals.user.id); return json({ ok: true }); }
    if (b.action === 'mail') { await setNoticeMail(locals.runtime.env, locals.user.id, (b as { on?: unknown }).on === true); return json({ ok: true }); }
    if (b.action !== 'read') throw new HttpError(400, 'Unknown action.');
    await readNotifications(locals.runtime.env.DB, locals.user.id, typeof b.id === 'string' ? b.id : undefined);
    return json({ ok: true });
  } catch (e) { return fail(e); }
};
