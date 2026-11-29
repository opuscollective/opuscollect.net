import type { APIRoute } from 'astro';
import { unreadSummary } from '@/server/messages';
import { groupUnread } from '@/server/group-chat';
import { myInvites, mySessions } from '@/server/open-sessions';
import { fail, json } from '@/server/util';

export const prerender = false;

/** GET /api/messages/unread: the launcher badge. Signed out: zeros. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) return json({ dm: 0, notifications: 0, group: 0, signedIn: false });
    const db = locals.runtime.env.DB;
    // People asking to join a session this member hosts (the host approves each one), with the session to open.
    const hosting = (await mySessions(db, locals.user.id).catch(() => [])).filter((s) => s.waiting > 0);
    // Sessions this member was invited to and hasn't answered count the same way.
    const invites = await myInvites(db, locals.user.id).catch(() => []);
    return json({ ...(await unreadSummary(db, locals.user.id)), group: await groupUnread(db, locals.user.id),
      sessions: hosting.reduce((n, s) => n + s.waiting, 0) + invites.length, sessionHref: invites[0]?.href ?? (hosting[0] ? `/sessions/${hosting[0].id}` : null), signedIn: true });
  } catch (e) { return fail(e); }
};
