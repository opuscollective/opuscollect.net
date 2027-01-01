import type { APIRoute } from 'astro';
import { myPresence, onlineNow, setListening, setShareListening, setShowSeen, setStatus, statusUntil } from '@/server/online';
import { saveStatus } from '@/server/status';
import { markHere, setStudio, studioCheck } from '@/server/studio';
import { fullLine, onlineChatHtml, onlineHeadHtml, onlineListItemHtml, onlineRowHtml } from '@/lib/online-html';
import { arrive, setDnd } from '@/server/alerts';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;
const PRIVATE = { headers: { 'cache-control': 'private, no-store' } };

/**
 * GET /api/presence: the viewer's Online row (their own picture, then their accepted connections who are on Opus
 * now), as markup built by the same function the page used. `?beat` answers nothing: arriving is the point (it is what
 * keeps the member Online; `countsAsHere` in src/lib/online.ts). Asking for the row does not count as being here. Members only.
 *
 * Automatic status (src/lib/studio.ts): a beat that names `studio` (`?beat=studio`, `?beat=status.studio`) also checks
 * the member's own Discord for a music app; `?studio` alone is the same check from a page that is NOT beating (behind
 * the music app, or untouched): it counts as being here only when the answer is yes. The answer is in `x-studio`.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in first.');
    const env = locals.runtime.env, beat = url.searchParams.get('beat'), quiet = url.searchParams.has('studio');
    if (beat !== null || quiet) {
      const asks = (beat ?? '').split('.');
      const studio = quiet || asks.includes('studio') ? await studioCheck(env, locals.user).catch((e) => { console.error('studio', e); return 'no' as const; }) : null;
      if (quiet && beat === null && studio === 'yes') await markHere(env.DB, locals.user);
      // `idle` = minutes since Opus was last touched. Coming back after half an hour is told to whoever asked to hear it.
      if (beat !== null || studio === 'yes') locals.runtime.ctx.waitUntil(arrive(env, locals.user.id, (Number(url.searchParams.get('idle')) || 0) * 60_000, beat === null).catch((e) => console.error('arrive', e)));
      return new Response(null, { status: 204, headers: { ...PRIVATE.headers, ...(asks.includes('status') ? { 'x-status-until': String(await statusUntil(env, locals.user.id)) } : {}), ...(studio ? { 'x-studio': studio } : {}) } });
    }
    const t = Date.now();
    if (url.searchParams.has('me')) return json({ me: (await myPresence(env, locals.user, t)).me }, PRIVATE);
    const now = await onlineNow(locals.runtime.env, locals.user, t);
    const viewer = { hosting: now.me.hosting };
    return json({
      total: now.total,
      row: onlineRowHtml(now.me, [...now.people, ...now.away], viewer, t),
      head: onlineHeadHtml(now.total, now.away.length),
      unknown: now.unknown,
      list: url.searchParams.has('list') ? now.people.map((p) => onlineListItemHtml(p, viewer)).join('') : undefined,
      chat: url.searchParams.has('chat') ? now.people.slice(0, 20).map(onlineChatHtml).join('') : undefined,
      here: url.searchParams.has('chat') ? Object.fromEntries(now.people.map((p) => [p.handle, fullLine(p)])) : undefined,
      me: now.me,
    }, PRIVATE);
  } catch (e) { return fail(e); }
};

/**
 * POST, the member's own presence only:
 * `{ status: { kind, text?, mins? } }` or `{ status: null }`; `{ invisible: boolean }`; `{ shareListening: boolean }`; `{ showSeen: boolean }` (when they were last active);
 * `{ dnd: boolean }` (Do Not Disturb: no alerts reach them);
 * `{ listening: '/p/<id>' | null, ms? }` from the shell player (kept only after opting in);
 * `{ studio: 'off' | 'on' | 'app' }`: automatic status from their own Discord (off unless they switch it on).
 */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Sign in first.');
    const env = locals.runtime.env, user = locals.user;
    const body = await readJson<{ status?: { kind?: unknown; text?: unknown; mins?: unknown } | null; invisible?: unknown; dnd?: unknown; shareListening?: unknown; showSeen?: unknown; listening?: unknown; ms?: unknown; studio?: unknown }>(request);
    const out: Record<string, unknown> = {};
    if ('listening' in body) out.listening = await setListening(env, user, body.listening, body.ms);
    if (typeof body.shareListening === 'boolean') { await setShareListening(env, user, body.shareListening); out.shareListening = body.shareListening; }
    if (typeof body.showSeen === 'boolean') { await setShowSeen(env, user, body.showSeen); out.showSeen = body.showSeen; }
    if (typeof body.invisible === 'boolean') { await saveStatus(env, user.id, null, { showOnline: !body.invisible }); out.invisible = body.invisible; }
    if (typeof body.dnd === 'boolean') out.dnd = await setDnd(env, user, body.dnd);
    if ('studio' in body) out.studio = await setStudio(env, user, body.studio);
    if ('status' in body) out.status = await setStatus(env, user, body.status ?? { kind: null }, Date.now(), (p) => locals.runtime.ctx.waitUntil(p));
    return json(out, PRIVATE);
  } catch (e) { return fail(e); }
};
