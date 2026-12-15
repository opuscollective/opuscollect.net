import type { APIRoute } from 'astro';
import { addNote, answerRequest, deleteDemo, saveDemo, deleteNote, inviteCollaborator, linkWork, removeCollaborator, requestDemo, setCollaborator, updateDemo, withdrawRequest } from '@/server/demos';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * POST { action, ... } on one Demo. Every action checks who is asking on the server.
 * request { kind: 'contribute' | 'session', note } · withdraw { requestId } · accept | decline { requestId } (owner)
 * invite { handle } · access { userId, canDownload?, canContribute? } · remove { userId } (owner) · leave
 * save { on, k? } (a member who may listen; private to them) · note { body, fileId?, k? } · request also takes k (the private-link token) · unnote { noteId } · work { workId | null } (owner)
 */
export const POST: APIRoute = async ({ locals, params, request }) => {
  try {
    const user = locals.user;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, id = params.id ?? '';
    const b = await readJson<Record<string, unknown>>(request, 8_000);
    switch (b.action) {
      case 'request': return json(await requestDemo(env, user, id, b.kind, b.note, b.k));
      case 'withdraw': return json(await withdrawRequest(env, user, id, b.requestId));
      case 'accept': case 'decline': return json(await answerRequest(env, user, id, b.requestId, b.action === 'accept'));
      case 'invite': return json(await inviteCollaborator(env, user, id, b.handle));
      case 'access': return json(await setCollaborator(env, user, id, b.userId, b));
      case 'remove': return json(await removeCollaborator(env, user, id, b.userId));
      case 'leave': return json(await removeCollaborator(env, user, id, null));
      case 'note': return json(await addNote(env, user, id, b.body, b.fileId, b.k));
      case 'unnote': return json(await deleteNote(env, user, id, b.noteId));
      case 'save': return json(await saveDemo(env, user, id, b.on !== false, b.k));
      case 'work': return json(await linkWork(env, user, id, b.workId));
      default: throw new HttpError(400, 'Unknown action.');
    }
  } catch (e) { return fail(e); }
};

/** PATCH: the owner changes the title, context, needs, audience ('public' | 'connections' | 'link' | 'private'; the older visibility still works), { newLink: true } for a new private link, BPM, key or genre, and a link Demo's { link }. */
export const PATCH: APIRoute = async ({ locals, params, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await updateDemo(locals.runtime.env, locals.user, params.id ?? '', await readJson(request, 8_000)));
  } catch (e) { return fail(e); }
};

/** DELETE: the owner deletes the Demo and every file in it. */
export const DELETE: APIRoute = async ({ locals, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    return json(await deleteDemo(locals.runtime.env, locals.user, params.id ?? ''));
  } catch (e) { return fail(e); }
};
