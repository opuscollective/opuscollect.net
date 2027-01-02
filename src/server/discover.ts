/**
 * Discover, the server side: gathers what is real and public on Opus right now, hands it to the rules in
 * src/lib/discover.ts, and keeps the little a member tells Discover about themselves.
 *
 * What it reads, and nothing else: the member's own specialty, genres, city and connections; what they told Discover
 * they are looking for; public Demos (through `listPublicDemos`, the same access rule as everywhere: confirmed
 * members only), public sessions, published people, published works, published studios, and whatever the Services
 * work feeds in. Never private or shared Demos, messages, files, or what anyone tapped or searched.
 *
 * What it keeps: one small private record per member in KV (`discover:<userId>`): looking, when they answered,
 * and the keys of items they hid. No table, no migration. Removed with the account (src/server/auth.ts).
 */
import { mutualCounts } from './overlap';
import { SPECIALTIES } from '@/data/specialties';
import { needLabel } from '@/lib/demos';
import {
  HIDDEN_MAX, LOOKING, NO_PREFS, PASSES_MAX, askDue, seedFromIntent, served, isItemKey, parseLooking, parsePrefs, plan, rankDemos, rankOffers, rankPeople, rankSessions, rankStudios, rankWorks, withHidden,
  type Ask, type Plan, type Prefs, type Ranked, type Viewer,
} from '@/lib/discover';
import { listPublicDemos, type DemoCard } from './demos';
import { getIntent } from './next-steps';
import { hiddenOwners, publicMusicians, publicStudios } from './directory';
import { DISCOVER_SOURCES, type DiscoverOffer } from './discover-sources';
import { invisibleUnsure, invisibleUsers } from './status';
import { facesFor, listOpenSessions } from './open-sessions';
import { activityOpen } from './status';
import { mediaUrl } from './profiles';
import { listPublicWorks } from './releases';
import type { SessionUser } from './session';
import { HttpError, now } from './util';

const KEY = (userId: string) => `discover:${userId}`;
export async function getPrefs(env: Env, userId: string): Promise<Prefs> {
  try { return parsePrefs(await env.WAITLIST.get(KEY(userId))); } catch { return { ...NO_PREFS }; }
}
const put = (env: Env, userId: string, p: Prefs) => env.WAITLIST.put(KEY(userId), JSON.stringify(p));
export const deletePrefs = (env: Env, userId: string) => env.WAITLIST.delete(KEY(userId));

/**
 * The record, seeded once from the intention asked on /start (src/lib/intent.ts), so a member who answered there is
 * never asked again here. Nothing is written for a member who has not answered /start either.
 */
async function prefsFor(env: Env, userId: string, t: number): Promise<Prefs> {
  const p = await getPrefs(env, userId);
  if (p.askedAt) return p;
  const seeded = seedFromIntent(p, (await getIntent(env, userId))?.key, t);
  if (!seeded) return p;
  await put(env, userId, seeded).catch(() => {});
  return seeded;
}

/** POST /api/discover. One of: { looking: [...] } answers the question; { later: true } is "Not now" (closing Your interests while its dot shows); { hide } / { unhide } an item; { reset: true } shows hidden items again. */
export async function savePrefs(env: Env, user: SessionUser, body: Record<string, unknown>): Promise<Prefs> {
  let p = await getPrefs(env, user.id);
  if ('looking' in body) {
    if (!Array.isArray(body.looking)) throw new HttpError(400, 'Choose what you’re looking for.');
    p = { ...p, looking: parseLooking(body.looking), askedAt: now(), passes: 0 };
  } else if (body.later === true) p = { ...p, askedAt: now(), passes: Math.min(PASSES_MAX, p.passes + 1) };
  else if ('hide' in body || 'unhide' in body) {
    const key = body.hide ?? body.unhide;
    if (!isItemKey(key)) throw new HttpError(400, 'That can’t be hidden.');
    p = withHidden(p, key, 'hide' in body);
  } else if (body.reset === true) p = { ...p, hidden: [] };
  else throw new HttpError(400, 'Nothing to change.');
  await put(env, user.id, p);
  return p;
}

// ---- What the page draws ---------------------------------------------------------------------------------------------
interface Face { name: string; handle: string | null; photo: string | null }
export interface DemoItem { key: string; at: number; card: DemoCard; ownerId: string; /** The owner's profile id (live status), when they have a published profile. */ ownerPid?: string; ownerName: string; ownerCity: string; needs: string[]; needLabels: Record<string, string>; genre: string }
export interface PersonItem { key: string; at: number; userId: string; /** Profile id (live status). */ pid: string; name: string; handle: string; href: string; photo: string | null; specialty: string; specialtyLabel: string; genres: string[]; city: string; mutual: number; verified: boolean }
export interface SessionItem { key: string; at: number; href: string; title: string; hostId: string; hostName: string; host: Face; city: string; remote: boolean; lookingFor: string; live: boolean; taken: number; spots: number; faces: (string | null)[]; when: string }
export interface WorkItem { key: string; at: number; href: string; title: string; artist: string; cover: string | null; ownerId: string; ownerName: string; ownerHref: string; year: string }
export interface StudioItem { key: string; at: number; href: string; name: string; city: string; photo: string | null; line: string }
export type OfferItem = DiscoverOffer & { personId: string; personName: string };

export interface DiscoverPage {
  /** Users the viewer is connected with or has a request open with: no Connect button for them. */
  tied: Set<string>;
  prefs: Prefs;
  plan: Plan;
  /** The member's own city, for wording. */
  city: string;
  /** Whether Your interests carries a quiet dot this visit (the question itself is never drawn in the feed), and which answers can be offered. */
  ask: Ask;
  options: { key: string; label: string; on: boolean }[];
  lead: Ranked<DemoItem> | null;
  demos: Ranked<DemoItem>[];
  people: Ranked<PersonItem>[];
  live: Ranked<SessionItem>[];
  upcoming: Ranked<SessionItem>[];
  works: Ranked<WorkItem>[];
  studios: Ranked<StudioItem>[];
  services: Ranked<OfferItem>[];
  opportunities: Ranked<OfferItem>[];
  /** True when the member has no published profile yet: people cannot be suggested to someone nobody can see back. */
  draft: boolean;
  /** Everything this member may be shown, unranked: what search looks through (src/lib/discover-search.ts). */
  all: { people: PersonItem[]; demos: DemoItem[]; sessions: SessionItem[]; works: WorkItem[]; studios: StudioItem[]; offers: OfferItem[] };
  /** New on Opus: published members who joined in the last 30 days, newest first. By join date, nothing else. */
  newcomers: PersonItem[];
  /** The member's own first name and whether they have a profile and a photo, for the greeting and the one empty-state action. */
  me: { first: string; profile: boolean; photo: boolean };
}

const safe = async <T,>(what: string, p: Promise<T>, empty: T): Promise<T> => { try { return await p; } catch (e) { console.error('discover ' + what, e); return empty; } };
const MAX = { demos: 9, people: 12, live: 6, upcoming: 5, works: 12, studios: 8, offers: 8 };

export async function discover(env: Env, user: SessionUser, t = now()): Promise<DiscoverPage> {
  const db = env.DB;
  // Everyone this member blocked or who blocked them, and members whose access ended: never in any part of Discover.
  const blocked = await safe('hidden', hiddenOwners(env, user.id), new Set<string>());
  const [prefs, me, people, owners, conns, demoCards, sessions, works, studios, offers] = await Promise.all([
    prefsFor(env, user.id, t),
    safe('me', db.prepare(`SELECT p.id, p.status, p.primary_specialty, p.display_name, p.photo_key,
        (SELECT group_concat(specialty) FROM profile_specialties s WHERE s.profile_id = p.id AND s.is_primary = 0) AS specialties,
        (SELECT group_concat(genre, '|') FROM profile_genres g WHERE g.profile_id = p.id) AS genres,
        (SELECT COALESCE(m.name, pl.name) FROM places pl LEFT JOIN places m ON m.id = pl.metro_id WHERE pl.id = p.place_id) AS city
      FROM profiles p WHERE p.owner_user_id = ? AND p.kind = 'musician'`).bind(user.id)
      .first<{ id: string; status: string; primary_specialty: string | null; display_name: string | null; photo_key: string | null; specialties: string | null; genres: string | null; city: string | null }>(), null),
    safe('people', publicMusicians(db, undefined, blocked), []),
    safe('owners', db.prepare("SELECT id, handle, owner_user_id, created_at FROM profiles WHERE kind = 'musician' AND status = 'published'").all<{ id: string; handle: string; owner_user_id: string; created_at: number }>().then((r) => r.results), []),
    safe('connections', db.prepare("SELECT requester_id AS a, addressee_id AS b, status FROM connections WHERE status IN ('pending', 'accepted') LIMIT 20000").all<{ a: string; b: string; status: string }>().then((r) => r.results), []),
    safe('demos', listPublicDemos(db, user, { notMine: true, max: 40 }), []),
    safe('sessions', listOpenSessions(db, null, t, 40), []),
    safe('works', listPublicWorks(db, { limit: 30 }).then((r) => r.works), []),
    safe('studios', publicStudios(db, undefined, blocked), []),
    Promise.all(DISCOVER_SOURCES.map((s) => safe('source ' + s.kind, s.list(env, user, 24), []))).then((lists) => lists.flat()),
  ]);

  const hidden = new Set(prefs.hidden);
  const connected = new Set<string>(), pending = new Set<string>();
  const friends = new Map<string, Set<string>>();
  for (const c of conns) {
    const mine = c.a === user.id || c.b === user.id;
    if (mine) (c.status === 'accepted' ? connected : pending).add(c.a === user.id ? c.b : c.a);
    if (c.status !== 'accepted') continue;
    (friends.get(c.a) ?? friends.set(c.a, new Set()).get(c.a)!).add(c.b);
    (friends.get(c.b) ?? friends.set(c.b, new Set()).get(c.b)!).add(c.a);
  }
  const viewer: Viewer = {
    userId: user.id,
    specialties: [me?.primary_specialty ?? '', ...(me?.specialties ? me.specialties.split(',') : [])].filter(Boolean),
    genres: me?.genres ? me.genres.split('|') : [],
    city: me?.city ?? '',
    connected, pending, looking: prefs.looking,
  };

  const ownerOf = new Map(owners.map((o) => [o.id, o]));
  const userByHandle = new Map(owners.map((o) => [o.handle, o.owner_user_id]));
  const pidOfUser = new Map(owners.map((o) => [o.owner_user_id, o.id]));
  // Someone who switched Connections off has no mutual count here either, in the order or in the words.
  const known = people.map((m) => ({ profileId: m.id, userId: ownerOf.get(m.id)?.owner_user_id ?? '' })).filter((p) => p.userId && p.userId !== user.id && !blocked.has(p.userId));
  const mutuals = await safe('mutuals', mutualCounts(env, known, { friends, mine: connected, hidden: blocked }), new Map<string, number>());
  const personItems: PersonItem[] = [];
  const cityOfUser = new Map<string, string>();
  for (const m of people) {
    const o = ownerOf.get(m.id);
    if (!o) continue;
    const city = m.metro?.name ?? m.location.city ?? '';
    cityOfUser.set(o.owner_user_id, city);
    if (blocked.has(o.owner_user_id) || hidden.has('person:' + m.id)) continue;
    personItems.push({
      key: 'person:' + m.id, at: o.created_at, userId: o.owner_user_id, pid: m.id, name: m.name, handle: m.slug, href: m.href ?? '/' + m.slug, photo: m.photo ?? m.art ?? null,
      specialty: m.primarySpecialty, specialtyLabel: SPECIALTIES[m.primarySpecialty]?.label ?? '', genres: m.genres, city,
      mutual: mutuals.get(o.owner_user_id) ?? 0, verified: m.verification === 'verified',
    });
  }

  const demoItems: DemoItem[] = demoCards.filter((d) => d.current && !blocked.has(d.owner.userId) && !hidden.has('demo:' + d.id)).map((d) => ({
    key: 'demo:' + d.id, at: d.updatedAt, card: d, ownerId: d.owner.userId, ownerPid: pidOfUser.get(d.owner.userId), ownerName: d.owner.name, ownerCity: cityOfUser.get(d.owner.userId) ?? '',
    needs: d.needs, needLabels: Object.fromEntries(d.needs.map((n) => [n, needLabel(n)])), genre: d.genre,
  }));

  // An invisible host's Session keeps its own page and World's list, and is suggested to nobody.
  const unseen = await invisibleUsers(env, t).then((s) => (invisibleUnsure() ? null : s)).catch(() => null);
  const openSessions = sessions.filter((s) => !blocked.has(s.host.userId) && !!unseen && !unseen.has(s.host.userId) && !hidden.has('session:' + s.id));
  const faces = await safe('faces', activityOpen(env).then((ok) => facesFor(db, openSessions.map((s) => s.id), ok)), new Map<string, (string | null)[]>());
  const sessionItems: SessionItem[] = openSessions.map((s) => ({
    key: 'session:' + s.id, at: s.startAt, href: s.href, title: s.title, hostId: s.host.userId, hostName: s.host.name, host: { name: s.host.name, handle: s.host.handle, photo: s.host.photo },
    city: s.city, remote: s.remote, lookingFor: s.lookingFor ?? '', live: s.startAt <= t, taken: s.taken, spots: s.spots, faces: faces.get(s.id) ?? [], when: s.when,
  }));

  const workItems: WorkItem[] = works.map((w, i) => ({
    key: 'work:' + w.id, at: works.length - i, href: '/r/' + w.id, title: w.title, artist: w.artist, cover: mediaUrl(w.coverKey), ownerId: userByHandle.get(w.ownerHandle) ?? '',
    ownerName: w.ownerName, ownerHref: '/' + w.ownerHandle, year: w.releaseDate ? w.releaseDate.slice(0, 4) : '',
  })).filter((w) => !blocked.has(w.ownerId) && !hidden.has(w.key));

  const studioItems: StudioItem[] = studios.map((s, i) => ({
    key: 'studio:' + s.id, at: studios.length - i, href: s.href ?? '/studios/' + s.slug, name: s.name, city: s.metro?.name ?? s.location.city ?? '', photo: s.cover ?? s.photo ?? null,
    line: s.services.slice(0, 2).join(' · '),
  })).filter((s) => !hidden.has(s.key));

  const offerItems: OfferItem[] = offers.filter((o) => isItemKey(o.key) && !hidden.has(o.key) && !blocked.has(o.person.userId)).map((o) => ({ ...o, personId: o.person.userId, personName: o.person.name }));

  const rankedDemos = rankDemos(demoItems, viewer).slice(0, MAX.demos);
  const rankedSessions = rankSessions(sessionItems, viewer);
  const rankedOffers = rankOffers(offerItems, viewer);
  const out = {
    tied: new Set([...connected, ...pending]),
    lead: rankedDemos[0] ?? null,
    demos: rankedDemos.slice(1),
    people: rankPeople(personItems, viewer, t).slice(0, MAX.people),
    live: rankedSessions.filter((s) => s.item.live).slice(0, MAX.live),
    upcoming: rankedSessions.filter((s) => !s.item.live).slice(0, MAX.upcoming),
    works: rankWorks(workItems, viewer).slice(0, MAX.works),
    studios: rankStudios(studioItems, viewer).slice(0, MAX.studios),
    services: rankedOffers.filter((o) => o.item.kind === 'service').slice(0, MAX.offers),
    opportunities: rankedOffers.filter((o) => o.item.kind === 'opportunity').slice(0, MAX.offers),
  };
  const counts = { live: out.live.length, lead: out.lead ? 1 : 0, people: out.people.length, demos: out.demos.length, upcoming: out.upcoming.length, works: out.works.length, studios: out.studios.length, services: out.services.length, opportunities: out.opportunities.length };
  const ask = askDue(prefs, t, served(prefs.looking, counts, out.people.map((p) => p.item.specialty)));
  const hasOffers = offerItems.length > 0;
  return {
    prefs, city: viewer.city, ask, draft: me?.status !== 'published',
    options: LOOKING.filter((l) => l.needs !== 'offers' || hasOffers).map((l) => ({ key: l.key, label: l.label, on: prefs.looking.includes(l.key) })),
    plan: plan(counts, prefs.looking),
    me: { first: (me?.display_name ?? '').trim().split(/\s+/)[0] ?? '', profile: !!me, photo: !!me?.photo_key },
    all: { people: personItems.filter((p) => p.userId !== user.id), demos: demoItems, sessions: sessionItems, works: workItems, studios: studioItems, offers: offerItems },
    newcomers: personItems.filter((p) => p.userId !== user.id && t - p.at < 30 * 86_400_000).sort((a, b) => b.at - a.at).slice(0, 6),
    ...out,
  };
}
export { HIDDEN_MAX };
