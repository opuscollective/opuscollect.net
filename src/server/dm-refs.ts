/**
 * What a link in a message looks like to the person reading it. A message stores words and an address, nothing else;
 * the card is read again on every request through the thing's own rule (Sounds: the audience; Sessions: the seat;
 * releases and posts: the feed's own readers). So sharing never opens anything, and something that closes later
 * simply stops being drawn: the reader is told "not available to you", without its name.
 */
import { pointerOf, type MsgCard, type Pointer } from '@/lib/chat';
import { soundCover } from '@/lib/sound-cover';
import { heardCards, resolveSlug } from './demos';
import { resolveRefs } from './feed-refs';
import { getPostView } from './feed';
import { facesFor, getSession, seatFor, type OpenSession } from './open-sessions';
import { activityOpen } from './status';
import { lockedRooms } from './discord-link';
import { isBlockedEitherWay } from './connections';
import { hiddenOwners } from './directory';
import { mediaUrl } from './profiles';
import type { SessionUser } from './session';
import { now } from './util';

const gone = (p: Pointer): MsgCard => ({ kind: p.kind, href: '', title: '', sub: '', cover: null, gone: true });

export function sessionState(s: OpenSession, t: number): 'live' | 'upcoming' | 'ended' {
  return s.status === 'canceled' || s.past ? 'ended' : s.startAt <= t ? 'live' : 'upcoming';
}

async function sessionCard(env: Env, viewer: SessionUser, p: Pointer): Promise<MsgCard> {
  const s = await getSession(env.DB, p.id);
  if (!s || (s.host.userId !== viewer.id && await isBlockedEitherWay(env.DB, viewer.id, s.host.userId))) return gone(p);
  const seat = await seatFor(env.DB, s, viewer.id);
  // A private Session exists only for the people in it and the people it invited.
  if (s.inviteOnly && !seat.role) return gone(p);
  const inside = seat.role === 'host' || seat.role === 'accepted';
  const faces = (await facesFor(env.DB, [s.id], inside ? undefined : await activityOpen(env))).get(s.id) ?? [];
  const state = sessionState(s, now());
  // Said only to someone who could otherwise ask: the server refuses a request while the host keeps the room locked.
  const locked = state === 'live' && !seat.role && (await lockedRooms(env).catch(() => new Set<string>())).has(s.id);
  return {
    kind: 'session', href: s.href, title: s.title, sub: 'Hosted by ' + s.host.name, cover: null,
    session: { state, host: s.host.name, faces: [s.host.photo, ...faces].slice(0, 4), count: s.taken + 1, spots: s.spots + 1, seat: seat.role, when: s.when, private: s.inviteOnly, ...(locked && { locked }) },
  };
}

async function profileCard(env: Env, viewer: SessionUser, p: Pointer): Promise<MsgCard | null> {
  const r = await env.DB.prepare(`SELECT p.owner_user_id, p.handle, p.display_name, p.photo_key, p.kind, p.primary_specialty FROM profiles p
    WHERE p.handle = ? AND p.kind = 'musician' AND p.status = 'published'`).bind(p.id).first<{ owner_user_id: string; handle: string; display_name: string; photo_key: string | null; primary_specialty: string | null }>();
  // Not a member's address at all: it stays an ordinary link.
  if (!r) return null;
  if ((await hiddenOwners(env, viewer.id)).has(r.owner_user_id)) return gone(p);
  return { kind: 'profile', href: '/' + r.handle, title: r.display_name, sub: '@' + r.handle, cover: mediaUrl(r.photo_key) };
}

/** The card for each message body, in the same order. Null = nothing on Opus is linked. */
export async function cardsFor(env: Env, viewer: SessionUser, bodies: string[]): Promise<(MsgCard | null)[]> {
  const ptrs = bodies.map((b) => pointerOf(b));
  const seen = new Map<string, Pointer>();
  for (const p of ptrs) if (p && seen.size < 30) seen.set(p.url, p);
  const list = [...seen.values()];
  const done = new Map<string, MsgCard | null>();
  if (!list.length) return bodies.map(() => null);

  const sounds = (await Promise.all(list.filter((p) => p.kind === 'sound').map(async (p) => ({ p, id: (await resolveSlug(env.DB, p.id).catch(() => null)) ?? p.id })))); // /sounds/<id> carries the whole id; heardCards decides who may hear either
  const [heard, ref] = await Promise.all([
    heardCards(env.DB, viewer, sounds.filter((s) => s.id).map((s) => ({ id: s.id!, k: s.p.k }))).catch(() => new Map()),
    resolveRefs(env, viewer, list.filter((p) => p.kind === 'release').map((p) => ({ ref_kind: 'release', ref_id: p.id }))),
  ]);
  for (const { p, id } of sounds) {
    const d = id ? heard.get(id) : null;
    done.set(p.url, d ? { kind: 'sound', href: d.href, title: d.title, sub: d.owner.name, cover: soundCover({ art: d.art, kind: d.kind, id: d.id }),
      audio: d.current ? { src: d.current.src, ms: d.current.ms, peaks: d.current.peaks } : undefined } : gone(p));
  }
  await Promise.all(list.map(async (p) => {
    try {
      if (p.kind === 'session') done.set(p.url, await sessionCard(env, viewer, p));
      else if (p.kind === 'profile') done.set(p.url, await profileCard(env, viewer, p));
      else if (p.kind === 'release') { const r = ref('release', p.id); done.set(p.url, r ? { kind: 'release', href: r.href, title: r.title, sub: r.sub, cover: r.cover } : gone(p)); }
      else if (p.kind === 'post') {
        const v = await getPostView(env, viewer, p.id);
        done.set(p.url, v ? { kind: 'post', href: v.href, title: v.by.name, sub: v.body.replace(/\s+/g, ' ').slice(0, 140) || (v.audio ? 'A sound' : v.pics.length ? 'A photo' : 'A post'), cover: v.pics[0] ?? v.by.photo ?? null } : gone(p));
      }
    } catch (e) { console.error('message card', p.kind, e); done.set(p.url, gone(p)); }
  }));
  return ptrs.map((p) => (p ? done.get(p.url) ?? null : null));
}
