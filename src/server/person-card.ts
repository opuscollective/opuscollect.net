/**
 * The facts behind the person sheet (src/scripts/person-sheet.ts), cut down for one reader by the same rules as the profile
 * page: what its owner shows to whom (identity.ts), presence and Sessions (presence.ts, online.ts), connections and blocks.
 * Someone the reader may not open is null, whatever the reason.
 */
import type { Person, Rel, SheetSession, SheetWork } from '../lib/person-card.ts';
import type { SessionUser } from './session.ts';
import { SPECIALTIES, allSpecialties, isMusicSpecialty, toSpecialty, type Specialty } from '../data/specialties.ts';
import { bannerArt } from '../lib/banner-art.ts';
import { DEMOS_ENABLED } from '../lib/demos.ts';
import { highlightId, recognise, stillPath } from '../lib/highlights.ts';
import { workKind } from '../lib/mediums.ts';
import { shortWhere } from '../lib/place-short.ts';
import { isBacked } from '../lib/specialty-proof.ts';
import { soundCover } from '../lib/sound-cover.ts';
import { revokedOwners } from './directory.ts';
import { relationship } from './connections.ts';
import { profileDemos } from './demos.ts';
import { lockedRooms } from './discord-link.ts';
import { followState, socialReady } from './feed.ts';
import { identityFor, readIdentity, viewerOf } from './identity.ts';
import { onlineNow } from './online.ts';
import { NO_OVERLAP, overlap } from './overlap.ts';
import { peopleCounts } from './profile-people.ts';
import { presenceOf, viewerSeat } from './presence.ts';
import { getPublicProfile, listGallery, mediaUrl } from './profiles.ts';
import { profileReleases } from './releases.ts';
import { alertsReady } from './alerts.ts';
import { backing } from './specialty-proof.ts';
import { activityOpen, mayViewActivity } from './status.ts';

export async function personCard(env: Env, me: SessionUser, handle: string): Promise<Person | null> {
  const db = env.DB, found = await getPublicProfile(db, handle, me.id);
  if (!found || found.profile.status !== 'published' || (!found.isOwner && (await revokedOwners(env)).has(found.ownerId))) return null;
  const { profile: p, isOwner, ownerId } = found;
  const [ident, who, rel] = await Promise.all([readIdentity(env, p), viewerOf(db, me.id, ownerId), relationship(db, me.id, ownerId)]);
  const state = (isOwner ? 'self' : rel.state) as Rel, page = ident.page, photo = p.photoKey ? mediaUrl(p.photoKey) : null;
  const out: Person = { handle: p.handle, name: p.displayName, photo, verified: p.verification === 'verified', role: '', more: [], place: '', bio: '', banner: null, stage: '', state: '', mode: '', line: '', rel: state, relId: 'id' in rel ? String(rel.id ?? '') : '', follows: null, followsYou: false, works: null, followers: null, connections: null, mutual: 0, faces: [], session: null, work: null, hosting: '', alerts: false, listen: null };
  // Blocked either way: a name and a picture, as on the page.
  if (who === 'blocked' || state === 'blocked' || state === 'unavailable') return out;
  const view = identityFor(ident, p, who), can = view.can, feed = await socialReady(db).catch(() => false);
  const near = state === 'connected' || isOwner;
  const [proof, shared, counts, follow, record, demos, photos, now, live] = await Promise.all([
    backing(db, ownerId, p.id), isOwner ? NO_OVERLAP : overlap(env, me.id, { userId: ownerId, profileId: p.id }).catch(() => NO_OVERLAP),
    peopleCounts(db, ownerId).catch(() => null), feed && !isOwner ? followState(db, me.id, ownerId).catch(() => null) : null,
    profileReleases(db, ownerId), DEMOS_ENABLED && can('demos') ? profileDemos(db, ownerId, me).catch(() => []) : [], can('photos') ? listGallery(db, p.id).catch(() => []) : [],
    near && !isOwner ? onlineNow(env, me).catch(() => null) : null,
    !isOwner && (await mayViewActivity(env, ownerId, me.id).catch(() => false)) ? presenceOf(db, ownerId, me.id, undefined, await activityOpen(env)).catch(() => null) : null,
  ]);
  const main = toSpecialty(p.primarySpecialty) || null, known = [...new Set((p.specialties ?? []).map((x) => toSpecialty(x)).filter((x): x is Specialty => !!x))];
  const label = (s: string) => (s === 'creative' && page.role ? page.role : SPECIALTIES[s]?.label ?? s);
  const roles = [...(main ? [main] : []), ...(main ? allSpecialties(main, known).slice(1) : known).filter((s) => isBacked(s, proof))].map(label);
  out.role = roles[0] ?? ''; out.more = can('roles') ? roles.slice(1) : [];
  out.place = shortWhere(p.placeId, can('location') ? ident.place : 'hidden').label ?? '';
  out.bio = p.bio.trim() || (page.tagline ?? '').trim();
  if (p.coverKey) out.banner = { url: mediaUrl(p.coverKey)!, at: `${view.facts.look.x}% ${page.bannerY}%` };
  else if (view.facts.look.light !== 'none') out.stage = bannerArt(p.id);
  if (follow) { out.follows = follow.following; out.followsYou = follow.followsYou; }
  out.mutual = shared.mutualCount; out.faces = shared.mutuals.slice(0, 3).map((x) => ({ name: x.name, photo: x.photo }));

  /* ---------- what they are doing ---------- */
  const seen = now && [...now.people, ...now.away].find((x) => x.pid === p.id);
  if (seen) { out.state = seen.state === 'session' ? 'online' : seen.state; out.mode = seen.mode ?? ''; out.line = seen.state === 'session' ? '' : seen.long || seen.line || (seen.state === 'away' ? '' : 'Online'); }
  const l = seen?.listening; if (l && seen!.state !== 'session') out.listen = { src: l.src, title: l.title, by: l.by, cover: l.cover ?? '', href: l.href, ms: l.ms };
  out.alerts = state === 'connected' && (await alertsReady(db).catch(() => false));
  out.hosting = now?.me.hosting ?? '';
  // Away in the row is away here: someone invisible is never given up by a Session.
  if (live && !(near && seen?.state === 'away')) {
    out.state = 'session';
    if (live.masked) out.session = { id: '', title: '', hosting: false, people: 0, spots: 0, place: '', need: '', faces: [], seat: null, locked: false, masked: true };
    else {
      const [seat, locked, row] = await Promise.all([viewerSeat(db, live.sessionId, me.id).catch(() => null), lockedRooms(env).catch(() => new Set<string>()), db.prepare('SELECT looking_for AS n FROM open_sessions WHERE id = ?').bind(live.sessionId).first<{ n: string | null }>().catch(() => null)]);
      out.session = { id: live.sessionId, title: live.title, hosting: live.hosting, people: live.people, spots: live.spots + 1, place: live.remote ? 'Remote' : [live.studio, live.city].filter(Boolean).join(', '), need: row?.n ?? '', faces: live.faces.map((f) => f.photo).filter((x) => x && x !== photo).slice(0, 2), seat, locked: locked.has(live.sessionId), masked: false } satisfies SheetSession;
    }
  }

  /* ---------- what they made ---------- */
  type Rec = (typeof record)[number];
  const isWork = (x: Rec) => x.roles.includes('Primary Artist') || (x.own && (!x.roles.length || !!x.medium));
  const still = (url: string) => { const r = url ? recognise(url) : null; return r?.playable && r.id ? stillPath(r.id) : null; };
  const cover = (x: Rec) => (x.coverKey ? mediaUrl(x.coverKey) : x.media.shots[0] ? mediaUrl(x.media.shots[0].k) : still(x.media.url));
  const works = can('works') ? record.filter(isWork) : [], credits = can('credits') ? record.filter((x) => !isWork(x)) : [];
  if (can('worksCount') && can('works')) {
    const guest = new Set(page.creditWorks), twice = new Set<string>();
    const also = credits.filter((x) => { const k = (x.title + '|' + (x.artist ?? '')).toLowerCase(); return guest.has(x.id) && !twice.has(k) && !!twice.add(k); }).length;
    out.works = works.length + also + (can('about') ? p.portfolio.filter((h) => recognise(h.url)).length : 0) + (main && !isMusicSpecialty(main) ? photos.length : photos.length ? 1 : 0);
  }
  if (counts) { if (can('followers') && feed) out.followers = counts.followers; if (can('connections')) out.connections = counts.connections; }
  const ofDemo = (d: (typeof demos)[number]): SheetWork => ({ kind: 'sound', id: d.id, title: d.title, line: 'Sound', art: soundCover(d), href: d.href, play: d.src && !d.link ? { src: d.src, ms: d.ms } : null, peaks: d.link ? [] : d.peaks ?? [] });
  const music = (x: Rec) => !x.medium || ['song', 'album', 'ep', 'mixtape', 'single'].includes(x.medium);
  const ofWork = (x: Rec): SheetWork => ({ kind: 'work', id: x.id, title: x.title, line: [isWork(x) ? workKind(x) : x.roles[0], x.releaseDate?.slice(0, 4)].filter(Boolean).join(' · '), art: cover(x), href: '/r/' + x.id, play: music(x) ? { src: '', ms: 30_000, ask: x.id } : null, peaks: [] });
  const wanted = page.pinWorks[0] ?? page.featured ?? '';
  const byKey = (k: string): SheetWork | null => {
    if (k.startsWith('demo:')) { const d = demos.find((x) => x.id === k.slice(5)); return d ? ofDemo(d) : null; }
    if (k.startsWith('hl:') && can('about')) { const h = p.portfolio.find((x) => highlightId(x.url) === k.slice(3)), r = h && recognise(h.url); return h && r ? { kind: 'work', id: k, title: h.title || r.source, line: r.source, art: still(h.url), href: '/' + p.handle + '#works', play: null, peaks: [] } : null; }
    const x = [...works, ...credits].find((y) => y.id === k); return x ? ofWork(x) : null;
  };
  out.work = wanted === 'none' ? null : byKey(wanted) ?? (works.find((x) => cover(x)) ? ofWork(works.find((x) => cover(x))!) : demos[0] ? ofDemo(demos[0]) : works[0] ? ofWork(works[0]) : credits[0] ? ofWork(credits[0]) : null);
  return out;
}
