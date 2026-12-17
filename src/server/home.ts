/**
 * Home (Bogo 2026-12-14, "Home 1 Focus, incorporating Home 3's prioritization of actionable activity"): the member's
 * central place. Everything here is a real row that belongs to, or is addressed to, this member:
 *  - Jump back in: the session they are in right now, their own and shared Demos, their sessions coming up, their city,
 *    and (for someone starting out) the one or two real first steps. Places they opened on this device are added in the
 *    browser from `src/scripts/recent.ts`; the server keeps no record of what a member opens.
 *  - Requests: the notification list (src/server/notify.ts). Sessions: theirs first, then public ones live or coming up.
 *  - For you: the people Discover would suggest, each with its one true reason. From Opus: upcoming public events hosted
 *    by a Founder profile (Opus's own), nothing else. The Line: their city and their connections' cities, by the clock.
 * A part with nothing true to show is left out by the page. Nothing is invented.
 */
import type { SessionUser } from './session';
import type { HapRow } from './happening';
import { PLACE_BY_ID } from '@/data/places';
import { CITIES, citySlug } from '@/data/cities';
import { guideFor, photoSrc } from '@/data/city-guides';
import { tzForPlace } from '@/lib/place-tz';
import { mediaUrl } from './profiles';
import { circleNow, type CircleNow } from './circle';
import { demosReady, listMyDemos, type DemoCard } from './demos';
import { kindLabel } from '@/lib/sounds';
import { RELEASE_KINDS } from '@/data/music';
import { mySessionRows } from './live';
import { listPublicEvents, type EventView } from './events';
import { discover, type PersonItem, type SessionItem } from './discover';
import { listNotifications } from './notify';
import { nextSteps, type Step } from './next-steps';

export type JumpKind = 'live' | 'session' | 'demo' | 'release' | 'city' | 'start';
export interface Jump {
  key: string; kind: JumpKind; title: string; sub: string; href: string;
  /** The picture, when there is a real one. `round` for a person's face (a session is its host). */
  img: string | null; round?: boolean; icon?: 'plus' | 'person' | 'pin' | 'wave';
  demo?: DemoCard; session?: HapRow; step?: Step; line?: string;
  /** The member's own published release: "Mixtape · 9 tracks". */
  release?: { line: string };
}
export interface Tick { city: string; tz: string; n: number; me: boolean }
export interface HomeData {
  me: { name: string; first: string; handle: string | null; photo: string | null; published: boolean; hasProfile: boolean };
  jump: Jump[];
  notes: Awaited<ReturnType<typeof listNotifications>>;
  mine: HapRow[];
  open: SessionItem[];
  /** Connections in a Session or online right now (circle.ts). */
  now: CircleNow[];
  people: { item: PersonItem; why: string }[];
  draft: boolean;
  fromOpus: EventView[];
  line: Tick[];
  counts: { works: number; connections: number };
}

const soft = async <T,>(p: Promise<T>, empty: T): Promise<T> => { try { return await p; } catch (e) { console.error('home', e); return empty; } };
const WEEK = 7 * 86_400_000;

export async function homeData(env: Env, user: SessionUser, t = Date.now()): Promise<HomeData> {
  const db = env.DB;
  const profile = await soft(db.prepare(
    "SELECT id, handle, display_name, status, photo_key, place_id, location_visibility FROM profiles WHERE owner_user_id = ? AND kind = 'musician'")
    .bind(user.id).first<{ id: string; handle: string; display_name: string; status: string; photo_key: string | null; place_id: string | null; location_visibility: string | null }>(), null);

  const [demos, sessions, notesAll, d, steps, events, conn, works] = await Promise.all([
    soft(listMyDemos(db, user), { mine: [], shared: [], asked: [], usage: { used: 0, max: 0 } } as Awaited<ReturnType<typeof listMyDemos>>),
    soft(mySessionRows(env, user.id, t), [] as HapRow[]),
    soft(listNotifications(db, user.id, 40), []),
    soft(discover(env, user, t), null),
    soft(nextSteps(env, user, 2), null),
    soft(listPublicEvents(db, { limit: 40 }, t), [] as EventView[]),
    soft(db.prepare(`SELECT p.place_id FROM connections c
        JOIN profiles p ON p.owner_user_id = (CASE WHEN c.requester_id = ?1 THEN c.addressee_id ELSE c.requester_id END) AND p.kind = 'musician'
        WHERE (c.requester_id = ?1 OR c.addressee_id = ?1) AND c.status = 'accepted' AND p.status = 'published'
          AND COALESCE(p.location_visibility, 'city') IN ('city', 'metro') AND p.place_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.blocker_id = ?1 AND k.blocked_id = p.owner_user_id) OR (k.blocker_id = p.owner_user_id AND k.blocked_id = ?1))
        LIMIT 1000`).bind(user.id).all<{ place_id: string }>().then((r) => r.results), [] as { place_id: string }[]),
    soft(db.prepare("SELECT COUNT(*) AS n FROM releases WHERE owner_user_id = ? AND status = 'published'").bind(user.id).first<{ n: number }>().then((r) => r?.n ?? 0), 0),
  ]);
  // The member's own published releases (Bogo 2026-12-17: Home like the mock-up, where his releases lead the row).
  const rels = await soft(db.prepare(`SELECT r.id, r.title, r.kind, r.cover_key, (SELECT COUNT(*) FROM release_tracks t WHERE t.release_id = r.id) AS tracks
      FROM releases r WHERE r.owner_user_id = ? AND r.status = 'published' AND r.cover_key IS NOT NULL
      ORDER BY coalesce(r.release_date, '') DESC, r.published_at DESC LIMIT 3`).bind(user.id)
    .all<{ id: string; title: string; kind: string; cover_key: string; tracks: number }>().then((r) => r.results), [] as { id: string; title: string; kind: string; cover_key: string; tracks: number }[]);
  const connCount = await soft(db.prepare("SELECT COUNT(*) AS n FROM connections WHERE (requester_id = ?1 OR addressee_id = ?1) AND status = 'accepted'").bind(user.id).first<{ n: number }>().then((r) => r?.n ?? 0), 0);

  // ---- Jump back in ----
  // A Demo that was taken down stays in the owner's list on the Demos page, but is not somewhere to jump back to.
  const removed = new Set(demos.mine.length ? (await soft(db.prepare("SELECT id FROM demos WHERE owner_user_id = ? AND status = 'removed'").bind(user.id).all<{ id: string }>().then((r) => r.results), [])).map((r) => r.id) : []);
  const jump: Jump[] = [];
  const mine = [...sessions].sort((a, b) => Number(!!b.live) - Number(!!a.live) || a.at - b.at);
  const seated = (r: HapRow) => r.role === 'host' || r.role === 'going';
  for (const s of mine.filter((r) => r.live && seated(r)).slice(0, 1)) jump.push({ key: s.key, kind: 'live', title: s.title, sub: 'Live now', href: s.href, img: s.image, round: true, session: s });
  const relJump = rels.map((r): Jump => { const k = (RELEASE_KINDS as Record<string, string>)[r.kind] ?? 'Release';
    return { key: 'release:' + r.id, kind: 'release', title: r.title, sub: k, href: '/r/' + r.id, img: mediaUrl(r.cover_key), release: { line: [k, r.tracks > 1 ? r.tracks + ' tracks' : ''].filter(Boolean).join(' · ') } }; });
  jump.push(...relJump.slice(0, 1));
  const own = demos.mine.filter((x) => !x.finished && !removed.has(x.id)).slice(0, 3);
  for (const x of own) jump.push({ key: 'demo:' + x.id, kind: 'demo', title: x.title, sub: x.kind === 'demo' ? 'Unfinished song' : kindLabel(x.kind), href: x.href, img: x.art, icon: 'wave', demo: x });
  for (const s of mine.filter((r) => !r.live).slice(0, 2)) jump.push({ key: s.key, kind: 'session', title: s.title, sub: s.role === 'invited' ? 'Invited' : 'Session', href: s.href, img: s.image, round: true, session: s });
  for (const x of demos.shared.filter((x) => !x.finished).slice(0, 2)) jump.push({ key: 'demo:' + x.id, kind: 'demo', title: x.title, sub: x.owner.name, href: x.href, img: x.art, icon: 'wave', demo: x });
  jump.push(...relJump.slice(1));
  // Someone starting out: their real first steps lead (finish the profile, confirm the email), then the first Demo.
  const first = (steps?.steps ?? []).filter((s) => ['profile', 'email', 'live', 'photo'].includes(s.key)).slice(0, 1);
  for (const s of first) jump.unshift({ key: 'start:' + s.key, kind: 'start', title: s.title, sub: 'Start here', href: s.href, img: null, icon: 'person', step: s });
  // The first Demo, offered only to someone who can upload one now (the same gates the upload form has).
  const canDemo = !!profile && user.emailConfirmed && (await soft(demosReady(db), false));
  if (canDemo && !demos.mine.length && !demos.shared.length) jump.splice(first.length + jump.filter((j) => j.kind === 'live').length, 0, { key: 'start:demo', kind: 'start', title: 'Upload sound', sub: 'Sound', href: '/sounds/new', img: null, icon: 'plus', line: 'Only you can hear it until you choose otherwise.' });
  const place = profile?.place_id ? PLACE_BY_ID.get(profile.place_id) : undefined;
  const metro = place ? PLACE_BY_ID.get(place.metroId) ?? place : undefined;
  if (metro) {
    const known = CITIES.some((c) => c.name === metro.name);
    const guide = known ? guideFor(citySlug(metro.name)) : undefined;
    jump.push({ key: 'city:' + metro.id, kind: 'city', title: metro.name, sub: 'World', href: known ? '/world/' + citySlug(metro.name) : '/world?city=' + encodeURIComponent(metro.name),
      img: guide?.photo ? photoSrc(guide.photo) : null, icon: 'pin' });
  }

  // ---- Requests ----
  const notes = notesAll
    .filter((x) => x.kind !== 'connection_request' || x.state === 'pending')
    .filter((x) => x.unread || t - x.at < WEEK);

  // ---- Sessions other people opened (public, live or soon): only what Discover already may show this member ----
  const mineKeys = new Set(mine.map((r) => r.href));
  const open = d ? [...d.live, ...d.upcoming].map((r) => r.item).filter((s) => !mineKeys.has(s.href)).slice(0, 3) : [];

  // ---- From Opus: public events hosted by a Founder profile ----
  const founders = events.length ? new Set((await soft(db.prepare("SELECT id FROM profiles WHERE distinction = 'founder'").all<{ id: string }>().then((r) => r.results), [])).map((r) => r.id)) : new Set<string>();
  const fromOpus = events.filter((e) => founders.has(e.organizer.profileId)).slice(0, 4);

  // ---- The Line: the member's city and their connections' cities, west to east by the clock ----
  const cities = new Map<string, Tick & { off: number }>();
  const offset = (tz: string) => { try { const s = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(new Date(t)).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'; const m = /GMT([+-])(\d+)(?::(\d+))?/.exec(s); return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0; } catch { return 0; } };
  const add = (placeId: string | null | undefined, me: boolean) => {
    const p = placeId ? PLACE_BY_ID.get(placeId) : undefined; if (!p) return;
    const m = PLACE_BY_ID.get(p.metroId) ?? p; const tz = tzForPlace(m); if (!tz) return;
    const c = cities.get(m.id); if (c) { c.n += me ? 0 : 1; c.me = c.me || me; } else cities.set(m.id, { city: m.name, tz, n: me ? 0 : 1, me, off: offset(tz) });
  };
  // Only where a member shows their city (or metro) anywhere else: "region" and "hidden" never name a city here either.
  if (profile && ['city', 'metro'].includes(profile.location_visibility ?? 'city')) add(profile.place_id, true);
  for (const c of conn) add(c.place_id, false);
  const all = [...cities.values()];
  const line = all.some((c) => !c.me) ? all.sort((a, b) => Number(b.me) - Number(a.me) || b.n - a.n).slice(0, 6).sort((a, b) => a.off - b.off).map(({ off: _o, ...x }) => x) : [];

  const nowOn = await soft(circleNow(env, user.id, t), [] as CircleNow[]);

  const name = profile?.display_name ?? '';
  return {
    now: nowOn,
    me: { name, first: d?.me.first ?? name.split(/\s+/)[0] ?? '', handle: profile?.handle ?? null, photo: profile?.photo_key ? mediaUrl(profile.photo_key) : null, published: profile?.status === 'published', hasProfile: !!profile },
    jump: jump.slice(0, 8), notes, mine, open,
    people: d && !d.draft ? d.people.slice(0, 8).map((r) => ({ item: r.item, why: r.why })) : [],
    draft: !!d?.draft, fromOpus, line,
    counts: { works, connections: connCount },
  };
}
