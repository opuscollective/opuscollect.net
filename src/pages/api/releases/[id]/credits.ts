import type { APIRoute } from 'astro';
import { addCredit } from '@/server/releases';
import { answerAsk, answerCorrection, answerCredits, copySong, creditDesk, findCredits, linkName, placeCredits, removeCredits, suggestCorrection, takeFound } from '@/server/credits';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** GET: everything the owner's credits page draws. */
export const GET: APIRoute = async ({ locals, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await creditDesk(locals.runtime.env, locals.user, params.id));
  } catch (e) { return fail(e); }
};

/**
 * POST { do, ... }. The owner's: place, remove, copy, link, find, take, ask (answer a member who says they worked on it), fixed
 * (answer a correction); each returns the desk as it now is. A credited member's: answer. Any member's: correct.
 * Without `do`: { role, trackId?, handle?, name?, note? } adds one credit (Find people on the release editor).
 */
export const POST: APIRoute = async ({ locals, request, params, url }) => {
  try {
    const env = locals.runtime.env, user = locals.user, id = params.id ?? '';
    if (!user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson<Record<string, unknown>>(request);
    if (!body.do) return json(await addCredit(env, user, id, body, url.origin));
    if (body.do === 'answer') { await answerCredits(env, user, id, body.action, Array.isArray(body.ids) ? body.ids.map(String) : undefined); return json({ ok: true }); }
    if (body.do === 'correct') { await suggestCorrection(env, user, id, body); return json({ ok: true }); }
    const did = await (async () => {
      switch (body.do) {
        case 'place': return placeCredits(env, user, id, body, url.origin);
        case 'remove': return removeCredits(env, user, id, body.ids);
        case 'copy': return copySong(env, user, id, body, url.origin);
        case 'link': return linkName(env, user, id, body, url.origin);
        case 'find': return findCredits(env, user, id);
        case 'take': return takeFound(env, user, id, body, url.origin);
        case 'ask': return answerAsk(env, user, id, body.ids, body.yes === true);
        case 'fixed': return answerCorrection(env, user, id, body.id, body.done === true);
        default: throw new HttpError(400, 'Unknown action.');
      }
    })();
    return json({ ...(did ?? {}), desk: await creditDesk(env, user, id) });
  } catch (e) { return fail(e); }
};
