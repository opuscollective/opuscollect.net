/**
 * Sending something from Opus into a private conversation. A share is an ordinary message holding the thing's own
 * address; the card is drawn from it for each reader (dm-refs.ts). Nothing here changes who may open anything:
 * a sound the other person can't hear yet is listed as such and can't be picked.
 */
import { actOnSession, getSession, mySessions, seatFor } from './open-sessions';
import { attachablesOf } from './feed-refs';
import { soundsToSend } from './demos';
import { soundCover } from '@/lib/sound-cover';
import { partnerOf, mayWrite, sendDm } from './messages';
import { isGroupMember } from './group-chat';
import type { SessionUser } from './session';
import { HttpError, now, str } from './util';

export interface ShareItem { kind: 'sound' | 'release' | 'session'; id: string; href: string; title: string; sub: string; cover: string | null; /** Why it can't be sent here; empty = it can. */ closed: string }

export async function sharesFor(env: Env, user: SessionUser, thread: string): Promise<{ sessions: ShareItem[]; sounds: ShareItem[]; releases: ShareItem[] }> {
  const db = env.DB, grp = /^grp:(.+)$/.exec(thread)?.[1];
  if (grp && !(await isGroupMember(db, grp, user.id))) throw new HttpError(404, 'Conversation not found.');
  const other = grp ? null : await partnerOf(db, user.id, thread);
  const t = now();
  const [sessions, sounds, all] = await Promise.all([
    grp ? [] : mySessions(db, user.id).catch(() => []),
    soundsToSend(db, user, other).catch(() => []),
    attachablesOf(env, user).catch(() => []),
  ]);
  return {
    sessions: sessions.filter((s) => s.mine === 'host' && s.status === 'open' && !s.past).slice(0, 10).map((s) => ({ kind: 'session', id: s.id, href: s.href, title: s.title, sub: s.startAt <= t ? 'Live now' : s.when, cover: null, closed: '' })),
    sounds: sounds.map(({ card, heard }) => ({ kind: 'sound', id: card.id, href: card.href, title: card.title, sub: heard ? 'Sound' : grp ? 'Not public' : 'They can’t hear this one yet', cover: soundCover({ art: card.art, kind: card.kind, id: card.id }), closed: heard ? '' : 'Change who can hear it first.' })),
    releases: all.filter((a) => a.kind === 'release').map((a) => ({ kind: 'release', id: a.id, href: '/r/' + a.id, title: a.title, sub: a.sub, cover: a.cover, closed: '' })),
  };
}

/** Invites the other person to a Session I host (the existing invite, with its own rules and notice) and puts its card here. */
export async function inviteToSession(env: Env, user: SessionUser, thread: string, sessionId: unknown, cid: unknown, origin: string) {
  const db = env.DB, other = await partnerOf(db, user.id, thread);
  const s = await getSession(db, str(sessionId, 60));
  if (!s || s.host.userId !== user.id || s.status !== 'open' || s.past) throw new HttpError(404, 'That Session isn’t open any more.');
  // Asked before the invitation goes out, so a closed conversation never sends half of this.
  await mayWrite(env, user, thread);
  const them = await seatFor(db, s, other);
  if (!them.role) {
    const p = await db.prepare("SELECT handle FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(other).first<{ handle: string }>();
    if (!p) throw new HttpError(404, 'That member can’t be invited.');
    await actOnSession(env, user, s.id, 'invite', p.handle);
  }
  return sendDm(env, user, thread, origin + s.href, cid);
}
