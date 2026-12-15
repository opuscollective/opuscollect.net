/**
 * Happening: what is going on in one city, gathered from data that already exists
 * (listening parties, events, studios, members). Real rows only; a quiet city shows as quiet.
 */
import { hasInWorld } from './schema';
import { PLACE_BY_ID, type Place } from '@/data/places';
import { citySlug } from '@/data/cities';
import { SPECIALTIES } from '@/data/specialties';
import { directory } from './directory';
import { listPublicEvents, myEvents, ROLE_LABEL } from './events';
import { listPublicParties } from './parties';
import { mediaUrl } from './profiles';
import type { StudioListing } from '@/types/directory';
import { feedbackReady, listTracks, type FeedbackTrack } from './feedback';
import { listMyBookings } from './bookings';
import { listOpenSessions, mySessions, type OpenSession } from './open-sessions';
import { upcomingExternal } from './live';

export interface HappeningItem { kind: 'party' | 'event'; href: string; title: string; by: string; when: string; at: number; image: string | null; live: boolean; tag: string; show?: boolean; listening?: number }
export interface HappeningPerson { id: string; href: string; name: string; photo: string | null; specialty: string; isNew: boolean; at: number }
export interface HappeningStudio { href: string; name: string; photo: string | null; line: string; isSample: boolean }
export interface Happening {
  city: Place; slug: string;
  items: HappeningItem[]; mine: { href: string; title: string; when: string; role: string }[];
  studios: HappeningStudio[]; people: HappeningPerson[]; anyNew: boolean;
}

const NEW_MS = 30 * 86_400_000;
const soft = async <T>(p: Promise<T>, fallback: T): Promise<T> => { try { return await p; } catch { return fallback; } };

export async function happeningIn(env: Env, metroId: string, userId: string | null, t = Date.now()): Promise<Happening | null> {
  const city = PLACE_BY_ID.get(metroId);
  if (!city || city.kind !== 'metro') return null;
  const listed = (await hasInWorld(env.DB)) ? 'AND p.in_world = 1' : '';
  const [parties, events, dir, people, mine] = await Promise.all([
    soft(listPublicParties(env, t), []),
    soft(listPublicEvents(env.DB, { placeId: city.id, limit: 12 }, t), []),
    soft(directory(env, userId), { listings: [], includesSample: false }),
    soft(env.DB.prepare(
      `SELECT p.id, (SELECT r.cover_key FROM releases r WHERE r.owner_user_id = p.owner_user_id AND r.status = 'published' AND r.cover_key IS NOT NULL ORDER BY COALESCE(r.release_date, '') DESC, r.updated_at DESC LIMIT 1) AS art_key, p.handle, p.display_name, p.photo_key, p.primary_specialty, p.created_at FROM profiles p JOIN places pl ON pl.id = p.place_id
       WHERE p.kind = 'musician' AND p.status = 'published' ${listed} AND coalesce(pl.metro_id, pl.id) = ? AND coalesce(p.location_visibility, 'city') IN ('city', 'metro')
       ORDER BY p.created_at DESC LIMIT 8`).bind(city.id).all<{ id: string; art_key: string | null; handle: string; display_name: string; photo_key: string | null; primary_specialty: string | null; created_at: number }>().then((r) => r.results), []),
    userId ? soft(myEvents(env.DB, userId, t), []) : Promise.resolve([]),
  ]);
  const items: HappeningItem[] = [
    ...parties.filter((p) => p.city === city.name).map((p): HappeningItem => ({ kind: 'party', href: p.href, title: p.title, by: p.host, when: p.label, at: p.startsAt, image: p.cover, live: p.live, tag: 'Listening party', listening: p.listening })),
    ...events.map((e): HappeningItem => ({ kind: 'event', href: e.href, title: e.title, by: [e.venue, e.organizer.name].filter(Boolean).join(' · '), when: e.when, at: e.startAt, image: e.image, live: e.startAt <= t, tag: eventKind(e.category, e.categoryLabel).tag, show: eventKind(e.category, e.categoryLabel).kind === 'show' })),
  ].sort((a, b) => Number(b.live) - Number(a.live) || a.at - b.at).slice(0, 12);
  const inCity = (l: { location: { city: string }; metro?: { name: string } }) => l.metro?.name === city.name || l.location.city === city.name || l.location.city === `${city.name} area`;
  const studios = dir.listings.filter((l): l is StudioListing => l.kind === 'studio' && inCity(l)).slice(0, 4)
    .map((s) => ({ href: s.href ?? `/studios/${s.slug}`, name: s.name, photo: s.cover ?? s.photo ?? null, line: [s.priceFrom ? `From ${s.priceFrom}` : null, s.services.slice(0, 2).join(', ') || null].filter(Boolean).join(' · '), isSample: !!s.isSample }));
  // Only people World lists to this viewer (confirmed, not revoked, not blocked either way).
  const listedIds = new Set(dir.listings.map((l) => l.id));
  const ppl = people.filter((r) => listedIds.has(r.id)).map((r) => ({ id: r.id, href: `/${r.handle}`, name: r.display_name, photo: mediaUrl(r.photo_key) ?? mediaUrl(r.art_key), specialty: SPECIALTIES[r.primary_specialty as keyof typeof SPECIALTIES]?.label ?? 'Opus member', isNew: t - r.created_at < NEW_MS, at: r.created_at }));
  return {
    city, slug: citySlug(city.name), items,
    mine: mine.filter((m) => m.role === 'invited' || m.role === 'hosting' || m.role === 'performing').slice(0, 4).map((m) => ({ href: m.event.href, title: m.event.title, when: m.event.when, role: ROLE_LABEL[m.role] })),
    studios, people: ppl, anyNew: ppl.some((p) => p.isNew),
  };
}

/**
 * The home screen's Happening panel (Bogo 2026-11-29): one schedule for the member's city, cut by the page into
 * Tonight, This week and This month. `up` rows are dated and still ahead (or live); `new` rows are things that
 * just arrived (a song posted, a member who joined). Public studio sessions (open-sessions.ts) are `up` rows. `global` is the same from everywhere, shown when the city is quiet.
 * Real rows only. A member's own booked sessions are included for them alone.
 */
export type HapKind = 'session' | 'show' | 'event' | 'party' | 'song' | 'member';
/** `need`: who a session is looking for. `count`: accepted people against the host's cap, "4 / 10". */
export interface HapRow { /** Session rows: the host's name, the city it is listed under, people in against the cap, up to three of their pictures, and (for the member's own rows) where they stand and how many are asking. */ host?: string; city?: string; taken?: number; spots?: number; faces?: (string | null)[]; role?: 'host' | 'going' | 'invited' | 'asked'; asking?: number; /** A session held online rather than in a room. */ remote?: boolean; /** Where a session runs when it isn't on Opus; the card wears that source's mark and opens there. */ src?: 'discord'; /** People in the voice channel right now. */ voice?: number; /** The member's profile id on 'member' rows, for their live status. */ pid?: string; kind: HapKind; need?: string; count?: string; /** No time chip (a person to meet, not a moment). */ plain?: boolean; key: string; when: 'up' | 'new'; at: number; href: string; title: string; sub: string; image: string | null; round?: boolean; tag: string; live?: boolean; mine?: boolean; /** A Session that is over (the member's Recent list). */ ended?: boolean; /** The room is locked: no new requests. */ locked?: boolean; /** Invite only. */ priv?: boolean }
export interface HapFeed { city: Place | null; slug: string; local: HapRow[]; global: HapRow[] }

const MONTH_MS = 31 * 86_400_000;
const SHOWS = new Set(['performance', 'open_mic', 'showcase']);
/** What an event is, said plainly on its card: a show, or the kind of event. */
const eventKind = (category: string, label: string): { kind: HapKind; tag: string } => (SHOWS.has(category) ? { kind: 'show', tag: category === 'performance' ? 'Show' : label } : { kind: 'event', tag: category === 'other' ? 'Event' : label });
const song = (s: FeedbackTrack, withCity: boolean): HapRow => ({ kind: 'song', key: 'song:' + s.id, when: 'new', at: s.at, href: s.by.handle ? '/' + s.by.handle : s.url, title: s.title, sub: [s.by.name, withCity ? s.by.city : ''].filter(Boolean).join(' · '), image: s.artwork || null, tag: 'Song' });
export const session = (s: OpenSession, withCity: boolean): HapRow => ({ kind: 'session', ...(s.inviteOnly ? { priv: true } : {}), host: s.host.name, city: s.city, taken: s.taken, spots: s.spots, remote: s.remote, need: s.lookingFor, count: `${s.taken} / ${s.spots}`, key: 'osession:' + s.id, when: 'up', at: s.startAt, href: s.href, title: s.title,
  sub: [s.studio || s.host.name, withCity ? s.city : ''].filter(Boolean).join(' · '), image: s.host.photo, round: true, tag: 'Session', live: s.startAt <= Date.now() });
const order = (rows: HapRow[]) => [...rows.filter((r) => r.when === 'up').sort((a, b) => Number(!!b.live) - Number(!!a.live) || a.at - b.at), ...rows.filter((r) => r.when === 'new').sort((a, b) => b.at - a.at)];

export async function happeningFeed(env: Env, metroId: string | null, userId: string | null, t = Date.now()): Promise<HapFeed> {
  const songsOn = await feedbackReady(env.DB);
  const [h, localSongs, globalSongs, allEvents, allParties, bookings, openSessions, mine, fedIn] = await Promise.all([
    metroId ? soft(happeningIn(env, metroId, userId, t), null) : Promise.resolve(null),
    metroId && songsOn ? soft(listTracks(env.DB, userId, metroId, 12), []) : Promise.resolve([]),
    songsOn ? soft(listTracks(env.DB, userId, null, 12), []) : Promise.resolve([]),
    soft(listPublicEvents(env.DB, { limit: 12 }, t), []),
    soft(listPublicParties(env, t), []),
    userId ? soft(listMyBookings(env.DB, userId), []) : Promise.resolve([]),
    soft(listOpenSessions(env.DB, null, t, 40), []),
    userId ? soft(mySessions(env.DB, userId, t), []) : Promise.resolve([]),
    soft(upcomingExternal(env, t), []),
  ]);
  const local: HapRow[] = [];
  if (h) {
    for (const x of h.items) if (x.live || x.at < t + MONTH_MS) local.push({ kind: x.kind === 'party' ? 'party' : x.show ? 'show' : 'event', key: x.kind + ':' + x.href, when: 'up', at: x.at, href: x.href, title: x.title, sub: x.by, image: x.image, tag: x.tag, live: x.live });
    for (const p of h.people) if (p.isNew) local.push({ kind: 'member', key: 'member:' + p.href, when: 'new', at: p.at, href: p.href, title: p.name, sub: p.specialty, image: p.photo, round: true, tag: 'Joined', pid: p.id });
  }
  // The member's own accepted sessions: theirs alone, wherever the studio is.
  for (const b of bookings) if (b.status === 'accepted' && b.start_at && b.start_at > t - 3 * 3_600_000 && b.start_at < t + MONTH_MS) {
    local.push({ kind: 'session', key: 'session:' + b.id, when: 'up', at: b.start_at, href: '/account/bookings', title: b.service_name, sub: b.studio_name, image: null, tag: 'Your session', mine: true });
  }
  // Public studio sessions in this city, and the member's own wherever they are (hosting, or accepted into).
  const own = new Map(mine.map((m) => [m.id, m]));
  for (const s of openSessions) if (s.startAt < t + MONTH_MS && (own.has(s.id) || (metroId && s.metroId === metroId))) {
    const m = own.get(s.id);
    local.push(m ? { ...session(s, s.metroId !== metroId), mine: true, tag: m.mine === 'host' ? (m.waiting ? `${m.waiting} asking` : 'Hosting') : 'You’re in' } : session(s, false));
  }
  // Sessions fed in from outside (the Discord server): in this city when the feed is pinned to it, else under Global.
  const fed = fedIn.map(({ metroId: m, ...r }) => ({ m, r }));
  for (const f of fed) if (metroId && f.m === metroId) local.push(f.r);
  for (const s of localSongs) if (s.at > t - MONTH_MS) local.push(song(s, false));
  const have = new Set(local.map((r) => r.key));
  const global: HapRow[] = [
    ...openSessions.map((x) => session(x, true)),
    ...fed.map((f) => f.r),
    ...allParties.map((p): HapRow => ({ kind: 'party', key: 'party:' + p.href, when: 'up', at: p.startsAt, href: p.href, title: p.title, sub: [p.host, p.city].filter(Boolean).join(' · '), image: p.cover, tag: 'Listening party', live: p.live })),
    ...allEvents.map((e): HapRow => ({ ...eventKind(e.category, e.categoryLabel), key: 'event:' + e.href, when: 'up', at: e.startAt, href: e.href, title: e.title, sub: [e.venue, e.place].filter(Boolean).join(' · '), image: e.image, live: e.startAt <= t })),
    ...globalSongs.map((s) => song(s, true)),
  ].filter((r) => !have.has(r.key));
  return { city: h?.city ?? null, slug: h?.slug ?? '', local: order(local), global: order(global).slice(0, 14) };
}
