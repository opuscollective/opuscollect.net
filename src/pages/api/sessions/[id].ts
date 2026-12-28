import type { APIRoute } from 'astro';
import { actOnSession } from '@/server/open-sessions';
import { pullMe, removeFromCall, setRoomLock } from '@/server/discord-link';
import { describeSession, handOver, lockSaid, muteInRoom, refresh, removeGuest, renameSession, resizeSession } from '@/server/session-control';
import { personCard, roomView } from '@/server/session-room';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;
const PRIVATE = { headers: { 'cache-control': 'private, no-store' } };

/**
 * POST { action, … }: join | leave | accept | decline | remove | invite | uninvite | accept-invite | decline-invite |
 * cancel (end), and the room's own controls, the host's alone: lock | unlock | rename {title} | describe {note} | capacity {people} |
 * mute | unmute | remove {userId | guest} | host {userId}. Every rule is checked on the server; a control answers "ok"
 * only after Discord did. The answer carries the room as it is now (`room`, null once this member can't see it).
 */
export const POST: APIRoute = async ({ locals, request, params }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, user = locals.user, id = String(params.id ?? '').slice(0, 40);
    const later = (p: Promise<unknown>) => locals.runtime.ctx.waitUntil(p.catch((e) => console.error('session later', e)));
    const b = await readJson<{ action?: unknown; userId?: unknown; guest?: unknown; title?: unknown; note?: unknown; people?: unknown }>(request);
    if (b.action === 'pull') return json(await pullMe(env, user, id));
    let out: Record<string, unknown>;
    if (b.action === 'lock' || b.action === 'unlock') { out = await setRoomLock(env, user, id, b.action === 'lock'); lockSaid(env, user, id, b.action === 'lock', later); }
    else if (b.action === 'rename') out = await renameSession(env, user, id, b.title, later);
    else if (b.action === 'describe') out = await describeSession(env, user, id, b.note, later);
    else if (b.action === 'capacity') out = await resizeSession(env, user, id, b.people, later);
    else if (b.action === 'mute' || b.action === 'unmute') out = await muteInRoom(env, user, id, b, b.action === 'mute', later);
    else if (b.action === 'host') out = await handOver(env, user, id, b.userId, later);
    else if (b.action === 'remove' && b.guest) out = await removeGuest(env, user, id, b.guest, later);
    else if (b.action === 'remove-from-call') out = await removeFromCall(env, user, id, b.userId);
    else { out = await actOnSession(env, user, id, b.action, b.userId); refresh(env, id, later); }
    return json({ ...out, room: await roomView(env, user, id, 900).catch(() => null) }, PRIVATE);
  } catch (e) { return fail(e); }
};

/** GET: the Session as this member may see it, with who Discord says is in the call. `{ state: 'gone' }` for one that isn't there, or isn't theirs to know about. */
export const GET: APIRoute = async ({ locals, params, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const who = url.searchParams.get('person');
    if (who) return json(await personCard(locals.runtime.env, locals.user, String(params.id ?? '').slice(0, 40), who), PRIVATE);
    return json((await roomView(locals.runtime.env, locals.user, String(params.id ?? '').slice(0, 40))) ?? { state: 'gone' }, PRIVATE);
  } catch (e) { return fail(e); }
};
