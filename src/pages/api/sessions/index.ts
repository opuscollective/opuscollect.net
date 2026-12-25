import type { APIRoute } from 'astro';
import { createSession, findStudios } from '@/server/open-sessions';
import { likelyPeople, roomView } from '@/server/session-room';
import { DEMOS_ENABLED } from '@/lib/demos';
import { demosReady, linkSession } from '@/server/demos';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;
const PRIVATE = { headers: { 'cache-control': 'private, no-store' } };

/** POST: open a session (signed in, published profile). `key` makes a repeated press the same Session. The answer carries the room, so the page becomes it without loading again. */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, body = await readJson(request);
    const made = await createSession(env, locals.user, body, { later: (p) => locals.runtime.ctx.waitUntil(p.catch((e) => console.error('session later', e))) });
    // A Session opened from a Demo carries it. The tie is checked again on the server and grants no file access.
    if (DEMOS_ENABLED && body.demoId && (await demosReady(env.DB))) await linkSession(env, locals.user, body.demoId, made.id, body.demoRequest).catch(() => undefined);
    return json({ ...made, room: await roomView(env, locals.user, made.id, made.again || made.moved ? 900 : 0).catch(() => null) }, PRIVATE);
  } catch (e) { return fail(e); }
};

/** GET ?studios=<words>[&place=<city>]: studios to pick (that city's first). GET ?people=1[&in=<session>]: the connections to invite in one tap. Members only. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    if (url.searchParams.has('people')) return json({ people: await likelyPeople(locals.runtime.env, locals.user, url.searchParams.get('in')) }, PRIVATE);
    return json({ studios: await findStudios(locals.runtime.env, locals.user.id, url.searchParams.get('studios') ?? '', url.searchParams.get('place') ?? '') }, PRIVATE);
  } catch (e) { return fail(e); }
};
