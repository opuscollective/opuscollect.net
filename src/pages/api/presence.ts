import type { APIRoute } from 'astro';
import { onlineNow, setListening, setShareListening, setStatus, statusUntil } from '@/server/online';
import { saveStatus } from '@/server/status';
import { fullLine, onlineChatHtml, onlineListItemHtml, onlineRowHtml } from '@/lib/online-html';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;
const PRIVATE = { headers: { 'cache-control': 'private, no-store' } };

/**
 * GET /api/presence: the viewer's Online row (their own picture, then their accepted connections who are on Opus
 * now), as markup built by the same function the page used. `?beat` answers nothing: arriving is the point (it is what
 * keeps the member Online; `countsAsHere` in src/lib/online.ts). Asking for the row does not count as being here. Members only.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in first.');
    if (url.searchParams.has('beat')) return new Response(null, { status: 204, headers: { ...PRIVATE.headers, ...(url.searchParams.get('beat') ? { 'x-status-until': String(await statusUntil(locals.runtime.env, locals.user.id)) } : {}) } });
    const t = Date.now();
    const now = await onlineNow(locals.runtime.env, locals.user, t);
    const viewer = { hosting: now.me.hosting };
    return json({
      total: now.total,
      row: onlineRowHtml(now.me, now.people, viewer, t),
      list: url.searchParams.has('list') ? now.people.map((p) => onlineListItemHtml(p, viewer)).join('') : undefined,
      chat: url.searchParams.has('chat') ? now.people.slice(0, 20).map(onlineChatHtml).join('') : undefined,
      here: url.searchParams.has('chat') ? Object.fromEntries(now.people.map((p) => [p.handle, fullLine(p)])) : undefined,
      me: { status: now.me.status, invisible: now.me.invisible, shareListening: now.me.shareListening, canSet: now.me.canSet, hosting: now.me.hosting },
    }, PRIVATE);
  } catch (e) { return fail(e); }
};

/**
 * POST, the member's own presence only:
 * `{ status: { kind, text?, mins? } }` or `{ status: null }`; `{ invisible: boolean }`; `{ shareListening: boolean }`;
 * `{ listening: '/p/<id>' | null, ms? }` from the shell player (kept only after opting in).
 */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in first.');
    const env = locals.runtime.env, user = locals.user;
    const body = await readJson<{ status?: { kind?: unknown; text?: unknown; mins?: unknown } | null; invisible?: unknown; shareListening?: unknown; listening?: unknown; ms?: unknown }>(request);
    const out: Record<string, unknown> = {};
    if ('listening' in body) out.listening = await setListening(env, user, body.listening, body.ms);
    if (typeof body.shareListening === 'boolean') { await setShareListening(env, user, body.shareListening); out.shareListening = body.shareListening; }
    if (typeof body.invisible === 'boolean') { await saveStatus(env, user.id, null, { showOnline: !body.invisible }); out.invisible = body.invisible; }
    if ('status' in body) out.status = await setStatus(env, user, body.status ?? { kind: null });
    return json(out, PRIVATE);
  } catch (e) { return fail(e); }
};
