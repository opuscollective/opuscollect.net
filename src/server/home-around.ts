/**
 * What Home adds after its first paint. Every list is read through the app's existing queries, so every one of their rules
 * holds (confirmed members, blocks, audiences, invisible), and each fails alone: nothing here can stop Home, a Session
 * or a sound.
 */
import { hiddenOwners } from './directory.ts';
import { discover } from './discover.ts';
import { listMyDemos, type DemoCard } from './demos.ts';
import { facesFor, myRecentSessions } from './open-sessions.ts';
import { mediaUrl } from './profiles.ts';
import type { SessionUser } from './session.ts';
import { needLabel } from '../lib/demos.ts';
import { soundCover } from '../lib/sound-cover.ts';
import type { AroundOffer, AroundSound, ContinueItem, MeetPerson } from '../lib/home-around.ts';

const DAY = 86_400_000;
const safe = async <T,>(what: string, p: Promise<T>, empty: T): Promise<T> => { try { return await p; } catch (e) { console.error('home ' + what, e); return empty; } };

/** People who follow this member or answered a post of theirs, and how: both are public facts. */
async function interested(db: D1Database, userId: string): Promise<Map<string, string>> {
  const { results } = await db.prepare(`SELECT follower_id AS u, 'Follows you' AS w FROM follows WHERE followee_id = ?1
    UNION SELECT c.author_id, 'Replied to your post' FROM post_comments c JOIN posts p ON p.id = c.post_id WHERE p.author_id = ?1 AND c.author_id != ?1 LIMIT 300`).bind(userId).all<{ u: string; w: string }>();
  return new Map(results.map((r) => [r.u, r.w]));
}
async function goOn(env: Env, user: SessionUser, t: number): Promise<ContinueItem[]> {
  const db = env.DB, recent = (d: DemoCard, days: number) => t - d.updatedAt < days * DAY;
  const [demos, rooms, hide] = await Promise.all([
    safe('sounds', listMyDemos(db, user), null), safe('sessions', myRecentSessions(db, user.id, t, 3), []), safe('hidden', hiddenOwners(env, user.id), new Set<string>()),
  ]);
  const out: ContinueItem[] = [];
  const mine = demos?.mine.find((d) => !d.finished && recent(d, 14));
  if (mine) out.push({ key: 'sound:' + mine.id, kind: 'sound', title: mine.title, line: mine.waiting ? (mine.waiting === 1 ? 'Someone answered' : mine.waiting + ' answers') : 'Yours, unfinished', href: mine.href, img: soundCover(mine), at: mine.updatedAt });
  const shared = demos?.shared.find((d) => recent(d, 14));
  if (shared) out.push({ key: 'sound:' + shared.id, kind: 'shared', title: shared.title, line: 'Shared by ' + shared.owner.name, href: shared.href, img: soundCover(shared), at: shared.updatedAt });
  // Only a Session somebody else was in, and only for a week.
  const room = rooms.find((s) => s.taken > 0 && t - (s.endAt ?? s.startAt) < 7 * DAY);
  if (room) {
    const faces = (await safe('faces', facesFor(db, [room.id], (u) => !hide.has(u)), new Map<string, (string | null)[]>())).get(room.id) ?? [];
    out.push({ key: 'session:' + room.id, kind: 'session', title: room.title, line: 'You created together', href: room.href, faces: [...new Set([...(room.host.userId === user.id || hide.has(room.host.userId) ? [] : [room.host.photo]), ...faces])].slice(0, 3), img: undefined, at: room.endAt ?? room.startAt });
  }
  return out;
}
export interface Around { meet: MeetPerson[]; sounds: AroundSound[]; offers: AroundOffer[]; go: ContinueItem[]; can: boolean; /** False when suggestions couldn't be read: the page keeps what it had. */ ok: boolean }
export async function homeAround(env: Env, user: SessionUser, t = Date.now()): Promise<Around> {
  const [d, go, keen] = await Promise.all([safe('discover', discover(env, user, t), null), safe('continue', goOn(env, user, t), []), safe('interest', interested(env.DB, user.id), new Map<string, string>())]);
  if (!d) return { meet: [], sounds: [], offers: [], go, can: false, ok: false };
  // Discover's own order (what they look for, city, mutuals, sound, specialty); someone who already turned up for this member moves ahead.
  const people = d.people.map((r, i) => ({ r, n: i - (keen.has(r.item.userId) ? 4.5 : 0) })).sort((a, b) => a.n - b.n).slice(0, 10);
  const sounds = [...(d.lead ? [d.lead] : []), ...d.demos].filter((r) => r.item.card.current?.src).slice(0, 4);
  return {
    ok: true, go, can: !d.draft,
    meet: people.map(({ r: { item: p, why } }) => ({ handle: p.handle, name: p.name, photo: p.photo, role: p.specialtyLabel || p.city, why: keen.has(p.userId) && !p.mutual ? keen.get(p.userId)! : why === 'Your city' && p.city ? p.city : why.replace(/ connections?$/, ''), verified: p.verified })),
    sounds: sounds.map(({ item: s, why }) => ({ id: s.card.id, href: s.card.href, title: s.card.title, by: s.ownerName, handle: s.card.owner.handle ?? '', cover: soundCover(s.card), src: s.card.current!.src!, ms: s.card.current!.ms ?? 0, needs: s.needs.slice(0, 2).map(needLabel).join(', '), why })),
    offers: d.opportunities.slice(0, 2).map(({ item: o }) => ({ href: o.href, title: o.title, line: [o.price, o.personName].filter(Boolean).join(' · '), photo: o.person.photo, name: o.person.name })),
  };
}

/** Somebody waiting for an answer, for the line above the feed: the newest one, and how many there are. */
export async function waitingRequests(env: Env, userId: string): Promise<{ n: number; id: string; handle: string; name: string; photo: string | null; message: string } | null> {
  const hide = await hiddenOwners(env, userId);
  const { results } = await env.DB.prepare(`SELECT c.id, c.message, c.requester_id AS u, p.handle, p.display_name AS name, p.photo_key AS k FROM connections c
      JOIN profiles p ON p.owner_user_id = c.requester_id AND p.kind = 'musician' AND p.status = 'published'
    WHERE c.addressee_id = ?1 AND c.status = 'pending' ORDER BY c.created_at DESC LIMIT 100`).bind(userId).all<{ id: string; message: string; u: string; handle: string; name: string; k: string | null }>();
  const ok = results.filter((r) => !hide.has(r.u)), r = ok[0];
  return r ? { n: ok.length, id: r.id, handle: r.handle, name: r.name, photo: r.k ? mediaUrl(r.k) : null, message: r.message } : null;
}
