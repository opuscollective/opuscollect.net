import type { APIRoute } from 'astro';
import { setIntent } from '@/server/next-steps';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST /api/intent { intent }: why the member came (src/lib/intent.ts). Private; shapes Home's next step only. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const b = await readJson<{ intent?: unknown }>(request, 500);
    // Skip on "What first?" is an answer too: it is remembered so the question is never asked again.
    if (b.intent === 'skip') { await locals.runtime.env.WAITLIST.put('intent:' + locals.user.id, 'skip'); return json({ ok: true }); }
    const i = await setIntent(locals.runtime.env, locals.user.id, b.intent);
    if (!i) throw new HttpError(400, 'Choose one.');
    return json({ ok: true, href: i.href });
  } catch (e) { return fail(e); }
};
