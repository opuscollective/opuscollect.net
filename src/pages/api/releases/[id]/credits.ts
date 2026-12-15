import type { APIRoute } from 'astro';
import { addCredit, linkName, removeCredit } from '@/server/releases';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * POST { role, trackId?, handle?, name?, note? } adds a credit. With a member handle, they get a request to confirm.
 * `roles` (several) and `tracks` (several track ids) add one row per role and track in one go.
 * POST { remove: creditId } or { remove: [creditIds] } removes them (owner only).
 * POST { link: { name, handle } } says a typed name is that member: its credits become a request to them.
 */
export const POST: APIRoute = async ({ locals, request, params, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson<Record<string, unknown>>(request);
    const id = params.id ?? '';
    if (body.link && typeof body.link === 'object') return json(await linkName(locals.runtime.env, locals.user, id, body.link as Record<string, unknown>));
    if (Array.isArray(body.remove)) { for (const c of body.remove.slice(0, 200)) await removeCredit(locals.runtime.env, locals.user, id, c).catch(() => undefined); return json({ ok: true }); }
    if (body.remove) { await removeCredit(locals.runtime.env, locals.user, id, body.remove); return json({ ok: true }); }
    return json(await addCredit(locals.runtime.env, locals.user, id, body, url.origin));
  } catch (e) { return fail(e); }
};
