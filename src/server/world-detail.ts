/**
 * Profile previews for World: everything the expanded card shows, for one listing.
 * The listing itself (name, location, verification) comes from the same privacy-enforcing
 * queries as /api/world, so a preview can never reveal more than the directory does.
 * Never selects private fields (studio address, email, owner).
 */
import { GROUPS_ENABLED, SELF_ACHIEVEMENTS_SHOWN } from '@/lib/features';
import { SOCIALS } from '@/data/socials';
import { connectionCount } from './messages';
import type { Listing, LocationVisibility } from '@/types/directory';
import { madeWith, profileReleases } from './releases';
import { workKind } from '@/lib/mediums';
import { LINK_KEYS, listGallery, mediaUrl, type Credit, type PortfolioItem } from './profiles';
import { sampleAllowed } from '@/lib/sample-data';
import { hiddenOwners, publicClans, publicMusicians, publicStudios } from './directory';
import { membershipsOf, roster } from './clans';
import { money } from '@/lib/booking-time';
import { feedbackReady, tracksBy } from './feedback';
import { yearsLine } from './page-config';
import { identityFor, readIdentity, viewerOf } from './identity';


export interface PreviewLink { key: string; label: string; url: string }
export interface PreviewService { name: string; detail: string; price: string; description: string }
export interface PreviewAction { label: string; href?: string; disabledReason?: string }

export interface ProfileDetail {
  bio: string;
  cover?: string;
  /** Image URLs. "art:<seed>" means a generated placeholder (sample listings only). */
  gallery: string[];
  links: PreviewLink[];
  /** Featured music: portfolio items, then streaming links. */
  featured: { title: string; url: string; platform: string }[];
  credits: Credit[];
  /** Published releases from Opus Music: ones they own or hold a confirmed credit on. */
  releases: { title: string; meta: string; url: string; upcoming: boolean; cover?: string | null; year?: string }[];
  achievements: string[];
  services: PreviewService[];
  equipment: string[];
  projects: string[];
  /** A button is only live when it does something. Otherwise it carries the honest reason. */
  actions: { primary: PreviewAction; profile: PreviewAction };
  isSample?: boolean;
  /** Accepted connections, real members only (never on sample listings). */
  connections?: number;
  /** The member's own one-line tagline from Customize page. */
  tagline?: string;
  /** Their latest song post in the Feed: a link out, with its real thumbs-up count. */
  song?: { id: string; title: string; url: string; artwork: string | null; ups: number };
  /** Other members with a confirmed credit on a work of theirs. Real rows only. */
  workedWith?: { n: number; people: { name: string; photo: string | null }[] };
  /** Published groups they are an active member of. */
  groups?: { name: string; href: string; photo: string | null }[];
  /** "8 years making music", from the year they gave. */
  years?: string;
  /** What they did, first: up to three works with their role on each (their Signatures or Featured work lead). `id` asks for a 30-second preview. */
  top?: { id: string; title: string; url: string; cover: string | null; line: string }[];
  /** Everything they are credited on. */
  worksTotal?: number;
  /** True only when the signed-in viewer is this profile's owner. */
  own?: boolean;
}

const LINK_LABEL: Record<string, string> = Object.fromEntries(SOCIALS.map((x) => [x.key, x.label]));
const STREAMING = new Set(['spotify', 'appleMusic', 'soundcloud', 'youtube']);
const parse = <T,>(s: string | null | undefined, f: T): T => { try { return s ? (JSON.parse(s) as T) : f; } catch { return f; } };
/** Only http(s) links leave the server. They were validated on save; this is a second guard. */
const safeUrl = (u: unknown) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : '');
const platformOf = (url: string) => {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (h.includes('spotify')) return 'Spotify';
    if (h.includes('apple')) return 'Apple Music';
    if (h.includes('soundcloud')) return 'SoundCloud';
    if (h.includes('youtu')) return 'YouTube';
    if (h.includes('bandcamp')) return 'Bandcamp';
    return h;
  } catch { return ''; }
};

interface DetailRow { owner_user_id: string; location_visibility: LocationVisibility | null; bio: string; cover_key: string | null; links: string; credits: string; achievements: string; portfolio: string }

/** The card names at most two credits on a work, then "+N more"; every credit is on the work's own page and the full profile. */
export const creditLine = (roles: string[]) => roles.slice(0, 2).join(', ') + (roles.length > 2 ? ` +${roles.length - 2} more` : '');

async function realDetail(env: Env, l: Listing, viewerId?: string | null): Promise<ProfileDetail | null> {
  const db = env.DB;
  const r = await db.prepare("SELECT owner_user_id, location_visibility, bio, cover_key, links, credits, achievements, portfolio FROM profiles WHERE id = ? AND status = 'published'").bind(l.id).first<DetailRow>();
  if (!r) return null;
  const own = !!viewerId && viewerId === r.owner_user_id;
  const rels = l.kind === 'musician' ? await profileReleases(db, r.owner_user_id).catch(() => []) : [];
  const rawLinks = parse<Record<string, unknown>>(r.links, {});
  const links: PreviewLink[] = LINK_KEYS.map((k) => ({ key: k, label: LINK_LABEL[k]!, url: safeUrl(rawLinks[k]) })).filter((x) => x.url);
  const portfolio = parse<PortfolioItem[]>(r.portfolio, []).map((p) => ({ title: String(p.title ?? '').slice(0, 120), url: safeUrl(p.url) })).filter((p) => p.url);
  const featured = [
    ...portfolio.map((p) => ({ title: p.title || platformOf(p.url), url: p.url, platform: platformOf(p.url) })),
    ...links.filter((x) => STREAMING.has(x.key)).map((x) => ({ title: 'Listen on ' + x.label, url: x.url, platform: x.label })),
  ].slice(0, 4);
  const credits = parse<Credit[]>(r.credits, []).slice(0, 5).map((c) => ({ ...c, url: safeUrl(c.url) }));
  const base = {
    bio: r.bio, cover: mediaUrl(r.cover_key) ?? undefined, gallery: [] as string[], links, featured, credits,
    releases: l.kind === 'musician'
      ? rels.slice(0, 6).map((x) => ({
          title: x.title, url: '/r/' + x.id, upcoming: !x.released, cover: mediaUrl(x.coverKey), year: x.released ? x.releaseDate?.slice(0, 4) ?? '' : x.releaseDate ? 'Coming' : '',
          meta: [x.artist && !x.own ? x.artist : '', x.roles.join(', '), workKind(x), x.released ? x.releaseDate?.slice(0, 4) ?? '' : x.releaseDate ? 'Coming' : ''].filter(Boolean).join(' · '),
        }))
      : [],
    achievements: SELF_ACHIEVEMENTS_SHOWN ? parse<string[]>(r.achievements, []).filter((a) => typeof a === 'string').slice(0, 4) : [],
    services: [] as PreviewService[], equipment: [] as string[], projects: [] as string[],
  };
  if (l.kind === 'musician') {
    // The member's own choices of who sees what (src/server/identity.ts). Age and birthday are never on a card.
    const id = await readIdentity(env, { id: l.id, locationVisibility: r.location_visibility ?? 'city' }), page = id.page;
    const { can } = identityFor(id, { placeId: null }, await viewerOf(db, viewerId, r.owner_user_id));
    const worksOpen = can('works') || can('credits');
    const shownRels = rels.filter((x) => can(x.own || x.roles.includes('Primary Artist') ? 'works' : 'credits'));
    // What answers "would I work with them?": their line, a song to hear, who they've made work with, their groups.
    const [song, made, groups] = await Promise.all([
      feedbackReady(db).then((ok) => (ok ? tracksBy(db, r.owner_user_id, null, 1) : [])).catch(() => []),
      madeWith(db, rels.map((x) => x.id), r.owner_user_id),
      membershipsOf(db, r.owner_user_id).catch(() => []),
    ]);
    const seen = new Map<string, { name: string; photo: string | null }>();
    for (const m of made.values()) for (const x of m.people) if (!seen.has(x.name)) seen.set(x.name, { name: x.name, photo: mediaUrl(x.photoKey) });
    const lead = [...page.essentials, page.featured ?? ''];
    const ranked = [...shownRels.filter((x) => lead.includes(x.id)).sort((a, b) => lead.indexOf(a.id) - lead.indexOf(b.id)), ...shownRels.filter((x) => !lead.includes(x.id))];
    return {
      ...base,
      links: can('links') ? base.links : [], releases: worksOpen ? base.releases.filter((x) => shownRels.some((y) => '/r/' + y.id === x.url)) : [], credits: can('credits') ? base.credits : [], featured: base.featured.filter((x) => (links.some((y) => y.url === x.url) ? can('links') : can('about'))),
      years: (can('since') && yearsLine(page.since)) || undefined,
      top: ranked.slice(0, 3).map((x) => ({ id: x.id, title: x.title, url: '/r/' + x.id, cover: mediaUrl(x.coverKey),
        line: [creditLine(x.roles.filter((r) => r !== 'Primary Artist' || !x.own)) || workKind(x), x.artist && !x.roles.includes('Primary Artist') ? x.artist : '', x.releaseDate?.slice(0, 4) ?? ''].filter(Boolean).join(' · ') })),
      worksTotal: worksOpen && can('worksCount') ? shownRels.length : undefined,
      tagline: page.tagline || undefined,
      song: song[0] ? { id: song[0].id, title: song[0].title, url: song[0].url, artwork: song[0].artwork || null, ups: song[0].ups } : undefined,
      workedWith: seen.size && can('collaborators') ? { n: seen.size, people: [...seen.values()].slice(0, 6) } : undefined,
      groups: GROUPS_ENABLED && can('orgs') ? groups.slice(0, 4).map((g) => ({ name: g.clan.name, href: g.clan.href, photo: g.clan.photo ?? null })) : undefined,
      // The count is the member's to show: with Connections kept to themselves nobody else is sent it.
      connections: can('connections') ? await connectionCount(db, r.owner_user_id).catch(() => undefined) : undefined,
      // Their own card: nobody connects with themselves. The owner edits, or opens the page everyone else sees.
      own: own || undefined,
      actions: {
        primary: own ? { label: 'Edit profile', href: '/account/profile' } : { label: 'Connect', href: l.href + '?connect=1' },
        profile: { label: 'View full profile', href: l.href },
      },
    };
  }
  if (l.kind === 'organization') {
    if (!GROUPS_ENABLED) return null;
    // Clan: its accepted members and their roles. Open spots and invitations never leave the server.
    const members = await roster(db, { id: l.id, ownerUserId: r.owner_user_id }).catch(() => []);
    return {
      ...base,
      projects: members.slice(0, 8).map((x) => x.name + (x.roles.length ? ' · ' + x.roles.join(', ') : '')),
      actions: { primary: { label: 'See the roster', href: l.href }, profile: { label: 'View full page', href: l.href } },
    };
  }
  // Studio: services with prices, gallery and equipment. Requests are made on the studio page.
  const [svc, gallery] = await Promise.all([
    db.prepare('SELECT name, description, mode, duration_min, price_cents, currency FROM services WHERE profile_id = ? AND active = 1 ORDER BY sort, created_at LIMIT 6')
      .bind(l.id).all<{ name: string; description: string; mode: string; duration_min: number; price_cents: number; currency: string }>(),
    listGallery(db, l.id),
  ]);
  const hours = (m: number) => (m % 60 ? (m / 60).toFixed(1) + ' hr' : m / 60 + (m === 60 ? ' hr' : ' hrs'));
  return {
    ...base,
    gallery: gallery.map((g) => g.url),
    equipment: l.kind === 'studio' ? l.equipment : [],
    services: svc.results.map((s) => ({ name: s.name, detail: s.mode === 'remote' ? 'Remote' : hours(s.duration_min), price: money(s.price_cents, s.currency), description: s.description.slice(0, 200) })),
    actions: {
      primary: { label: 'Request session', href: '/studios/' + l.slug + '?from=world#book' },
      profile: { label: 'View full profile', href: '/studios/' + l.slug + '?from=world' },
    },
  };
}

/** Sample previews: clearly labeled placeholder content so the design can be reviewed. Nothing here is real. */
function sampleDetail(l: Listing): ProfileDetail {
  const bio = 'Sample listing for the preview build. This is not a real member, and every detail shown here is placeholder content.';
  const off = 'Sample listing';
  const n = l.id.replace(/\D/g, '');
  const base = {
    bio, links: [], featured: [], gallery: [] as string[], services: [] as PreviewService[], equipment: [] as string[], projects: [] as string[],
    achievements: [] as string[], credits: [] as Credit[], releases: [] as ProfileDetail['releases'], isSample: true,
  };
  if (l.kind === 'musician') {
    return {
      ...base,
      credits: [
        { title: 'Sample Track ' + n + 'A', role: 'Sample credit', artist: 'Sample Artist', year: '2025', url: '' },
        { title: 'Sample Track ' + n + 'B', role: 'Sample credit', artist: 'Sample Artist', year: '2024', url: '' },
      ],
      achievements: l.highlight ? [l.highlight] : [],
      actions: { primary: { label: 'Connect', disabledReason: off }, profile: { label: 'View full profile', disabledReason: off } },
    };
  }
  if (l.kind === 'studio') {
    return {
      ...base,
      gallery: ['a', 'b', 'c', 'd'].map((x) => 'art:' + l.id + '-' + x),
      equipment: l.equipment,
      services: l.services.map((s) => ({ name: s, detail: 'Sample service', price: l.hourlyRate ? '$' + l.hourlyRate.amount + '/hr' : '', description: '' })),
      actions: { primary: { label: 'Request session', disabledReason: off }, profile: { label: 'View full profile', disabledReason: off } },
    };
  }
  return {
    ...base,
    projects: ['Sample project A', 'Sample project B'],
    actions: { primary: { label: 'Contact', disabledReason: off }, profile: { label: 'View full profile', disabledReason: off } },
  };
}

/** One listing's card. Someone revoked, or blocked either way with the viewer, is not found (the same 404 as a private profile). */
export async function worldDetail(env: Env, id: string, viewerId?: string | null): Promise<{ listing: Listing; detail: ProfileDetail } | null> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  if (/^fx-\d+$/.test(id)) {
    // Example people of a private preview; null on production (src/data/lab/world.ts).
    const { fixtureListing } = await import('@/data/lab/world');
    const l = fixtureListing(env.SITE_ENV, id);
    return l ? { listing: l, detail: sampleDetail(l) } : null;
  }
  if (/^[mso]-\d+$/.test(id)) {
    // Sample ids only resolve where sample data is switched on, and never in production.
    if (env.SHOW_SAMPLE_DATA !== '1' || env.SITE_ENV === 'production') return null;
    const { SAMPLE_LISTINGS } = await import('@/data/sample-world');
    const l = SAMPLE_LISTINGS.find((x) => x.id === id);
    return l && (GROUPS_ENABLED || l.kind !== 'organization') ? { listing: l, detail: sampleDetail(l) } : null;
  }
  const hide = await hiddenOwners(env, viewerId);
  const [m, s, c] = await Promise.all([publicMusicians(env.DB, id, hide), publicStudios(env.DB, id, hide), publicClans(env.DB, id, sampleAllowed(env)).catch(() => [])]);
  const l: Listing | undefined = m[0] ?? s[0] ?? c[0];
  if (!l) return null;
  const detail = await realDetail(env, l, viewerId);
  return detail ? { listing: l, detail } : null;
}
