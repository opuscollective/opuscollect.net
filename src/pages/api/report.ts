import type { APIRoute } from 'astro';
import { isModerator } from '@/server/chat';
import { report, resolveReport } from '@/server/reports';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * POST /api/report { kind: 'profile'|'work'|'demo'|'session'|'post'|'comment', id, reason, note }: a member reports something.
 * POST /api/report { resolve: <report id>, action: 'hide'|'dismiss' }: a moderator answers it.
 */
export const POST: APIRoute = async ({ locals, request, url }) => {
  try {
    const user = locals.user;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    const b = await readJson<Record<string, unknown>>(request, 6_000);
    if (typeof b.resolve === 'string') {
      if (!(await isModerator(env.DB, user.id, user.role))) throw new HttpError(403, 'Moderators only.');
      return json(await resolveReport(env, user, b.resolve, b.action));
    }
    return json(await report(env, user, b, url.origin));
  } catch (e) { return fail(e); }
};
