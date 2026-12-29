/**
 * Explore, the server side: what is real and open to this member, for the page (src/pages/explore.astro) and for search
 * (GET /api/explore). The rules are pure: src/lib/explore.ts (who and what comes first) and src/lib/explore-search.ts.
 *
 * Two layers, so that typing stays cheap and nobody is shown what they may not see:
 *  1. The catalogue: listed people, studios, groups, published works and their credits. Public facts only, cut down to
 *     what each member shows to everyone, held for a few seconds per Worker (CATALOGUE_MS) and shared by every reader.
 *  2. Everything that depends on who is asking is read on every request, never held: blocks (either way), ended access,
 *     Sounds, Sessions, posts, services, connections. A Sound made private is gone from the next letter typed.
 * Live marks come only from `liveNow` (circle.ts). Nothing here stores what anyone looks for or opens.
 *
 * The one thing kept is what a member saves: releases in KV `saves:v1:<userId>`, private, removed with the account.
 */
import { CITIES, citySlug } from '@/data/cities';
import { SPECIALTIES } from '@/data/specialties';
import { needLabel } from '@/lib/demos';
import { lookingOf } from '@/lib/discover';
import { complete, search, stateName, type Completion, type XAsk, type XDoc, type XResult } from '@/lib/explore-search';
import { bySpecialty, kmApart, rankPeople, rankSounds, roleLabel, takeTurns, type Me, type Rankable, type Seat, type Tie, type XPage, type XPerson, type XSession, type XSound, type XWork } from '@/lib/explore';
import { maySee } from '@/lib/profile-identity';
import { workKind } from '@/lib/mediums';
import { categoryLabel } from '@/lib/services';
import { soundCover } from '@/lib/sound-cover';
import { kindLabel, moodLabel } from '@/lib/sounds';
import { liveNow } from './circle';
import { listPublicDemos, listSaved, type DemoCard } from './demos';
import { confirmedOwner, hiddenOwners, publicClans, publicMusicians, publicStudios } from './directory';
import { getPrefs } from './discover';
import { feedPage, searchPosts } from './feed';
import { narrowed } from './identity';
import { facesFor, listOpenSessions } from './open-sessions';
import { mutualCounts } from './overlap';
import { mediaUrl } from './profiles';
import { mediumCol } from './schema';
import { opportunitySource, serviceSource } from './services-discover';
import type { SessionUser } from './session';
import { activityOpen } from './status';
import { HttpError, now, str } from './util';

const CATALOGUE_MS = 20_000;
/** The newest works a search looks through. Past this many, search belongs in an index: docs/explore.md. */
const WORKS_MAX = 4000;
const safe = async <T,>(what: string, p: Promise<T>, empty: T): Promise<T> => { try { return await p; } catch (e) { console.error('explore ' + what, e); return empty; } };
const slots = (n: number, from = 1) => Array.from({ length: n }, (_, i) => '?' + (from + i)).join(',');

interface Person { doc: XDoc; uid: string; pid: string; photo: string | null; joined: number; roleKey: string; point: { lat: number; lng: number } | null; /** Whether their Sounds may stand beside their name for everyone. */ heard: boolean }
interface Work { doc: XDoc; uid: string; w: Omit<XWork, 'saved'> }
interface Credit { name: string; role: string; uid: string | null; /** On the whole release, not one song of it. */ whole: boolean }
/** A work as held: its row and credits, drawn for a reader by `workFor`, so nobody they blocked is named. */
interface HeldWork { uid: string; row: WorkRow; credits: Credit[]; genres?: string[]; base: Work }
interface WorkRow { id: string; title: string; kind: string; medium: string | null; release_date: string | null; cover_key: string | null; uid: string; at: number; pid: string; owner_name: string; handle: string }
interface Catalogue { people: Person[]; works: HeldWork[]; /** Handles of members whose posts are not for everyone. */ quiet: Set<string>; studios: { doc: XDoc; uid: string }[]; groups: XDoc[]; places: XDoc[]; at: number }

// Only a finished catalogue is shared: a request that is canceled half way must not leave others waiting on it.
let held: { at: number; db: D1Database; data: Catalogue } | null = null;
async function catalogue(env: Env, t: number): Promise<Catalogue> {
  if (held && held.db === env.DB && t - held.at < CATALOGUE_MS) return held.data;
  const data = await gather(env, t);
  held = { at: t, db: env.DB, data };
  return data;
}

function workFor(row: WorkRow, credits: Credit[], genres?: string[]): Work {
  // The artist is who the release is by, not who is on one of its songs.
  const artist = [...new Set(credits.filter((c) => c.role === 'primary-artist' && c.whole).map((c) => c.name))].join(', ') || row.owner_name, kind = workKind(row), year = row.release_date?.slice(0, 4) ?? '';
  const w = { id: row.id, href: '/r/' + row.id, title: row.title, artist, kind, year, cover: mediaUrl(row.cover_key), music: !row.medium };
  return { uid: row.uid, w, doc: { key: 'work:' + row.id, type: 'release', title: row.title, sub: [artist, kind, year].filter(Boolean).join(' · '), href: w.href, img: w.cover, at: row.release_date ? Date.parse(row.release_date) || row.at : row.at, owner: row.uid,
    by: [...new Set([artist, row.owner_name])].join(' '), credits: credits.map((c) => ({ name: c.name, role: c.role })), kind: row.kind, text: kind, genres, ...(w.music && { play: { work: row.id } }) } };
}
/** The works this reader may find, with nobody named whom they may not be shown (blocked either way, access ended). */
const worksFor = (cat: Catalogue, hidden: Set<string>): Work[] => cat.works.filter((x) => !hidden.has(x.uid)).map((x) => (x.credits.some((c) => c.uid && hidden.has(c.uid)) ? workFor(x.row, x.credits.filter((c) => !c.uid || !hidden.has(c.uid)), x.genres) : x.base));

async function gather(env: Env, t: number): Promise<Catalogue> {
  const db = env.DB, medium = await mediumCol(db), confirmed = await confirmedOwner(db, 'r.owner_user_id');
  const [people, studios, groups, owners, musicians, vis, works, credits] = await Promise.all([
    publicMusicians(db), publicStudios(db), safe('groups', publicClans(db), []),
    db.prepare("SELECT id, owner_user_id AS uid, created_at AS at FROM profiles WHERE status = 'published' AND kind IN ('musician', 'studio')").all<{ id: string; uid: string; at: number }>().then((r) => new Map(r.results.map((x) => [x.id, x]))),
    // Audiences belong to the person's own profile, whatever its state and whatever else they own.
    db.prepare("SELECT id, handle, owner_user_id AS uid FROM profiles WHERE kind = 'musician' AND owner_user_id IS NOT NULL").all<{ id: string; handle: string; uid: string }>().then((r) => r.results),
    narrowed(db),
    db.prepare(`SELECT r.id, r.title, r.kind, ${medium}, r.release_date, r.cover_key, r.owner_user_id AS uid, coalesce(r.published_at, r.updated_at) AS at, p.id AS pid, p.display_name AS owner_name, p.handle
      FROM releases r JOIN profiles p ON p.owner_user_id = r.owner_user_id AND p.kind = 'musician' AND p.status = 'published'
      WHERE r.status = 'published' ${confirmed} ORDER BY coalesce(r.published_at, r.updated_at) DESC LIMIT ${WORKS_MAX}`)
      .all<WorkRow>().then((r) => r.results),
    db.prepare(`SELECT c.release_id AS rid, c.name, c.role, c.user_id AS uid, c.track_id AS tid FROM release_credits c JOIN releases r ON r.id = c.release_id AND r.status = 'published'
      WHERE c.status <> 'declined' ORDER BY r.updated_at DESC LIMIT 40000`).all<{ rid: string; name: string; role: string; uid: string | null; tid: string | null }>().then((r) => r.results),
  ]);
  const pidOf = new Map(musicians.map((m) => [m.uid, m.id]));
  const opens = (pid: string | undefined, k: 'works' | 'credits' | 'demos' | 'posts' | 'joined') => { const v = pid ? vis.get(pid) : undefined; return !v || maySee(v, k, 'all'); };
  const where = (l: { city: string; region?: string; countryName?: string; precision?: string }, metro?: { name: string }) => ({ city: metro?.name ?? l.city.replace(/ area$/, ''), region: l.region ?? '', country: l.countryName ?? '' });
  const line = (p: { city: string; region: string; country: string }) => p.city || stateName(p.region) || p.country;

  const persons = people.flatMap((m): Person[] => {
    const o = owners.get(m.id);
    if (!o) return [];
    const at = where(m.location, m.metro), role = SPECIALTIES[m.primarySpecialty]?.label ?? '';
    return [{
      uid: o.uid, pid: m.id, photo: m.photo ?? null, joined: opens(m.id, 'joined') ? o.at : 0, heard: opens(m.id, 'demos'), roleKey: m.primarySpecialty, point: m.location.lat || m.location.lng ? { lat: m.metro?.lat ?? m.location.lat, lng: m.metro?.lng ?? m.location.lng } : null,
      doc: { key: 'person:' + m.id, type: 'person', title: m.name, handle: m.slug, sub: [role, line(at)].filter(Boolean).join(' · '), href: m.href ?? '/' + m.slug, img: m.photo ?? null, at: opens(m.id, 'joined') ? o.at : 0, owner: o.uid,
        roles: [m.primarySpecialty, ...m.specialties], genres: m.genres, ...at, verified: m.verification === 'verified' },
    }];
  });
  const cityOf = new Map(persons.map((p) => [p.uid, p.doc]));

  const byWork = new Map<string, Credit[]>();
  // A member who keeps their credits to themselves is not found through them.
  for (const c of credits) if (!c.uid || opens(pidOf.get(c.uid), 'credits')) (byWork.get(c.rid) ?? byWork.set(c.rid, []).get(c.rid)!).push({ name: c.name, role: c.role, uid: c.uid, whole: !c.tid });
  const workRows = works.filter((r) => opens(r.pid, 'works')).map((row): HeldWork => { const on = byWork.get(row.id) ?? [], genres = cityOf.get(row.uid)?.genres; return { uid: row.uid, row, credits: on, genres, base: workFor(row, on, genres) }; });

  const studioRows = studios.map((s) => { const at = where(s.location, s.metro); return { uid: owners.get(s.id)?.uid ?? '', doc: { key: 'studio:' + s.id, type: 'studio' as const, title: s.name, sub: [line(at), s.services.slice(0, 2).join(', ')].filter(Boolean).join(' · '), href: s.href ?? '/studios/' + s.slug,
    img: s.cover ?? s.photo ?? null, at: owners.get(s.id)?.at ?? 0, ...at, text: ['recording studio', ...s.services, ...s.equipment].join(' ')  } }; });
  const groupRows = groups.filter((g) => !g.isSample).map((g): XDoc => { const at = where(g.location, g.metro); return { key: 'group:' + g.id, type: 'group', title: g.name, handle: g.slug, sub: [g.category ? g.category[0]!.toUpperCase() + g.category.slice(1) : 'Group', line(at)].filter(Boolean).join(' · '), href: g.href ?? '/c/' + g.slug, img: g.photo ?? null, at: 0, ...at, text: g.summary }; });

  // Every city Opus knows, and any other town somebody listed here is in. A place opens in World.
  const places = CITIES.map((c): XDoc => ({ key: 'place:' + citySlug(c.name), type: 'place', title: c.name, sub: [stateName(c.region), c.countryName].filter(Boolean).join(', '), href: '/world/' + citySlug(c.name), img: null, at: 0, city: c.name, region: c.region ?? '', country: c.countryName, text: c.aliases?.join(' ') }));
  const known = new Set(CITIES.map((c) => c.name));
  for (const p of persons) if (p.doc.city && p.point && !known.has(p.doc.city)) { known.add(p.doc.city); places.push({ key: 'place:' + p.doc.city, type: 'place', title: p.doc.city, sub: [stateName(p.doc.region), p.doc.country].filter(Boolean).join(', '), href: '/world?city=' + encodeURIComponent(p.doc.city) + '&at=' + p.point.lat + ',' + p.point.lng, img: null, at: 0, city: p.doc.city, region: p.doc.region, country: p.doc.country }); }
  return { people: persons, works: workRows, quiet: new Set(musicians.filter((m) => !opens(m.id, 'posts')).map((m) => m.handle)), studios: studioRows, groups: groupRows, places, at: t };
}

// ---------- what depends on who is asking ----------

interface Links { tie: Map<string, Tie>; mutual: Map<string, number>; follows: Set<string> }
/** The member's own connections and what they share with the people listed: only edges that touch the member's own circle are read. */
async function links(env: Env, user: SessionUser, people: Person[], hidden: Set<string>): Promise<Links> {
  const db = env.DB, tie = new Map<string, Tie>();
  const own = await db.prepare("SELECT requester_id AS a, addressee_id AS b, status FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status IN ('pending', 'accepted') LIMIT 5000").bind(user.id).all<{ a: string; b: string; status: string }>();
  for (const c of own.results) { const o = c.a === user.id ? c.b : c.a; if (c.status === 'accepted' || !tie.has(o)) tie.set(o, c.status === 'accepted' ? 'connected' : c.a === user.id ? 'pending' : 'asked'); }
  const mine = new Set([...tie].filter(([, v]) => v === 'connected').map(([u]) => u)), friends = new Map<string, Set<string>>();
  if (mine.size) {
    const { results } = await db.prepare(`WITH mine AS (SELECT CASE WHEN requester_id = ?1 THEN addressee_id ELSE requester_id END AS u FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status = 'accepted')
      SELECT requester_id AS a, addressee_id AS b FROM connections WHERE status = 'accepted' AND (requester_id IN (SELECT u FROM mine) OR addressee_id IN (SELECT u FROM mine)) LIMIT 20000`).bind(user.id).all<{ a: string; b: string }>();
    const add = (x: string, y: string) => (friends.get(x) ?? friends.set(x, new Set()).get(x)!).add(y);
    for (const e of results) { add(e.a, e.b); add(e.b, e.a); }
  }
  const [mutual, follows] = await Promise.all([
    safe('mutual', mutualCounts(env, people.filter((p) => p.uid !== user.id && !hidden.has(p.uid)).map((p) => ({ userId: p.uid, profileId: p.pid })), { friends, mine, hidden }), new Map<string, number>()),
    safe('follows', db.prepare('SELECT followee_id AS u FROM follows WHERE follower_id = ? LIMIT 5000').bind(user.id).all<{ u: string }>().then((r) => new Set(r.results.map((x) => x.u))), new Set<string>()),
  ]);
  return { tie, mutual, follows };
}

const SAVES = (id: string) => 'saves:v1:' + id, SAVES_MAX = 500;
export interface SavedWork { id: string; at: number }
export async function savedWorks(env: Env, userId: string): Promise<SavedWork[]> {
  try { return await readSaves(env, userId); } catch (e) { console.error('explore saves', e); return []; }
}
/** Throws when it cannot be read: a write must never start from a list that only looks empty. */
async function readSaves(env: Env, userId: string): Promise<SavedWork[]> {
  const v = JSON.parse((await env.WAITLIST.get(SAVES(userId))) ?? '[]') as unknown;
  return Array.isArray(v) ? v.filter((x): x is SavedWork => !!x && typeof x.id === 'string' && typeof x.at === 'number') : [];
}
/** POST { save: <work id>, on }: keeps a published release for the member alone. */
export async function saveWork(env: Env, user: SessionUser, id: unknown, on: unknown): Promise<{ saved: boolean }> {
  const work = str(id, 60), list = (await readSaves(env, user.id)).filter((x) => x.id !== work);
  if (on === false) { await env.WAITLIST.put(SAVES(user.id), JSON.stringify(list)); return { saved: false }; }
  const [cat, hidden] = await Promise.all([catalogue(env, now()), hiddenOwners(env, user.id)]);
  if (!cat.works.some((x) => x.row.id === work && (x.uid === user.id || !hidden.has(x.uid)))) throw new HttpError(404, 'That release isn’t on Opus any more.');
  if (list.length >= SAVES_MAX) throw new HttpError(409, 'You’ve saved 500 releases. Take one away to save another.');
  await env.WAITLIST.put(SAVES(user.id), JSON.stringify([{ id: work, at: now() }, ...list]));
  return { saved: true };
}
/** The releases they saved that are still there for them, newest saved first. */
export async function savedReleases(env: Env, user: SessionUser): Promise<XWork[]> {
  const [ids, cat, hidden] = await Promise.all([savedWorks(env, user.id), catalogue(env, now()), hiddenOwners(env, user.id)]);
  const by = new Map(worksFor(cat, hidden).map((x) => [x.w.id, x.w]));
  return ids.flatMap((s) => { const w = by.get(s.id); return w ? [{ ...w, saved: true }] : []; });
}

const soundOf = (d: DemoCard, saved: Set<string>): XSound | null => d.current && {
  id: d.id, href: d.href, title: d.title, by: d.owner.name, byHref: d.owner.handle ? '/' + d.owner.handle : null, kind: kindLabel(d.kind), cover: soundCover(d), drawn: !d.art, src: d.current.src, ms: d.current.ms, peaks: d.current.peaks,
  bpm: d.bpm, mkey: d.musicKey, genre: d.genre, needs: d.needs.map(needLabel).filter(Boolean), saved: saved.has(d.id),
};

/** Public Sessions this member may see, with their own seat in each. */
async function sessionsFor(env: Env, user: SessionUser, hidden: Set<string>, t: number): Promise<XSession[]> {
  const db = env.DB, list = (await listOpenSessions(db, null, t, 40)).filter((s) => !hidden.has(s.host.userId));
  if (!list.length) return [];
  const ids = list.map((s) => s.id);
  const [faces, joins, invites] = await Promise.all([
    safe('faces', activityOpen(env).then((ok) => facesFor(db, ids, (u) => ok(u) && !hidden.has(u))), new Map<string, (string | null)[]>()),
    db.prepare(`SELECT session_id AS id, status FROM open_session_joins WHERE user_id = ?1 AND session_id IN (${slots(ids.length, 2)})`).bind(user.id, ...ids).all<{ id: string; status: string }>().then((r) => new Map(r.results.map((x) => [x.id, x.status]))),
    safe('invites', db.prepare(`SELECT session_id AS id FROM open_session_invites WHERE user_id = ?1 AND session_id IN (${slots(ids.length, 2)})`).bind(user.id, ...ids).all<{ id: string }>().then((r) => new Set(r.results.map((x) => x.id))), new Set<string>()),
  ]);
  return list.map((s): XSession => {
    const j = joins.get(s.id);
    const seat: Seat = s.host.userId === user.id || j === 'accepted' ? 'in' : invites.has(s.id) ? 'invited' : j === 'requested' ? 'asked' : s.left <= 0 ? 'full' : 'none';
    return { id: s.id, href: s.href, title: s.title, host: { name: s.host.name, href: s.host.handle ? '/' + s.host.handle : null, photo: s.host.photo }, city: s.city, remote: s.remote, lookingFor: s.lookingFor ?? '', live: s.startAt <= t, startAt: s.startAt, when: s.when,
      spots: s.spots, left: s.left, faces: faces.get(s.id) ?? [], seat };
  }).sort((a, b) => Number(b.live) - Number(a.live) || a.startAt - b.startAt);
}

// ---------- the page ----------

export async function explorePage(env: Env, user: SessionUser, t = now()): Promise<XPage> {
  const db = env.DB;
  const [cat, hidden, me, prefs] = await Promise.all([
    catalogue(env, t), hiddenOwners(env, user.id),
    db.prepare(`SELECT p.display_name, p.primary_specialty, (SELECT group_concat(specialty) FROM profile_specialties s WHERE s.profile_id = p.id AND s.is_primary = 0) AS more, (SELECT group_concat(genre, '|') FROM profile_genres g WHERE g.profile_id = p.id) AS genres,
        COALESCE(m.name, pl.name) AS city, COALESCE(m.lat, pl.lat) AS lat, COALESCE(m.lng, pl.lng) AS lng FROM profiles p LEFT JOIN places pl ON pl.id = p.place_id LEFT JOIN places m ON m.id = pl.metro_id WHERE p.owner_user_id = ? AND p.kind = 'musician'`)
      .bind(user.id).first<{ display_name: string | null; primary_specialty: string | null; more: string | null; genres: string | null; city: string | null; lat: number | null; lng: number | null }>(),
    getPrefs(env, user.id),
  ]);
  const off = new Set(prefs.hidden), open = (uid: string) => !hidden.has(uid) && uid !== user.id;
  const others = cat.people.filter((p) => open(p.uid) && !off.has(p.doc.key));
  const [net, live, sessions, cards, saved, kept, posts, services, wanted] = await Promise.all([
    links(env, user, cat.people, hidden), safe('live', liveNow(env, user.id, off, t), []), safe('sessions', sessionsFor(env, user, hidden, t), []),
    safe('sounds', listPublicDemos(db, user, { notMine: true, max: 60 }), []), safe('saved', listSaved(db, user).then((r) => new Set(r.map((d) => d.id))), new Set<string>()), savedWorks(env, user.id).then((r) => new Set(r.map((x) => x.id))),
    safe('posts', feedPage(env, user, 'for-you', null, t).then((r) => r.items), []), safe('services', serviceSource.list(env, user, 60), []), safe('wanted', opportunitySource.list(env, user, 12), []),
  ]);
  const room = new Map(sessions.map((s) => [s.href, s])), liveBy = new Map(live.map((l) => [l.pid, room.get(l.href) ?? null]));
  const demos = cards.filter((d) => !hidden.has(d.owner.userId) && !off.has('demo:' + d.id));
  const soundBy = new Map<string, XSound>(), aloud = new Set(cat.people.filter((p) => p.heard).map((p) => p.uid));
  for (const d of demos) { const s = soundOf(d, saved); if (s && aloud.has(d.owner.userId) && !soundBy.has(d.owner.userId)) soundBy.set(d.owner.userId, s); }
  const worksBy = new Map<string, XWork[]>();
  const works = worksFor(cat, hidden).filter((x) => !off.has(x.doc.key)).sort((a, b) => b.doc.at - a.doc.at);
  for (const x of works) (worksBy.get(x.uid) ?? worksBy.set(x.uid, []).get(x.uid)!).push({ ...x.w, saved: kept.has(x.w.id) });
  const hireBy = new Map(services.map((s) => [s.person.userId, { href: s.href, title: s.title, price: s.price ?? '' }]));

  const mine: Me = { roles: [me?.primary_specialty ?? '', ...(me?.more?.split(',') ?? [])].filter(Boolean), genres: me?.genres?.split('|') ?? [], city: me?.city ?? '', seeks: prefs.looking.flatMap((k) => [...(lookingOf(k)?.specialties ?? [])]) };
  type R = Rankable & { p: Person };
  const ranked = rankPeople(others.map((p): R => ({ p, key: p.doc.key, at: p.joined, roleKey: p.roleKey, genres: p.doc.genres ?? [], city: p.doc.city ?? '', mutual: net.mutual.get(p.uid) ?? 0, tie: net.tie.get(p.uid) ?? 'none', verified: !!p.doc.verified, photo: !!p.photo,
    plays: soundBy.has(p.uid) || !!worksBy.get(p.uid)?.some((w) => w.music), live: liveBy.has(p.pid), hire: hireBy.has(p.uid) })), mine, t);
  const view = ({ item: { p, mutual, tie }, why }: { item: R; why: string }): XPerson => ({
    pid: p.pid, name: p.doc.title, handle: p.doc.handle ?? '', href: p.doc.href, photo: p.photo, role: roleLabel(p.roleKey), roleKey: p.roleKey, city: p.doc.city ?? '', region: stateName(p.doc.region), genres: p.doc.genres ?? [], verified: !!p.doc.verified, why, tie, follows: net.follows.has(p.uid), mutual,
    hire: hireBy.get(p.uid) ?? null, works: (worksBy.get(p.uid) ?? []).slice(0, 6), sound: soundBy.get(p.uid) ?? null, live: liveBy.get(p.pid) ?? null,
  });
  const people = ranked.slice(0, 24).map(view);

  // Who is where, from what each of them shows.
  let around: XPage['around'] = null;
  if (mine.city) {
    const here = ranked.filter((r) => r.item.city === mine.city), href = CITIES.some((c) => c.name === mine.city) ? '/world/' + citySlug(mine.city) : '/world?city=' + encodeURIComponent(mine.city) + '&at=' + me!.lat + ',' + me!.lng;
    const at = { lat: me!.lat ?? 0, lng: me!.lng ?? 0 };
    const list = here.length ? here : ranked.filter((r) => r.item.p.point && r.item.city).sort((a, b) => kmApart(at, a.item.p.point!) - kmApart(at, b.item.p.point!));
    if (list.length) around = { city: mine.city, href, near: !here.length, people: list.slice(0, 6).map(view) };
  }
  const disciplines = bySpecialty(others.map((p) => ({ roleKey: p.roleKey, role: roleLabel(p.roleKey) })));
  return {
    me: { uid: user.id, first: (me?.display_name ?? '').trim().split(/\s+/)[0] ?? '', city: mine.city }, people, around, disciplines,
    live: sessions.filter((s) => s.live), soon: sessions.filter((s) => !s.live).slice(0, 4),
    releases: takeTurns(works.filter((x) => x.uid !== user.id && x.w.cover), (x) => x.uid, 12).map((x) => ({ ...x.w, saved: kept.has(x.w.id) })),
    sounds: takeTurns(rankSounds(demos.map((d) => ({ d, needs: d.needs as string[], at: d.updatedAt })), mine), (x) => x.d.owner.userId, 10).flatMap((x) => { const s = soundOf(x.d, saved); return s ? [s] : []; }),
    posts: posts.filter((e) => !cat.quiet.has(e.post.by.handle) && !e.post.mine && !e.post.activity && (e.post.body || e.post.pics.length)).slice(0, 6).map(({ post: p }) => ({ id: p.id, href: p.href, body: p.body, pic: p.pics[0] ?? null, at: p.at, by: { name: p.by.name, href: '/' + p.by.handle, photo: p.by.photo ?? null } })),
    offers: [...wanted, ...services].filter((o) => !hidden.has(o.person.userId) && !off.has(o.key)).slice(0, 6).map((o) => ({ key: o.key, href: o.href, title: o.title, line: o.line, price: o.price ?? '', by: o.person.name, photo: o.person.photo, wanted: o.kind === 'opportunity' })),
    studios: cat.studios.filter((s) => open(s.uid)).slice(0, 6).map(({ doc: d }) => ({ href: d.href, name: d.title, city: d.city ?? '', photo: d.img, line: d.sub })),
  };
}

// ---------- search ----------

/** Everything this member may find, as search documents. */
async function documents(env: Env, user: SessionUser, q: string, t: number): Promise<{ docs: XDoc[]; city: string }> {
  const [cat, hidden] = await Promise.all([catalogue(env, t), hiddenOwners(env, user.id)]);
  const words = q.trim().length > 2;
  const [net, live, sessions, cards, services, wanted, posts, me] = await Promise.all([
    links(env, user, cat.people, hidden), safe('live', liveNow(env, user.id, new Set(), t), []), safe('sessions', sessionsFor(env, user, hidden, t), []), safe('sounds', listPublicDemos(env.DB, user, { max: 60 }), []),
    safe('services', serviceSource.list(env, user, 100), []), safe('wanted', opportunitySource.list(env, user, 60), []), words ? safe('posts', searchPosts(env, user, q), []) : [],
    env.DB.prepare("SELECT COALESCE(m.name, pl.name) AS city FROM profiles p JOIN places pl ON pl.id = p.place_id LEFT JOIN places m ON m.id = pl.metro_id WHERE p.owner_user_id = ? AND p.kind = 'musician'").bind(user.id).first<{ city: string }>(),
  ]);
  const home = new Map(cat.people.map((p) => [p.uid, p.doc])), on = new Set(live.map((l) => l.pid)), hire = new Set(services.map((s) => s.person.userId));
  const place = (uid: string) => { const p = home.get(uid); return { city: p?.city, region: p?.region, country: p?.country }; };
  // What each person can be heard through, from their own row: a public Sound first, else a release.
  const heard = new Map<string, NonNullable<XDoc['play']>>(), aloud = new Set(cat.people.filter((p) => p.heard).map((p) => p.uid)), works = worksFor(cat, hidden);
  for (const d of cards) if (d.current && !hidden.has(d.owner.userId) && aloud.has(d.owner.userId) && !heard.has(d.owner.userId)) heard.set(d.owner.userId, { src: d.current.src, ms: d.current.ms, title: d.title, img: soundCover(d) });
  for (const w of works) if (w.w.music && !heard.has(w.uid)) heard.set(w.uid, { work: w.w.id, title: w.w.title, img: w.w.cover });
  const docs: XDoc[] = [
    ...cat.people.filter((p) => !hidden.has(p.uid)).map((p) => ({ ...p.doc, live: on.has(p.pid), hire: hire.has(p.uid), mutual: net.mutual.get(p.uid) ?? 0, connected: net.tie.get(p.uid) === 'connected', pending: ['pending', 'asked'].includes(net.tie.get(p.uid) ?? ''), ...(heard.has(p.uid) && { play: heard.get(p.uid) }), mine: p.uid === user.id })),
    ...cards.filter((d) => d.current && !hidden.has(d.owner.userId)).map((d): XDoc => ({ key: 'demo:' + d.id, type: 'sound', title: d.title, sub: [d.owner.name, kindLabel(d.kind), d.bpm && d.bpm + ' BPM', d.musicKey].filter(Boolean).join(' · '), href: d.href, img: soundCover(d), at: d.updatedAt, by: d.owner.name,
      kind: d.kind, bpm: d.bpm, mkey: d.musicKey, mood: d.mood, instrument: d.instrument, needs: d.needs, genres: d.genre ? d.genre.split(/[,/]/).map((g) => g.trim()) : [], text: [d.context, moodLabel(d.mood), kindLabel(d.kind), ...d.needs.map(needLabel)].join(' '), ...place(d.owner.userId), play: { src: d.current!.src, ms: d.current!.ms } })),
    ...works.map((w) => w.doc),
    ...sessions.map((s): XDoc => ({ key: 'session:' + s.id, type: 'session', title: s.title, sub: [s.host.name, s.live ? '' : s.when, s.remote ? 'Remote' : s.city].filter(Boolean).join(' · '), href: s.href, img: s.host.photo, at: s.startAt, by: s.host.name, live: s.live, remote: s.remote, ...(!s.remote && { city: s.city }), text: s.lookingFor })),
    ...cat.studios.filter((s) => !hidden.has(s.uid)).map((s) => s.doc), ...cat.groups,
    ...[...services, ...wanted].filter((o) => !hidden.has(o.person.userId)).map((o): XDoc => ({ key: o.key, type: o.kind, title: o.title, sub: [o.person.name, o.line, o.price].filter(Boolean).join(' · '), href: o.href, img: o.person.photo, at: o.at, by: o.person.name, paid: true, remote: !!o.remote, hire: o.kind === 'service',
      price: priceOf(o.price), roles: o.kind === 'service' ? home.get(o.person.userId)?.roles : undefined, text: categoryLabel(o.category ?? ''), ...place(o.person.userId) })),
    ...posts.map((p): XDoc => ({ key: 'post:' + p.id, type: 'post', title: p.body.length > 90 ? p.body.slice(0, 88).replace(/\s+\S*$/, '') + '…' : p.body || 'Post', sub: p.by.name, href: p.href, img: p.pics[0] ?? p.by.photo ?? null, at: p.at, by: p.by.name, text: p.body })),
    ...cat.places,
  ];
  return { docs, city: me?.city ?? '' };
}
const priceOf = (s?: string) => { const m = /\$\s*(\d[\d,]*)/.exec(s ?? ''); return m ? Number(m[1]!.replace(/,/g, '')) : null; };

export async function exploreSearch(env: Env, user: SessionUser, ask: XAsk, t = now()): Promise<XResult & { complete: Completion[] }> {
  const { docs, city } = await documents(env, user, ask.q, t);
  return { ...search(docs, ask, { city }), complete: ask.type || ask.on?.length ? [] : complete(docs, ask.q, { city }) };
}
