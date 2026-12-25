import type { APIRoute } from 'astro';
import { unreadSummary } from '@/server/messages';
import { unreadNotices } from '@/server/notify';
import { groupUnread } from '@/server/group-chat';
import { myInvites, mySessions } from '@/server/open-sessions';
import { myDiscord } from '@/server/discord-link';
import { studioOf } from '@/server/studio';
import { servicesReady } from '@/server/services';
import { mediaUrl } from '@/server/profiles';
import { hasOpenNotifications } from '@/server/schema';
import { fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET /api/messages/unread: every number on the bars. Signed out: zeros. One event is counted in one place:
 *  - Messages = dm + group + messageRequests (conversations with something new, and message requests waiting).
 *  - Notifications = notifications (what is new, with every connection request, Session invitation and ask to join).
 *  - requests (connection requests alone) is for the Requests tab on /network; sessions for Session screens. Neither goes on a bar.
 */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) return json({ dm: 0, notifications: 0, group: 0, messageRequests: 0, requests: 0, sessions: 0, signedIn: false });
    const db = locals.runtime.env.DB;
    // People asking to join a session this member hosts (the host approves each one), with the session to open.
    const hosting = (await mySessions(db, locals.user.id).catch(() => [])).filter((s) => s.waiting > 0);
    // Sessions this member was invited to and hasn't answered count the same way.
    const invites = await myInvites(db, locals.user.id).catch(() => []);
    // The side bar's own row: the member's picture and name, and whether their Discord is connected.
    const me = await db.prepare("SELECT handle, display_name, photo_key, verification, distinction FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(locals.user.id).first<{ handle: string; display_name: string; photo_key: string | null; verification: string | null; distinction: string | null }>().catch(() => null);
    const dc = await myDiscord(locals.runtime.env, locals.user.id).catch(() => null);
    return json({ ...(await unreadSummary(db, locals.user.id)), notifications: await unreadNotices(db, locals.user.id), group: await groupUnread(db, locals.user.id),
      sessions: hosting.reduce((n, s) => n + s.waiting, 0) + invites.length, sessionHref: invites[0]?.href ?? (hosting[0] ? `/sessions/${hosting[0].id}` : null), signedIn: true, inbox: await hasOpenNotifications(db),
      me: me ? { name: me.display_name, handle: me.handle, photo: mediaUrl(me.photo_key), verified: me.verification === 'verified' || me.distinction === 'founder' } : null, discord: dc?.name ?? null, studio: !!dc && (await studioOf(locals.runtime.env, locals.user.id)) !== 'off', services: await servicesReady(locals.runtime.env).catch(() => false) });
  } catch (e) { return fail(e); }
};
