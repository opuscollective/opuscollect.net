import type { APIRoute } from 'astro';
import { answerRequest, arrange, conversationMessages, isThreadAction, markConversationRead, react, reportDm, sendDm, unsend } from '@/server/messages';
import { inviteToSession, sharesFor } from '@/server/dm-share';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * GET /api/messages/{id}?before=ID   messages, newest last. Opening it marks the conversation read (never a waiting request).
 * GET /api/messages/{id}?share=1     what I can send here: my Sessions, my sounds, my releases
 */
export const GET: APIRoute = async ({ locals, params, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, id = params.id ?? '';
    if (url.searchParams.has('share')) return json(await sharesFor(env, locals.user, id));
    return json(await conversationMessages(env, locals.user, id, Number(url.searchParams.get('before')) || undefined));
  } catch (e) { return fail(e); }
};

/**
 * POST /api/messages/{id} { body, cid, reply }            send
 *   { action: 'read' }                                    mark read
 *   { action: 'accept' | 'decline' }                      answer a message request
 *   { action: 'react', messageId, emoji }                 react, or take the same reaction back
 *   { action: 'unsend', messageId }                       take back my own message
 *   { action: 'invite', sessionId, cid }                  invite them to a Session I host, with its card
 *   { action: 'pin' | 'mute' | 'archive' | 'clear' | 'unread' | ..., group: true }   my own view of a thread
 * POST /api/messages/report { messageId, reason }
 */
export const POST: APIRoute = async ({ locals, params, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, user = locals.user, id = params.id ?? '';
    const b = await readJson<{ body?: unknown; cid?: unknown; reply?: unknown; action?: unknown; messageId?: unknown; reason?: unknown; emoji?: unknown; sessionId?: unknown; group?: unknown }>(request, 16_000);
    if (id === 'report') return json(await reportDm(env.DB, user.id, Number(b.messageId), b.reason));
    if (b.action === 'read') { await markConversationRead(env.DB, user.id, id); return json({ ok: true }); }
    if (b.action === 'accept' || b.action === 'decline') return json(await answerRequest(env, user, id, b.action === 'accept'));
    if (b.action === 'react') return json(await react(env, user, id, b.messageId, b.emoji));
    if (b.action === 'unsend') return json(await unsend(env, user, id, b.messageId));
    if (b.action === 'invite') return json(await inviteToSession(env, user, id, b.sessionId, b.cid, new URL(request.url).origin));
    if (isThreadAction(b.action)) return json(await arrange(env, user, b.group === true ? 'grp' : 'dm', id, b.action));
    if (b.action !== undefined) throw new HttpError(400, 'Unknown action.');
    return json(await sendDm(env, user, id, b.body, b.cid, b.reply));
  } catch (e) { return fail(e); }
};
