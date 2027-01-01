import type { APIRoute } from 'astro';
import { labHere, passFor, removeOne, runStep } from '@/server/lab/community';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;
/** The example community (src/server/lab/community.ts). Previews and local builds only; a 404 on production. Signed in only. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    const env = locals.runtime.env;
    if (!labHere(env)) return new Response(null, { status: 404 });
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const b = await readJson<Record<string, unknown>>(request, 1_000);
    if (b.action === 'step') return json(await runStep(env, locals.user, b.i));
    if (b.action === 'remove') return json(await removeOne(env));
    if (b.action === 'open') return json(await passFor(env, locals.user, b.who));
    throw new HttpError(400, 'Unknown action.');
  } catch (e) { return fail(e); }
};
