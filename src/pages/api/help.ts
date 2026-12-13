import type { APIRoute } from 'astro';
import { closeNote, logClientError, sendNote } from '@/server/help';
import { HttpError, clientIp, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * POST /api/help { kind: 'problem'|'idea'|'other', body, page }: a member tells Opus something.
 * POST /api/help { error: true, message, page }: a browser reports a script error (signed in or not).
 * POST /api/help { close: <id> }: an admin marks a note handled.
 */
export const POST: APIRoute = async ({ locals, request, url }) => {
  try {
    const env = locals.runtime.env;
    const b = await readJson<Record<string, unknown>>(request, 6_000);
    if (b.error === true) { await logClientError(env, locals.user?.id ?? null, b, clientIp(request)); return json({ ok: true }); }
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    if (typeof b.close === 'string') {
      if (locals.user.role !== 'admin') throw new HttpError(403, 'Admins only.');
      return json(await closeNote(env.DB, b.close));
    }
    return json(await sendNote(env, locals.user.id, b, url.origin));
  } catch (e) { return fail(e); }
};
