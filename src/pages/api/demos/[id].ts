import type { APIRoute } from 'astro';
import { postNote, removeDemo, removeNote, setFollow, updateDemo } from '@/server/demos';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** POST /api/demos/:id { follow: boolean } follows or unfollows; { body } adds a comment; { stage, note?, finishedUrl?, needs? } is the owner's update. */
export const POST: APIRoute = async ({ locals, request, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const b = await readJson(request, 8_000);
    const db = locals.runtime.env.DB, id = params.id ?? '';
    return json('follow' in b ? await setFollow(db, locals.user, id, b.follow) : 'body' in b ? await postNote(db, locals.user, id, b) : await updateDemo(db, locals.user, id, b));
  } catch (e) { return fail(e); }
};

/** DELETE /api/demos/:id takes the demo down; ?note=<id> removes one comment. */
export const DELETE: APIRoute = async ({ locals, params, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const note = url.searchParams.get('note');
    return json(note ? await removeNote(locals.runtime.env.DB, locals.user, params.id ?? '', note) : await removeDemo(locals.runtime.env, locals.user, params.id ?? ''));
  } catch (e) { return fail(e); }
};
