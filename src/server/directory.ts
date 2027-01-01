/**
 * Public directory data for World and the homepage globe.
 *
 * Location privacy:
 * - Coordinates come only from the places table (public centre points), never from members.
 * - A member in a locality (e.g. Hoover) is shown at the locality point only when at least
 *   MIN_LOCALITY_GROUP published members share it; otherwise at the metro point (Birmingham).
 * - Every listing also carries its metro point so the globe can aggregate when zoomed out.
 * - Members choose a visibility (city, metro, region, hidden). Only what they chose leaves the server:
 *   a "region" member gets no coordinates and no city; a "hidden" member gets no location at all.
 */
import { proofLine, sinceIndex } from './page-config';
import { hasInWorld, hasTable } from './schema';
import { narrowed } from './identity';
import { maySee, type VisKey } from '@/lib/profile-identity';
import { GROUPS_ENABLED, HIRE_ENABLED } from '@/lib/features';
import { MIN_LOCALITY_GROUP } from '@/data/places';
import type { MusicianListing, StudioListing, OrganizationListing, Listing, StudioType, StudioVerification, GeoPoint, LocationVisibility } from '@/types/directory';
import { money } from '@/lib/booking-time';
import type { Specialty } from '@/data/specialties';
import { backedOnly } from '@/lib/specialty-proof';
import { SELF_ACHIEVEMENTS_SHOWN } from '@/lib/features';
import { clanSampleClause, sampleAllowed } from '@/lib/sample-data';
import { mediaUrl } from './profiles';

/** Place columns every directory query selects. */
interface PlaceCols {
  p_kind: 'metro' | 'locality'; p_name: string; p_region: string | null; p_country: string; p_country_name: string; p_lat: number; p_lng: number;
  m_name: string; m_lat: number; m_lng: number; m_region: string | null; locality_count: number | null; location_visibility: LocationVisibility;
}
const PLACE_SELECT = `pl.kind AS p_kind, pl.name AS p_name, pl.region AS p_region, pl.country AS p_country, pl.country_name AS p_country_name, pl.lat AS p_lat, pl.lng AS p_lng,
      m.name AS m_name, m.lat AS m_lat, m.lng AS m_lng, m.region AS m_region, counts.n AS locality_count`;

/**
 * The only place a public location is built. Returns no more than the member chose to show.
 * A locality is shown on its own only when enough members with city-level visibility share it.
 */
export function publicPlace(r: PlaceCols, showOnMap: boolean): { location: GeoPoint; metro?: { name: string; lat: number; lng: number }; onMap: boolean } {
  const vis = r.location_visibility ?? 'city';
  // Someone who never said where they are reads exactly like someone who keeps it to themselves.
  if (vis === 'hidden' || !r.p_name) return { location: { city: '', country: '', lat: 0, lng: 0, precision: 'hidden' }, onMap: false };
  if (vis === 'region') {
    return { location: { city: '', region: r.m_region ?? undefined, country: r.p_country, countryName: r.p_country_name, lat: 0, lng: 0, precision: 'region' }, onMap: false };
  }
  const showLocality = vis === 'city' && r.p_kind === 'locality' && (r.locality_count ?? 0) >= MIN_LOCALITY_GROUP;
  if (!showLocality) {
    return {
      location: { city: r.p_kind === 'metro' ? r.p_name : `${r.m_name} area`, region: r.m_region ?? undefined, country: r.p_country, countryName: r.p_country_name, lat: r.m_lat, lng: r.m_lng, precision: 'approximate' },
      onMap: showOnMap,
    };
  }
  return {
    location: { city: r.p_name, region: r.p_region ?? undefined, country: r.p_country, countryName: r.p_country_name, lat: r.p_lat, lng: r.p_lng, precision: 'approximate' },
    metro: { name: r.m_name, lat: r.m_lat, lng: r.m_lng },
    onMap: showOnMap,
  };
}

/**
 * Who World never shows, whatever their profile says: members whose access an admin ended (KV `revoked:<id>`,
 * src/server/revoke.ts) and, for a signed-in viewer, everyone they blocked or who blocked them. Owner user ids.
 * The revoked list is read once per 30 seconds per Worker instance (one KV list, not one read per member).
 */
let revokedMemo: { at: number; ids: Promise<Set<string>> } | null = null;
export function revokedOwners(env: Env): Promise<Set<string>> {
  if (revokedMemo && Date.now() - revokedMemo.at < 30_000) return revokedMemo.ids;
  const ids = (async () => {
    const out = new Set<string>();
    if (!env.WAITLIST) return out;
    let cursor: string | undefined;
    for (let i = 0; i < 20; i++) {
      const page = await env.WAITLIST.list({ prefix: 'revoked:', cursor });
      for (const k of page.keys) out.add(k.name.slice('revoked:'.length));
      if (page.list_complete) break;
      cursor = page.cursor;
    }
    return out;
  })().catch((e) => { console.error('revokedOwners: KV list failed', e); revokedMemo = null; return new Set<string>(); });
  revokedMemo = { at: Date.now(), ids };
  return ids;
}
export async function hiddenOwners(env: Env, viewerId?: string | null): Promise<Set<string>> {
  const [revoked, blocks] = await Promise.all([
    revokedOwners(env),
    viewerId ? env.DB.prepare('SELECT blocker_id AS a, blocked_id AS b FROM blocks WHERE blocker_id = ?1 OR blocked_id = ?1').bind(viewerId).all<{ a: string; b: string }>().then((r) => r.results).catch(() => []) : [],
  ]);
  const out = new Set(revoked);
  for (const b of blocks) out.add(b.a === viewerId ? b.b : b.a);
  return out;
}

/** Only accounts that are in: a confirmed email, or an invitation used (the same rule as the private gate). */
export async function confirmedOwner(db: D1Database, col: string): Promise<string> {
  const viaInvite = (await hasTable(db, 'access_uses')) ? ` OR EXISTS (SELECT 1 FROM access_uses a WHERE a.user_id = ${col})` : '';
  return `AND EXISTS (SELECT 1 FROM users u WHERE u.id = ${col} AND (u.email_verified_at IS NOT NULL${viaInvite}))`;
}

interface Row extends PlaceCols {
  owner_user_id: string; id: string; handle: string; display_name: string; primary_specialty: Specialty; hire_n: number; verification: string;
  photo_key: string | null; art_key: string | null; credits_n: number; collab_n: number; updated_at: number; show_on_map: number; specialties: string | null; roles_have: string | null; photos_n: number; links_n: number | null; genres: string | null; achievements: string;
}

const firstAchievement = (s: string) => { try { const a = JSON.parse(s) as unknown[]; return typeof a[0] === 'string' ? a[0].slice(0, 120) : undefined; } catch { return undefined; } };

/** Published musicians, wherever they are (no city is an answer too). Pass onlyId to load one (the counts that protect small suburbs still use everyone). */
export async function publicMusicians(db: D1Database, onlyId?: string, hide?: Set<string>): Promise<MusicianListing[]> {
  // Members who turned off "Show me in World" keep their page but are not listed, mapped or counted.
  const listed = (await hasInWorld(db)) ? 'AND in_world = 1' : '';
  const confirmed = await confirmedOwner(db, 'profiles.owner_user_id');
  const { results } = await db.prepare(`
    WITH pub AS (
      SELECT * FROM profiles WHERE status = 'published' AND kind = 'musician' ${listed} ${confirmed}
    ),
    counts AS (SELECT place_id, COUNT(*) AS n FROM pub WHERE location_visibility = 'city' GROUP BY place_id)
    SELECT pub.id, pub.owner_user_id, pub.handle, pub.display_name, pub.primary_specialty, pub.verification, pub.photo_key, pub.updated_at, pub.show_on_map,
      pub.location_visibility, pub.achievements,
      (SELECT COUNT(*) FROM services sv WHERE sv.profile_id = pub.id AND sv.active = 1) AS hire_n,
      (SELECT r.cover_key FROM releases r WHERE r.owner_user_id = pub.owner_user_id AND r.status = 'published' AND r.cover_key IS NOT NULL
        ORDER BY COALESCE(r.release_date, '') DESC, r.updated_at DESC LIMIT 1) AS art_key,
      (SELECT COUNT(DISTINCT c.release_id) FROM release_credits c JOIN releases r ON r.id = c.release_id WHERE c.user_id = pub.owner_user_id AND c.status = 'confirmed' AND r.status = 'published') AS credits_n,
      (SELECT COUNT(DISTINCT lower(o.name)) FROM release_credits o JOIN releases r ON r.id = o.release_id WHERE r.status = 'published' AND o.status <> 'declined' AND (o.user_id IS NULL OR o.user_id <> pub.owner_user_id)
         AND o.release_id IN (SELECT mc.release_id FROM release_credits mc WHERE mc.user_id = pub.owner_user_id AND mc.status = 'confirmed')) AS collab_n,
      (SELECT group_concat(specialty) FROM profile_specialties s WHERE s.profile_id = pub.id AND s.is_primary = 0) AS specialties,
      (SELECT group_concat(DISTINCT c.role) FROM release_credits c JOIN releases r ON r.id = c.release_id WHERE c.user_id = pub.owner_user_id AND c.status <> 'declined' AND r.status = 'published') AS roles_have,
      (SELECT COUNT(*) FROM profile_gallery pg WHERE pg.profile_id = pub.id) AS photos_n,
      CASE WHEN json_valid(pub.portfolio) THEN json_array_length(pub.portfolio) ELSE 0 END AS links_n,
      (SELECT group_concat(genre, '|') FROM profile_genres g WHERE g.profile_id = pub.id) AS genres,
      ${PLACE_SELECT}
    FROM pub
    LEFT JOIN places pl ON pl.id = pub.place_id
    LEFT JOIN places m ON m.id = pl.metro_id
    LEFT JOIN counts ON counts.place_id = pub.place_id
    ${onlyId ? 'WHERE pub.id = ?1' : ''}
    ORDER BY pub.updated_at DESC
    LIMIT 5000`).bind(...(onlyId ? [onlyId] : [])).all<Row>();

  // A list is drawn for everyone on Opus: a fact its owner keeps to connections or to themselves is not in it.
  const vis = await narrowed(db, onlyId);
  return results.filter((r) => !hide?.has(r.owner_user_id)).map((r) => {
    const v = vis.get(r.id), open = (k: VisKey) => !v || maySee(v, k, 'all');
    const pp = publicPlace(r, r.show_on_map !== 0);
    return {
      id: r.id,
      kind: 'musician',
      slug: r.handle,
      name: r.display_name,
      href: `/${r.handle}`,
      photo: mediaUrl(r.photo_key) ?? undefined,
      art: (open('works') && open('credits') && mediaUrl(r.art_key)) || undefined,
      credits: (open('worksCount') && open('works') && open('credits') && r.credits_n) || undefined,
      collaborators: (open('collaborators') && open('works') && open('credits') && r.collab_n) || undefined,
      ...pp,
      primarySpecialty: r.primary_specialty,
      // Only specialties backed by real work show to others (src/lib/specialty-proof.ts); the primary always does.
      specialties: !open('roles') ? [] : backedOnly((r.specialties ? r.specialties.split(',') : []) as Specialty[], { roles: r.roles_have ? r.roles_have.split(',') : [], photos: r.photos_n ?? 0, links: r.links_n ?? 0 }),
      genres: r.genres && open('genres') ? r.genres.split('|') : [],
      verification: r.verification === 'verified' ? 'verified' : 'none',
      forHire: HIRE_ENABLED && r.hire_n > 0,
      highlight: SELF_ACHIEVEMENTS_SHOWN ? firstAchievement(r.achievements) : undefined,
    } satisfies MusicianListing;
  });
}

interface StudioRow extends PlaceCols {
  owner_user_id: string; id: string; handle: string; display_name: string; photo_key: string | null; cover_key: string | null; show_on_map: number; studio_type: StudioType; equipment: string;
  studio_verification: StudioVerification; services: string | null; min_price: number | null; currency: string | null;
}

/** Published studios with at least one active service. Never selects the private address. */
export async function publicStudios(db: D1Database, onlyId?: string, hide?: Set<string>): Promise<StudioListing[]> {
  const confirmed = await confirmedOwner(db, 'p.owner_user_id');
  const { results } = await db.prepare(`
    WITH pub AS (
      SELECT p.id, p.owner_user_id, p.handle, p.display_name, p.photo_key, p.cover_key, p.show_on_map, p.place_id, p.updated_at, p.location_visibility, d.studio_type, d.equipment, d.studio_verification
      FROM profiles p JOIN studio_details d ON d.profile_id = p.id
      WHERE p.status = 'published' AND p.kind = 'studio' AND p.place_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM services s WHERE s.profile_id = p.id AND s.active = 1) ${confirmed}
    ),
    counts AS (SELECT place_id, COUNT(*) AS n FROM pub WHERE location_visibility = 'city' GROUP BY place_id)
    SELECT pub.*,
      (SELECT group_concat(name, '|') FROM (SELECT name FROM services s WHERE s.profile_id = pub.id AND s.active = 1 ORDER BY sort LIMIT 4)) AS services,
      (SELECT MIN(price_cents) FROM services s WHERE s.profile_id = pub.id AND s.active = 1) AS min_price,
      (SELECT currency FROM services s WHERE s.profile_id = pub.id AND s.active = 1 ORDER BY price_cents LIMIT 1) AS currency,
      ${PLACE_SELECT}
    FROM pub
    JOIN places pl ON pl.id = pub.place_id
    JOIN places m ON m.id = pl.metro_id
    LEFT JOIN counts ON counts.place_id = pub.place_id
    ${onlyId ? 'WHERE pub.id = ?1' : ''}
    ORDER BY pub.updated_at DESC
    LIMIT 2000`).bind(...(onlyId ? [onlyId] : [])).all<StudioRow>();

  return results.filter((r) => !hide?.has(r.owner_user_id)).map((r) => {
    let equipment: string[] = [];
    try { equipment = JSON.parse(r.equipment) as string[]; } catch { /* keep empty */ }
    return {
      id: r.id,
      kind: 'studio',
      slug: r.handle,
      name: r.display_name,
      href: `/studios/${r.handle}?from=world`,
      photo: mediaUrl(r.photo_key) ?? undefined,
      cover: mediaUrl(r.cover_key) ?? undefined,
      ...publicPlace(r, r.show_on_map !== 0),
      studioType: r.studio_type,
      services: r.services ? r.services.split('|') : [],
      equipment: equipment.slice(0, 6),
      verification: r.studio_verification,
      plan: 'none',
      acceptsBookingRequests: true,
      priceFrom: r.min_price ? money(r.min_price, r.currency ?? 'USD') : undefined,
    } satisfies StudioListing;
  });
}

interface ClanRow extends PlaceCols { id: string; handle: string; display_name: string; photo_key: string | null; bio: string; show_on_map: number; group_type: 'band' | 'collective' | 'crew' | 'label'; is_sample: number }

/** Published Clans (bands, collectives, crews, labels) with a city. Shown as organizations, at their city point. */
export async function publicClans(db: D1Database, onlyId?: string, showSample = false): Promise<OrganizationListing[]> {
  const { results } = await db.prepare(`
    WITH pub AS (
      SELECT p.id, p.handle, p.display_name, p.photo_key, p.bio, p.show_on_map, p.place_id, p.updated_at, p.location_visibility, d.group_type, d.is_sample
      FROM profiles p JOIN clan_details d ON d.profile_id = p.id
      WHERE p.status = 'published' AND p.kind = 'organization' AND p.place_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM clan_members c WHERE c.clan_id = p.id AND c.status = 'active')
        ${clanSampleClause(showSample)}
    ),
    counts AS (SELECT place_id, COUNT(*) AS n FROM pub GROUP BY place_id)
    SELECT pub.*, ${PLACE_SELECT}
    FROM pub
    JOIN places pl ON pl.id = pub.place_id
    JOIN places m ON m.id = pl.metro_id
    LEFT JOIN counts ON counts.place_id = pub.place_id
    ${onlyId ? 'WHERE pub.id = ?1' : ''}
    ORDER BY pub.updated_at DESC
    LIMIT 2000`).bind(...(onlyId ? [onlyId] : [])).all<ClanRow>();
  return results.map((r) => ({
    id: r.id,
    kind: 'organization',
    slug: r.handle,
    name: r.display_name,
    href: `/c/${r.handle}`,
    photo: mediaUrl(r.photo_key) ?? undefined,
    // A Clan is a group, not a person: it shows at its city (or the metro, for a small suburb), never more precisely.
    ...publicPlace({ ...r, location_visibility: 'city' }, r.show_on_map !== 0),
    category: r.group_type === 'band' ? 'band' : r.group_type === 'crew' ? 'crew' : r.group_type,
    services: [],
    verified: false,
    summary: r.bio ? r.bio.split(/(?<=[.!?])\s/)[0]!.slice(0, 160) : undefined,
    ...(r.is_sample ? { isSample: true } : {}),
  }) satisfies OrganizationListing);
}

/** Adds the proof line ("8 yrs · 12 credits") to people: years from the one KV index, credits from their published works. */
export async function withProof(env: Env, people: MusicianListing[]): Promise<MusicianListing[]> {
  const since = await sinceIndex(env.WAITLIST);
  for (const m of people) { const line = proofLine(since[m.id] ?? 0, m.credits ?? 0, m.collaborators ?? 0); if (line) m.proof = line; }
  return people;
}

/** Everything World lists. Pass the viewer so people they blocked, or who blocked them, are left out of lists and counts. */
export async function directory(env: Env, viewerId?: string | null): Promise<{ listings: Listing[]; includesSample: boolean }> {
  const hide = await hiddenOwners(env, viewerId);
  const [musicians, studios, clans] = await Promise.all([publicMusicians(env.DB, undefined, hide).then((m) => withProof(env, m)), publicStudios(env.DB, undefined, hide), GROUPS_ENABLED ? publicClans(env.DB, undefined, sampleAllowed(env)).catch(() => []) : []]);
  const real: Listing[] = [...musicians, ...studios, ...clans];
  // Sample listings are only ever added outside production, and each one is labeled "Sample".
  if (env.SHOW_SAMPLE_DATA === '1' && env.SITE_ENV !== 'production') {
    const { SAMPLE_LISTINGS } = await import('@/data/sample-world');
    return { listings: [...real, ...SAMPLE_LISTINGS.filter((l) => GROUPS_ENABLED || l.kind !== 'organization')], includesSample: true };
  }
  return { listings: real, includesSample: false };
}
