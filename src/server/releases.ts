/**
 * Opus Music: build releases, credit the people who made them, and find collaborators.
 *
 * Rules:
 * - Only the owner edits a release. Published releases are public at /r/{id}.
 * - Crediting an Opus member sends them a request. The credit links to their profile and appears
 *   on their profile only after they confirm. They can decline, or remove themselves later.
 * - People not on Opus yet are credited by name (shown as plain text, never linked).
 * - Past releases are the same thing with `released` set, so a member's record is one list.
 */
import { GENRES } from '@/data/genres';
import { CREDIT_ROLES, LIMITS, MOODS, RELEASE_KINDS, RELEASE_LINK_KEYS, isCreditRole, roleLabel, type CreditRole, type ReleaseKind, type ReleaseLinkKey } from '@/data/music';
import { SPECIALTY_KEYS, type Specialty } from '@/data/specialties';
import { matchesKeywords, keywordTokens } from '@/lib/keywords';
import { rankByVibe, vibeMatch, type VibeMatch } from '@/lib/vibe';
import { isBlockedEitherWay } from './connections';
import { noticeMail, sendMail } from './email';
import { cleanUpload, cleanUrl, mediaUrl } from './profiles';
import { limit } from './ratelimit';
import type { SessionUser } from './session';
import { HttpError, audit, now, randomId, str } from './util';
import { sameTitle } from './works-parse';

const DAY = 86_400_000;
const parse = <T>(s: string | null | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback; } catch { return fallback; } };

export type CreditStatus = 'unlinked' | 'pending' | 'confirmed' | 'declined';

export interface Track { id: string; position: number; title: string }
export interface Credit {
  id: string; trackId: string | null; role: CreditRole | string; name: string; status: CreditStatus; note: string;
  userId: string | null; handle: string | null; photoKey: string | null;
  /** Who added the credit. A member crediting themselves is self-reported; see creditTrust in src/lib/credits.ts. */
  createdBy: string | null;
}
export interface Release {
  id: string; ownerUserId: string; title: string; kind: ReleaseKind; releaseDate: string | null; released: boolean;
  description: string; coverKey: string | null; links: Partial<Record<ReleaseLinkKey, string>>; genres: string[]; moods: string[];
  status: 'draft' | 'published'; createdAt: number; updatedAt: number; publishedAt: number | null;
}
export interface ReleaseFull extends Release { tracks: Track[]; credits: Credit[]; ownerName: string; ownerHandle: string | null }

interface Row {
  id: string; owner_user_id: string; title: string; kind: ReleaseKind; release_date: string | null; released: number; description: string;
  cover_key: string | null; links: string; genres: string; moods: string; status: 'draft' | 'published'; created_at: number; updated_at: number; published_at: number | null;
}

const toRelease = (r: Row): Release => ({
  id: r.id, ownerUserId: r.owner_user_id, title: r.title, kind: r.kind, releaseDate: r.release_date, released: !!r.released,
  description: r.description, coverKey: r.cover_key, links: parse(r.links, {}), genres: parse(r.genres, []), moods: parse(r.moods, []),
  status: r.status, createdAt: r.created_at, updatedAt: r.updated_at, publishedAt: r.published_at,
});

/** "Single · 2026" style line for cards. */
export const releaseMeta = (r: Pick<Release, 'kind' | 'releaseDate' | 'released'>) =>
  [RELEASE_KINDS[r.kind] ?? r.kind, r.releaseDate ? (r.released ? r.releaseDate.slice(0, 4) : `Out ${formatDate(r.releaseDate)}`) : null].filter(Boolean).join(' · ');

export function formatDate(d: string) {
  const t = Date.parse(`${d}T12:00:00Z`);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : d;
}

/** Names shown as "by …": confirmed or unlinked primary artists, falling back to the owner. */
export const artistLine = (r: Pick<ReleaseFull, 'credits' | 'ownerName'>) => {
  const names = r.credits.filter((c) => c.role === 'primary-artist' && !c.trackId && c.status !== 'declined').map((c) => c.name);
  return names.length ? names.join(', ') : r.ownerName;
};

// ---------- reads ----------

async function hydrate(db: D1Database, row: Row): Promise<ReleaseFull> {
  const [tracks, credits, owner] = await db.batch([
    db.prepare('SELECT id, position, title FROM release_tracks WHERE release_id = ? ORDER BY position').bind(row.id),
    db.prepare(`SELECT c.id, c.track_id, c.role, c.name, c.status, c.note, c.user_id, c.created_by, p.handle, p.photo_key, p.status AS pstatus
                FROM release_credits c
                LEFT JOIN profiles p ON p.owner_user_id = c.user_id AND p.kind = 'musician'
                WHERE c.release_id = ? ORDER BY c.created_at`).bind(row.id),
    db.prepare("SELECT handle, display_name, status FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(row.owner_user_id),
  ]);
  const o = (owner!.results[0] as { handle: string; display_name: string; status: string } | undefined);
  return {
    ...toRelease(row),
    tracks: tracks!.results as unknown as Track[],
    credits: (credits!.results as { id: string; track_id: string | null; role: string; name: string; status: CreditStatus; note: string; user_id: string | null; created_by: string | null; handle: string | null; photo_key: string | null; pstatus: string | null }[])
      .map((c) => ({
        id: c.id, trackId: c.track_id, role: c.role, name: c.name, status: c.status, note: c.note, userId: c.user_id, createdBy: c.created_by,
        // Link to a profile only while it's published.
        handle: c.pstatus === 'published' ? c.handle : null, photoKey: c.pstatus === 'published' ? c.photo_key : null,
      })),
    ownerName: o?.display_name ?? 'Opus member',
    ownerHandle: o?.status === 'published' ? o.handle : null,
  };
}

async function ownRelease(db: D1Database, user: SessionUser, id: string) {
  const row = await db.prepare('SELECT * FROM releases WHERE id = ?').bind(str(id, 40)).first<Row>();
  if (!row || row.owner_user_id !== user.id) throw new HttpError(404, 'Release not found.');
  return row;
}

export async function getReleaseForOwner(db: D1Database, user: SessionUser, id: string) {
  return hydrate(db, await ownRelease(db, user, id));
}

/**
 * A release page. Published releases are public. Drafts are visible to the owner and to anyone
 * credited on them, so a member can see what they're being asked to confirm.
 */
export async function getVisibleRelease(db: D1Database, id: string, viewerId: string | null) {
  const row = await db.prepare('SELECT * FROM releases WHERE id = ?').bind(str(id, 40)).first<Row>();
  if (!row) return null;
  const full = await hydrate(db, row);
  const isOwner = viewerId === row.owner_user_id;
  const myCredits = viewerId ? full.credits.filter((c) => c.userId === viewerId) : [];
  if (row.status !== 'published' && !isOwner && !myCredits.length) return null;
  return { release: full, isOwner, myCredits };
}

export interface ReleaseCard extends Release { trackCount: number; pending: number; artist: string }

export async function listMyReleases(db: D1Database, userId: string): Promise<ReleaseCard[]> {
  const { results } = await db.prepare(`
    SELECT r.*,
      (SELECT COUNT(*) FROM release_tracks t WHERE t.release_id = r.id) AS track_count,
      (SELECT COUNT(*) FROM release_credits c WHERE c.release_id = r.id AND c.status = 'pending') AS pending,
      (SELECT group_concat(c.name, ', ') FROM release_credits c WHERE c.release_id = r.id AND c.role = 'primary-artist' AND c.track_id IS NULL AND c.status <> 'declined') AS artist
    FROM releases r WHERE r.owner_user_id = ? ORDER BY r.updated_at DESC LIMIT 200`).bind(userId)
    .all<Row & { track_count: number; pending: number; artist: string | null }>();
  return results.map((r) => ({ ...toRelease(r), trackCount: r.track_count, pending: r.pending, artist: r.artist ?? '' }));
}

export interface CreditRequest { id: string; role: string; note: string; trackTitle: string | null; releaseId: string; releaseTitle: string; releaseStatus: string; coverKey: string | null; from: string; fromHandle: string | null; createdAt: number }

/** Credits waiting for this member to confirm. */
export async function myCreditRequests(db: D1Database, userId: string): Promise<CreditRequest[]> {
  const { results } = await db.prepare(`
    SELECT c.id, c.role, c.note, c.created_at, t.title AS track_title, r.id AS release_id, r.title AS release_title, r.status AS release_status, r.cover_key,
           p.display_name AS from_name, CASE WHEN p.status = 'published' THEN p.handle END AS from_handle
    FROM release_credits c
    JOIN releases r ON r.id = c.release_id
    LEFT JOIN release_tracks t ON t.id = c.track_id
    LEFT JOIN profiles p ON p.owner_user_id = r.owner_user_id AND p.kind = 'musician'
    WHERE c.user_id = ? AND c.status = 'pending'
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = r.owner_user_id) OR (b.blocker_id = r.owner_user_id AND b.blocked_id = ?))
    ORDER BY c.created_at DESC LIMIT 100`).bind(userId, userId, userId)
    .all<{ id: string; role: string; note: string; created_at: number; track_title: string | null; release_id: string; release_title: string; release_status: string; cover_key: string | null; from_name: string | null; from_handle: string | null }>();
  return results.map((r) => ({
    id: r.id, role: r.role, note: r.note, createdAt: r.created_at, trackTitle: r.track_title, releaseId: r.release_id, releaseTitle: r.release_title,
    releaseStatus: r.release_status, coverKey: r.cover_key, from: r.from_name ?? 'An Opus member', fromHandle: r.from_handle,
  }));
}

export interface ProfileReleaseItem { id: string; title: string; kind: ReleaseKind; releaseDate: string | null; released: boolean; coverKey: string | null; roles: string[]; own: boolean; artist: string;
  /** What the work is, in the owner's words, plus where to hear it. Shown on the profile so a cover is never the only information. */
  description: string; genres: string[]; links: Partial<Record<ReleaseLinkKey, string>>; tracks: number }

/**
 * A member's record for their profile: releases they own and published, plus published releases
 * where they have a confirmed credit. One entry per release with all their roles on it.
 */
export async function profileReleases(db: D1Database, userId: string): Promise<ProfileReleaseItem[]> {
  const { results } = await db.prepare(`
    SELECT r.id, r.title, r.kind, r.release_date, r.released, r.cover_key, r.owner_user_id, r.description, r.genres, r.links,
           (SELECT COUNT(*) FROM release_tracks t WHERE t.release_id = r.id) AS tracks,
           (SELECT group_concat(DISTINCT c.role) FROM release_credits c WHERE c.release_id = r.id AND c.user_id = ? AND c.status = 'confirmed') AS roles,
           (SELECT group_concat(c.name, ', ') FROM release_credits c WHERE c.release_id = r.id AND c.role = 'primary-artist' AND c.track_id IS NULL AND c.status IN ('confirmed', 'unlinked', 'pending')) AS artist
    FROM releases r
    WHERE r.status = 'published'
      AND (r.owner_user_id = ? OR EXISTS (SELECT 1 FROM release_credits c WHERE c.release_id = r.id AND c.user_id = ? AND c.status = 'confirmed'))
    ORDER BY coalesce(r.release_date, '') DESC, r.published_at DESC LIMIT 100`).bind(userId, userId, userId)
    .all<{ id: string; title: string; kind: ReleaseKind; release_date: string | null; released: number; cover_key: string | null; owner_user_id: string; roles: string | null; artist: string | null; description: string | null; genres: string | null; links: string | null; tracks: number }>();
  return results.map((r) => ({
    id: r.id, title: r.title, kind: r.kind, releaseDate: r.release_date, released: !!r.released, coverKey: r.cover_key,
    roles: (r.roles ? r.roles.split(',') : []).map(roleLabel), own: r.owner_user_id === userId, artist: r.artist ?? '',
    description: r.description ?? '', genres: parse(r.genres, []), links: parse(r.links, {}), tracks: r.tracks ?? 0,
  }));
}

export interface MadeWith { n: number; people: { name: string; photoKey: string | null; handle?: string | null; role?: string | null }[] }

/**
 * Who a work was made with: the other Opus members with a confirmed credit on it. This is what only
 * Opus knows about a work. Confirmed credits only; a work with none is simply absent from the map.
 */
export async function madeWith(db: D1Database, releaseIds: string[], exceptUserId: string): Promise<Map<string, MadeWith>> {
  const out = new Map<string, MadeWith>();
  const ids = releaseIds.slice(0, 90);
  if (!ids.length) return out;
  try {
    const { results } = await db.prepare(
      `SELECT c.release_id AS rid, c.user_id AS uid, MAX(coalesce(p.display_name, c.name)) AS name, MAX(p.photo_key) AS photo, MAX(p.handle) AS handle, MIN(c.role) AS role
       FROM release_credits c
       LEFT JOIN profiles p ON p.owner_user_id = c.user_id AND p.kind = 'musician' AND p.status = 'published'
       WHERE c.status = 'confirmed' AND c.user_id IS NOT NULL AND c.user_id <> ? AND c.release_id IN (${ids.map(() => '?').join(',')})
       GROUP BY c.release_id, c.user_id ORDER BY (MAX(p.photo_key) IS NULL), name`).bind(exceptUserId, ...ids)
      .all<{ rid: string; uid: string; name: string; photo: string | null; handle: string | null; role: string | null }>();
    for (const x of results) {
      const m = out.get(x.rid) ?? { n: 0, people: [] };
      m.n++; if (m.people.length < 12) m.people.push({ name: x.name, photoKey: x.photo, handle: x.handle, role: x.role });
      out.set(x.rid, m);
    }
  } catch { /* fail soft: no line shown */ }
  return out;
}

// ---------- writes ----------

async function myMusicianProfile(db: D1Database, userId: string) {
  return db.prepare("SELECT id, handle, display_name, status FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(userId)
    .first<{ id: string; handle: string; display_name: string; status: string }>();
}

const HOSTS: Record<ReleaseLinkKey, string[] | null> = {
  spotify: ['open.spotify.com', 'spotify.com', 'spotify.link'], appleMusic: ['music.apple.com'], youtube: ['youtube.com', 'youtu.be', 'music.youtube.com'],
  soundcloud: ['soundcloud.com', 'on.soundcloud.com'], other: null,
};
const readLinks = (v: unknown) => {
  const src = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const links: Partial<Record<ReleaseLinkKey, string>> = {};
  for (const k of RELEASE_LINK_KEYS) { const u = cleanUrl(src[k], HOSTS[k]); if (u) links[k] = u; }
  return links;
};

export interface CreateReleaseInput {
  past?: unknown; title?: unknown;
  /** Add Work (2026-11-18): the four essentials in one step, plus optional details. */
  quick?: unknown; kind?: unknown; role?: unknown; artist?: unknown; releaseDate?: unknown; description?: unknown;
  /** Internal: the caller already looked for the same work (quickCredit). */
  skipSame?: boolean;
  /** Streaming links found by Add Work's song search or pasted link. Validated per platform. */
  links?: unknown;
}

export async function createRelease(env: Env, user: SessionUser, body: CreateReleaseInput) {
  const db = env.DB;
  const quick = body.quick === true;
  const past = body.past === true;
  const title = str(body.title, 120) || (quick ? '' : 'Untitled');
  if (!title) throw new HttpError(400, 'Give your work a title.', 'title');
  const kind: ReleaseKind = typeof body.kind === 'string' && body.kind in RELEASE_KINDS ? (body.kind as ReleaseKind) : 'single';
  // Add a work by hand never guesses what the member did: the role is theirs to choose.
  if (quick && !isCreditRole(body.role)) throw new HttpError(400, 'Choose what you did on it.', 'role');
  const role: CreditRole = isCreditRole(body.role) ? body.role : 'primary-artist';
  const artist = str(body.artist, 80);
  if (quick && role !== 'primary-artist' && artist.length < 2) throw new HttpError(400, 'Add the artist’s name, so the work is credited to them.', 'artist');
  const date = str(body.releaseDate, 10);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Use a full date (year, month and day).', 'releaseDate');
  if (past && quick && !date) throw new HttpError(400, 'Add the date it came out.', 'releaseDate');
  if (past && date && date > new Date(now() + DAY).toISOString().slice(0, 10)) throw new HttpError(400, 'Work that’s already out needs a date in the past.', 'releaseDate');
  const description = str(body.description, 1500);

  await limit(db, `release-create:${user.id}`, 80, DAY);
  const me = await myMusicianProfile(db, user.id);
  if (!me) throw new HttpError(403, 'Set up your Opus profile first, so your work has a home.');
  if (quick && !body.skipSame) {
    const same = await sameWork(db, user.id, title, role === 'primary-artist' ? '' : artist, role, me.display_name);
    if (same) throw Object.assign(new HttpError(409, `“${same.title}” is already in your Works. Open it to add another role or change its details.`, 'title'), { existing: same.id });
  }
  const n = await db.prepare('SELECT COUNT(*) AS n FROM releases WHERE owner_user_id = ?').bind(user.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= LIMITS.releases) throw new HttpError(400, `You can keep up to ${LIMITS.releases} works.`);
  const id = randomId();
  const t = now();
  // The member adding the work is credited in the role they chose (Primary Artist unless they say otherwise).
  // That credit is self-reported. When they worked on someone else's release, the artist is named, unlinked.
  const stmts = [
    db.prepare('INSERT INTO releases (id, owner_user_id, title, kind, release_date, released, description, links, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, user.id, title, kind, date || null, past ? 1 : 0, description, JSON.stringify(readLinks(body.links)), t, t),
    db.prepare("INSERT INTO release_credits (id, release_id, role, user_id, name, status, created_by, created_at, responded_at) VALUES (?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)")
      .bind(randomId(), id, role, user.id, me.display_name, user.id, t, t),
  ];
  if (role !== 'primary-artist' && artist && artist.toLowerCase() !== me.display_name.toLowerCase()) {
    stmts.push(db.prepare("INSERT INTO release_credits (id, release_id, role, user_id, name, status, created_by, created_at) VALUES (?, ?, 'primary-artist', NULL, ?, 'unlinked', ?, ?)")
      .bind(randomId(), id, artist, user.id, t));
  }
  await db.batch(stmts);
  await audit(db, user.id, 'release.created', { id, past, quick });
  return { id, handle: me.handle, profilePublished: me.status === 'published' };
}

export interface PublicWork { id: string; title: string; kind: ReleaseKind; releaseDate: string | null; released: boolean; coverKey: string | null; artist: string; ownerName: string; ownerHandle: string; credits: number }

/** Published works from published profiles, newest first. Real records only; the count is the real total. */
export async function listPublicWorks(db: D1Database, opts: { kind?: string | null; limit?: number; offset?: number } = {}): Promise<{ works: PublicWork[]; total: number }> {
  const kind = opts.kind && opts.kind in RELEASE_KINDS ? opts.kind : null;
  const lim = Math.min(Math.max(opts.limit ?? 24, 1), 60);
  const off = Math.max(opts.offset ?? 0, 0);
  const from = `FROM releases r JOIN profiles p ON p.owner_user_id = r.owner_user_id AND p.kind = 'musician' AND p.status = 'published'
    WHERE r.status = 'published' AND (?1 IS NULL OR r.kind = ?1)`;
  const [rows, count] = await db.batch([
    db.prepare(`SELECT r.id, r.title, r.kind, r.release_date, r.released, r.cover_key, p.display_name AS owner_name, p.handle AS owner_handle,
        (SELECT group_concat(c.name, ', ') FROM release_credits c WHERE c.release_id = r.id AND c.role = 'primary-artist' AND c.track_id IS NULL AND c.status IN ('confirmed', 'unlinked', 'pending')) AS artist,
        (SELECT COUNT(*) FROM release_credits c WHERE c.release_id = r.id AND c.status IN ('confirmed', 'unlinked')) AS credits
      ${from} ORDER BY coalesce(r.published_at, r.updated_at) DESC LIMIT ?2 OFFSET ?3`).bind(kind, lim, off),
    db.prepare(`SELECT COUNT(*) AS n ${from}`).bind(kind),
  ]);
  type R = { id: string; title: string; kind: ReleaseKind; release_date: string | null; released: number; cover_key: string | null; owner_name: string; owner_handle: string; artist: string | null; credits: number };
  return {
    works: (rows!.results as R[]).map((r) => ({ id: r.id, title: r.title, kind: r.kind, releaseDate: r.release_date, released: !!r.released, coverKey: r.cover_key,
      artist: r.artist || r.owner_name, ownerName: r.owner_name, ownerHandle: r.owner_handle, credits: r.credits })),
    total: (count!.results[0] as { n: number } | undefined)?.n ?? 0,
  };
}

const pickList = (v: unknown, allowed: readonly string[], max: number) =>
  [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && allowed.includes(x)))].slice(0, max);

export interface SaveReleaseInput {
  title?: unknown; kind?: unknown; releaseDate?: unknown; released?: unknown; description?: unknown;
  genres?: unknown; moods?: unknown; links?: unknown; tracks?: unknown;
}

export async function saveRelease(env: Env, user: SessionUser, id: string, body: SaveReleaseInput) {
  const db = env.DB;
  await limit(db, `release-save:${user.id}`, 120, 10 * 60_000);
  const row = await ownRelease(db, user, id);

  const title = str(body.title, 120);
  if (!title) throw new HttpError(400, 'Give the release a title.', 'title');
  const kind = typeof body.kind === 'string' && body.kind in RELEASE_KINDS ? (body.kind as ReleaseKind) : row.kind;
  const date = str(body.releaseDate, 10);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Use a full date (year, month and day).', 'releaseDate');
  const released = body.released === true;
  if (released && date && date > new Date(now() + DAY).toISOString().slice(0, 10)) throw new HttpError(400, 'An already-released project needs a date in the past.', 'releaseDate');
  const description = str(body.description, 1500);
  const genres = pickList(body.genres, GENRES, LIMITS.genres);
  const moods = pickList(body.moods, MOODS, LIMITS.moods);
  const linksIn = (body.links && typeof body.links === 'object' ? body.links : {}) as Record<string, unknown>;
  const links = readLinks(linksIn);

  // Tracks: keep existing ids (their credits stay attached), add new ones, drop removed ones.
  const tracksIn = (Array.isArray(body.tracks) ? body.tracks : []).slice(0, LIMITS.tracks)
    .map((t) => { const o = (t ?? {}) as Record<string, unknown>; return { id: str(o.id, 40), title: str(o.title, 120) }; })
    .filter((t) => t.title);
  const existing = new Set(((await db.prepare('SELECT id FROM release_tracks WHERE release_id = ?').bind(row.id).all<{ id: string }>()).results).map((t) => t.id));
  const keep = new Set(tracksIn.filter((t) => existing.has(t.id)).map((t) => t.id));

  const t = now();
  const stmts: D1PreparedStatement[] = [
    db.prepare('UPDATE releases SET title=?, kind=?, release_date=?, released=?, description=?, genres=?, moods=?, links=?, updated_at=? WHERE id=?')
      .bind(title, kind, date || null, released ? 1 : 0, description, JSON.stringify(genres), JSON.stringify(moods), JSON.stringify(links), t, row.id),
  ];
  for (const old of existing) if (!keep.has(old)) stmts.push(db.prepare('DELETE FROM release_tracks WHERE id = ?').bind(old));
  tracksIn.forEach((tr, i) => {
    if (keep.has(tr.id)) stmts.push(db.prepare('UPDATE release_tracks SET position = ?, title = ? WHERE id = ?').bind(i + 1, tr.title, tr.id));
    else stmts.push(db.prepare('INSERT INTO release_tracks (id, release_id, position, title, created_at) VALUES (?, ?, ?, ?, ?)').bind(randomId(), row.id, i + 1, tr.title, t));
  });
  await db.batch(stmts);
  if (row.status === 'published') {
    const missing = missingForPublish({ title, released, releaseDate: date || null });
    if (missing.length) {
      await db.prepare("UPDATE releases SET status = 'draft' WHERE id = ?").bind(row.id).run();
      throw new HttpError(400, `Saved, and moved back to draft. To publish again, add: ${missing.join(', ')}.`);
    }
  }
  return getReleaseForOwner(db, user, row.id);
}

export function missingForPublish(r: Pick<Release, 'title' | 'released' | 'releaseDate'>) {
  const m: string[] = [];
  if (!r.title || r.title === 'Untitled') m.push('a title');
  if (r.released && !r.releaseDate) m.push('the date it came out');
  return m;
}

export async function setReleaseStatus(env: Env, user: SessionUser, id: string, publish: boolean) {
  const db = env.DB;
  const row = await ownRelease(db, user, id);
  if (publish) {
    const missing = missingForPublish(toRelease(row));
    if (missing.length) throw new HttpError(400, `To publish, add ${missing.join(' and ')}.`);
    const me = await myMusicianProfile(db, user.id);
    if (me?.status !== 'published') throw new HttpError(403, 'Publish your Opus profile first, so people can see who released this.');
  }
  await db.prepare('UPDATE releases SET status = ?, published_at = CASE WHEN ? = 1 THEN coalesce(published_at, ?) ELSE published_at END, updated_at = ? WHERE id = ?')
    .bind(publish ? 'published' : 'draft', publish ? 1 : 0, now(), now(), row.id).run();
  await audit(db, user.id, publish ? 'release.published' : 'release.unpublished', { id: row.id });
}

export async function deleteRelease(env: Env, user: SessionUser, id: string) {
  const row = await ownRelease(env.DB, user, id);
  await env.DB.prepare('DELETE FROM releases WHERE id = ?').bind(row.id).run();
  if (row.cover_key) await env.MEDIA.delete(row.cover_key);
  await audit(env.DB, user.id, 'release.deleted', { id: row.id });
}

export async function uploadCover(env: Env, user: SessionUser, id: string, request: Request) {
  const row = await ownRelease(env.DB, user, id);
  await limit(env.DB, `upload:${user.id}`, 30, 60 * 60_000);
  const { clean, ext, type } = await cleanUpload(request);
  const key = `r/${row.id}/cover-${randomId(12)}.${ext}`;
  await env.MEDIA.put(key, clean, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } }).then(() => undefined); // R2Object is not serializable through the local dev proxy
  await env.DB.prepare('UPDATE releases SET cover_key = ?, updated_at = ? WHERE id = ?').bind(key, now(), row.id).run();
  if (row.cover_key) await env.MEDIA.delete(row.cover_key);
  return mediaUrl(key)!;
}

export async function removeCover(env: Env, user: SessionUser, id: string) {
  const row = await ownRelease(env.DB, user, id);
  if (!row.cover_key) return;
  await env.DB.prepare('UPDATE releases SET cover_key = NULL, updated_at = ? WHERE id = ?').bind(now(), row.id).run();
  await env.MEDIA.delete(row.cover_key);
}

// ---------- credits ----------

export interface AddCreditInput { role?: unknown; roles?: unknown; trackId?: unknown; tracks?: unknown; handle?: unknown; name?: unknown; note?: unknown }

/** D1 batches in pieces, so a large set of rows never meets a per-call statement limit. */
async function batchAll(db: D1Database, stmts: D1PreparedStatement[], size = 40) {
  const out: Awaited<ReturnType<D1Database['batch']>> = [];
  for (let i = 0; i < stmts.length; i += size) out.push(...(await db.batch(stmts.slice(i, i + size))));
  return out;
}

/** The roles asked for: `roles` (several at once) or the single `role`. Known keys only, no repeats. */
const readRoles = (body: { role?: unknown; roles?: unknown }): CreditRole[] =>
  [...new Set((Array.isArray(body.roles) ? body.roles : [body.role]).filter(isCreditRole))].slice(0, 24);

/**
 * Where the credit applies: `tracks` (ids, several at once) or the single `trackId`; nothing = the whole release.
 * Every id must be a track of this release. Returns [null] for the whole release.
 */
async function readScope(db: D1Database, releaseId: string, body: { trackId?: unknown; tracks?: unknown }): Promise<(string | null)[]> {
  const asked = [...new Set((Array.isArray(body.tracks) ? body.tracks : [body.trackId]).map((x) => str(x, 40)).filter(Boolean))].slice(0, LIMITS.tracks);
  if (!asked.length) return [null];
  const { results } = await db.prepare('SELECT id FROM release_tracks WHERE release_id = ?').bind(releaseId).all<{ id: string }>();
  const have = new Set(results.map((t) => t.id));
  if (asked.some((id) => !have.has(id))) throw new HttpError(400, 'That track isn’t on this release.');
  return asked;
}

/**
 * The owner credits someone: one person, one or several roles, on the whole release or on the tracks chosen (Bogo
 * 2026-12-15: "assign roles across multiple selected tracks efficiently"). One row per role and track is kept, so
 * nothing is assumed about tracks that were not chosen. A credit that is already there is left as it is.
 */
export async function addCredit(env: Env, user: SessionUser, releaseId: string, body: AddCreditInput, origin: string) {
  const db = env.DB;
  const row = await ownRelease(db, user, releaseId);
  const roles = readRoles(body);
  if (!roles.length) throw new HttpError(400, 'Choose a role.', 'role');
  const scope = await readScope(db, row.id, body);
  const n = await db.prepare('SELECT COUNT(*) AS n FROM release_credits WHERE release_id = ?').bind(row.id).first<{ n: number }>();
  if ((n?.n ?? 0) + roles.length * scope.length > LIMITS.credits) throw new HttpError(400, `A release can hold up to ${LIMITS.credits} credits.`);
  const note = str(body.note, 400);
  const handle = str(body.handle, 40);
  const t = now();
  const put = async (userId: string | null, name: string, status: CreditStatus, withNote: string) => {
    const ids: string[] = [];
    const res = await batchAll(db, roles.flatMap((role) => scope.map((trackId) => {
      const id = randomId(); ids.push(id);
      return db.prepare('INSERT OR IGNORE INTO release_credits (id, release_id, track_id, role, user_id, name, status, note, created_by, created_at, responded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, row.id, trackId, role, userId, name, status, withNote, user.id, t, status === 'confirmed' ? t : null);
    })));
    const added = res.reduce((sum, r) => sum + (r.meta.changes ?? 0), 0);
    if (!added) throw new HttpError(409, `${name} already has ${roles.length * scope.length > 1 ? 'those credits' : 'that credit'} here.`);
    return { id: ids[0]!, added };
  };

  if (!handle) {
    // Someone who isn't on Opus yet: a plain name, never linked to a profile.
    const name = str(body.name, 80).replace(/\s+/g, ' ').trim();
    if (name.length < 2) throw new HttpError(400, 'Search for a member, or type the person’s name.', 'name');
    return { ...(await put(null, name, 'unlinked', '')), status: 'unlinked' as const };
  }

  const target = await db.prepare("SELECT owner_user_id, display_name, status FROM profiles WHERE handle = ? AND kind = 'musician'").bind(handle)
    .first<{ owner_user_id: string; display_name: string; status: string }>();
  if (!target || target.status !== 'published') throw new HttpError(404, 'That member isn’t available.');
  if (target.owner_user_id === user.id) return { ...(await put(user.id, target.display_name, 'confirmed', '')), status: 'confirmed' as const };
  if (!user.emailVerified) throw new HttpError(403, 'Confirm your email before crediting other members.');
  if (await isBlockedEitherWay(db, user.id, target.owner_user_id)) throw new HttpError(403, 'You can’t credit this member.');
  // A member who declined this release isn't asked again.
  const declined = await db.prepare("SELECT 1 FROM release_credits WHERE release_id = ? AND user_id = ? AND status = 'declined'").bind(row.id, target.owner_user_id).first();
  if (declined) throw new HttpError(409, `${target.display_name} declined a credit on this release, so they won’t be asked again.`);
  await limit(db, `credit-request:${user.id}`, 60, DAY);
  const made = await put(target.owner_user_id, target.display_name, 'pending', note);
  await audit(db, user.id, 'credit.requested', { id: made.id, release: row.id, n: made.added });

  // Let them know, once for the whole request. Best effort: it is waiting in their Works either way.
  try {
    const to = await db.prepare('SELECT email FROM users WHERE id = ?').bind(target.owner_user_id).first<{ email: string }>();
    const me = await myMusicianProfile(db, user.id);
    const track = scope.length === 1 && scope[0] ? (await db.prepare('SELECT title FROM release_tracks WHERE id = ?').bind(scope[0]).first<{ title: string }>())?.title : null;
    const what = roles.map((r) => CREDIT_ROLES[r].label).join(', ');
    const where = track ? `“${track}” from ` : scope[0] ? `${scope.length} tracks of ` : '';
    if (to) {
      await sendMail(env, noticeMail(to.email,
        `${me?.display_name ?? 'An Opus member'} credited you on “${row.title}”`,
        'You’ve been credited',
        `${me?.display_name ?? 'An Opus member'} credited you as ${what} on ${where}“${row.title}”.${note ? ` They wrote: “${note}”` : ''} Confirm it to add the release to your Opus profile, or decline if it isn’t right.`,
        'Review credit', `${origin}/r/${row.id}`, 'Credits only appear on your profile after you confirm them.'));
    }
  } catch (e) { console.error('credit email', e); }
  return { ...made, status: 'pending' as const };
}

/**
 * "Is this the same person?" (Bogo 2026-12-15: support people who have not joined, give them a way to claim, "never
 * automatically associate contributors based solely on matching names"). The owner says a name they typed is a
 * member: each typed credit under that exact name becomes a request to that member, who confirms or declines it like
 * any other. Where the member already holds the same role on the same track, the typed copy is dropped.
 */
export async function linkName(env: Env, user: SessionUser, releaseId: string, body: { name?: unknown; handle?: unknown }) {
  const db = env.DB;
  const row = await ownRelease(db, user, releaseId);
  const name = str(body.name, 80).replace(/\s+/g, ' ').trim().toLowerCase();
  const target = await db.prepare("SELECT owner_user_id, display_name, status FROM profiles WHERE handle = ? AND kind = 'musician'").bind(str(body.handle, 40))
    .first<{ owner_user_id: string; display_name: string; status: string }>();
  if (!name || !target || target.status !== 'published') throw new HttpError(404, 'That member isn’t available.');
  const self = target.owner_user_id === user.id;
  if (!self) {
    // The same rules as crediting a member directly: this is a request to them.
    if (!user.emailVerified) throw new HttpError(403, 'Confirm your email before crediting other members.');
    if (await isBlockedEitherWay(db, user.id, target.owner_user_id)) throw new HttpError(403, 'You can’t credit this member.');
    const declined = await db.prepare("SELECT 1 FROM release_credits WHERE release_id = ? AND user_id = ? AND status = 'declined'").bind(row.id, target.owner_user_id).first();
    if (declined) throw new HttpError(409, `${target.display_name} declined a credit on this release, so they won’t be asked again.`);
    await limit(db, `credit-request:${user.id}`, 60, DAY);
  }
  const { results: typed } = await db.prepare("SELECT id, track_id, role, name FROM release_credits WHERE release_id = ? AND user_id IS NULL").bind(row.id)
    .all<{ id: string; track_id: string | null; role: string; name: string }>().then((r) => ({ results: r.results.filter((c) => c.name.trim().replace(/\s+/g, ' ').toLowerCase() === name) }));
  if (!typed.length) throw new HttpError(404, 'That name isn’t credited here.');
  const { results: theirs } = await db.prepare('SELECT track_id, role FROM release_credits WHERE release_id = ? AND user_id = ?').bind(row.id, target.owner_user_id)
    .all<{ track_id: string | null; role: string }>();
  const has = new Set(theirs.map((c) => (c.track_id ?? '') + '|' + c.role));
  const t = now();
  // A name typed twice for the same role and track (older rows, different spacing) becomes one credit, not two.
  const dup = (c: { track_id: string | null; role: string }) => { const k = (c.track_id ?? '') + '|' + c.role; if (has.has(k)) return true; has.add(k); return false; };
  await batchAll(db, typed.map((c) => dup(c)
    ? db.prepare('DELETE FROM release_credits WHERE id = ?').bind(c.id)
    : db.prepare('UPDATE release_credits SET user_id = ?, name = ?, status = ?, responded_at = ? WHERE id = ?').bind(target.owner_user_id, target.display_name, self ? 'confirmed' : 'pending', self ? t : null, c.id)));
  await audit(db, user.id, 'credit.linked', { release: row.id, to: target.owner_user_id, n: typed.length });
  return { ok: true, linked: typed.length };
}

/**
 * The tracklist a release's source shows, brought onto Opus so tracks can be credited one by one. Only for a release
 * that has no tracks on Opus yet; the owner can rename, reorder or remove them in the editor afterwards.
 */
export async function adoptTracks(env: Env, user: SessionUser, releaseId: string, titles: string[]) {
  const row = await ownRelease(env.DB, user, releaseId);
  const has = await env.DB.prepare('SELECT 1 FROM release_tracks WHERE release_id = ? LIMIT 1').bind(row.id).first();
  if (has) throw new HttpError(409, 'This release already has its tracks on Opus.');
  const list = titles.map((x) => str(x, 120)).filter(Boolean).slice(0, LIMITS.tracks);
  if (list.length < 2) throw new HttpError(400, 'There is no tracklist to bring in.');
  const t = now();
  await env.DB.batch([
    ...list.map((title, i) => env.DB.prepare('INSERT INTO release_tracks (id, release_id, position, title, created_at) SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM release_tracks WHERE release_id = ? AND position = ?)').bind(randomId(), row.id, i + 1, title, t, row.id, i + 1)),
    env.DB.prepare('UPDATE releases SET updated_at = ? WHERE id = ?').bind(t, row.id),
  ]);
  return { ok: true, tracks: list.length };
}

/** The owner removes a credit from their release. */
export async function removeCredit(env: Env, user: SessionUser, releaseId: string, creditId: unknown) {
  const row = await ownRelease(env.DB, user, releaseId);
  const r = await env.DB.prepare('DELETE FROM release_credits WHERE id = ? AND release_id = ?').bind(str(creditId, 40), row.id).run();
  if (!r.meta.changes) throw new HttpError(404, 'That credit is already gone.');
}

/** The owner removes several credits at once. Ids that are not on this release are ignored; returns how many went. */
export async function removeCredits(env: Env, user: SessionUser, releaseId: string, ids: unknown[]) {
  const row = await ownRelease(env.DB, user, releaseId);
  const list = [...new Set(ids.map((x) => str(x, 40)).filter(Boolean))].slice(0, 80);
  if (!list.length) return { removed: 0 };
  const r = await env.DB.prepare(`DELETE FROM release_credits WHERE release_id = ? AND id IN (${list.map(() => '?').join(',')})`).bind(row.id, ...list).run();
  return { removed: r.meta.changes ?? 0 };
}

/** The credited member confirms, declines, or later removes themselves. */
export async function respondToCredit(env: Env, user: SessionUser, creditId: string, action: unknown) {
  const db = env.DB;
  const c = await db.prepare('SELECT id, status, user_id FROM release_credits WHERE id = ?').bind(str(creditId, 40)).first<{ id: string; status: CreditStatus; user_id: string | null }>();
  if (!c || c.user_id !== user.id) throw new HttpError(404, 'Credit not found.');
  if (action === 'confirm') {
    if (c.status !== 'pending' && c.status !== 'declined') throw new HttpError(400, 'This credit is already confirmed.');
  } else if (action === 'decline') {
    if (c.status === 'declined') return;
  } else throw new HttpError(400, 'Unknown action.');
  await db.prepare('UPDATE release_credits SET status = ?, responded_at = ? WHERE id = ?').bind(action === 'confirm' ? 'confirmed' : 'declined', now(), c.id).run();
  await audit(db, user.id, `credit.${action}`, { id: c.id });
}

// ---------- people ----------

/** Name/handle lookup for the credit picker. Published musician profiles only. */
export async function searchPeople(db: D1Database, user: SessionUser, q: string) {
  const term = str(q, 60).replace(/[%_]/g, '');
  if (term.length < 2) return [];
  const { results } = await db.prepare(`
    SELECT p.handle, p.display_name, p.primary_specialty, p.photo_key, p.owner_user_id
    FROM profiles p
    WHERE p.kind = 'musician' AND p.status = 'published'
      AND (p.display_name LIKE ? OR p.handle LIKE ?)
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = p.owner_user_id) OR (b.blocker_id = p.owner_user_id AND b.blocked_id = ?))
    ORDER BY (p.display_name LIKE ?) DESC, p.display_name LIMIT 8`)
    .bind(`%${term}%`, `${term}%`, user.id, user.id, `${term}%`)
    .all<{ handle: string; display_name: string; primary_specialty: string | null; photo_key: string | null; owner_user_id: string }>();
  return results.map((r) => ({ handle: r.handle, name: r.display_name, specialty: r.primary_specialty, photo: mediaUrl(r.photo_key), self: r.owner_user_id === user.id }));
}

export interface TalentResult {
  handle: string; name: string; specialty: string | null; placeId: string | null; locationVisibility: string; photo: string | null;
  openToCollab: boolean; verified: boolean; match: VibeMatch; releases: number; credited: boolean;
}

/**
 * "Find people for this song": members ranked by how well their sound matches the release's
 * genres and moods. Optionally narrowed to a role (via its specialty), a keyword, and members
 * who are open to collaborating.
 */
export async function findTalent(db: D1Database, user: SessionUser, releaseId: string, opts: { role?: string | null; q?: string | null; openOnly?: boolean }) {
  const release = await getReleaseForOwner(db, user, releaseId);
  const specialties: Specialty[] = opts.role && isCreditRole(opts.role) ? [...CREDIT_ROLES[opts.role].finds] : [];
  const specFilter = specialties.length ? `AND EXISTS (SELECT 1 FROM profile_specialties s WHERE s.profile_id = p.id AND s.specialty IN (SELECT value FROM json_each(?)))` : '';
  const binds: unknown[] = [JSON.stringify(release.genres), user.id, user.id, user.id];
  if (specialties.length) binds.push(JSON.stringify(specialties.filter((s) => (SPECIALTY_KEYS as readonly string[]).includes(s))));

  // Shortlist in SQL by genre overlap, then score genres and moods together.
  const { results: cands } = await db.prepare(`
    SELECT p.id, p.owner_user_id, p.handle, p.display_name, p.primary_specialty, p.place_id, p.location_visibility, p.photo_key, p.open_to_collab, p.verification, p.bio,
      (SELECT COUNT(*) FROM profile_genres g WHERE g.profile_id = p.id AND g.genre IN (SELECT value FROM json_each(?))) AS gm
    FROM profiles p
    WHERE p.kind = 'musician' AND p.status = 'published' AND p.owner_user_id <> ?
      
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = p.owner_user_id) OR (b.blocker_id = p.owner_user_id AND b.blocked_id = ?))
      ${specFilter}
    ORDER BY gm DESC, p.updated_at DESC LIMIT 200`).bind(...binds)
    .all<{ id: string; owner_user_id: string; handle: string; display_name: string; primary_specialty: string | null; place_id: string | null; location_visibility: string | null; photo_key: string | null; open_to_collab: number; verification: string; bio: string; gm: number }>();
  if (!cands.length) return [];

  const ids = JSON.stringify(cands.map((c) => c.id));
  const users = JSON.stringify(cands.map((c) => c.owner_user_id));
  const [genres, specs, history] = await db.batch([
    db.prepare('SELECT profile_id, genre FROM profile_genres WHERE profile_id IN (SELECT value FROM json_each(?))').bind(ids),
    db.prepare('SELECT profile_id, specialty FROM profile_specialties WHERE profile_id IN (SELECT value FROM json_each(?))').bind(ids),
    // Moods of every published release each member owns or is confirmed on.
    db.prepare(`SELECT u.value AS user_id, r.moods FROM json_each(?) u
                JOIN releases r ON r.status = 'published' AND (r.owner_user_id = u.value OR EXISTS (
                  SELECT 1 FROM release_credits c WHERE c.release_id = r.id AND c.user_id = u.value AND c.status = 'confirmed'))`).bind(users),
  ]);
  const byProfile = <T extends { profile_id: string }>(rows: T[], pick: (r: T) => string) => {
    const m = new Map<string, string[]>();
    for (const r of rows) m.set(r.profile_id, [...(m.get(r.profile_id) ?? []), pick(r)]);
    return m;
  };
  const genreMap = byProfile(genres!.results as { profile_id: string; genre: string }[], (r) => r.genre);
  const specMap = byProfile(specs!.results as { profile_id: string; specialty: string }[], (r) => r.specialty);
  const moodMap = new Map<string, string[]>();
  const relCount = new Map<string, number>();
  for (const h of history!.results as { user_id: string; moods: string }[]) {
    moodMap.set(h.user_id, [...(moodMap.get(h.user_id) ?? []), ...parse<string[]>(h.moods, [])]);
    relCount.set(h.user_id, (relCount.get(h.user_id) ?? 0) + 1);
  }
  const credited = new Set(release.credits.filter((c) => c.userId && c.status !== 'declined').map((c) => c.userId));
  const tokens = keywordTokens(opts.q ?? '');

  const items = cands
    .filter((c) => !tokens.length || matchesKeywords([c.display_name, c.handle, c.bio, ...(genreMap.get(c.id) ?? []), ...(specMap.get(c.id) ?? [])].join(' '), tokens))
    .map((c) => ({
      handle: c.handle, name: c.display_name, specialty: c.primary_specialty, placeId: c.place_id, locationVisibility: c.location_visibility ?? 'city',
      photo: mediaUrl(c.photo_key), openToCollab: !!c.open_to_collab, verified: c.verification === 'verified',
      match: vibeMatch(release, { genres: genreMap.get(c.id) ?? [], moods: moodMap.get(c.owner_user_id) ?? [] }),
      releases: relCount.get(c.owner_user_id) ?? 0, credited: credited.has(c.owner_user_id),
    }));
  return rankByVibe(items).slice(0, 24) satisfies TalentResult[];
}

// ---------- one-tap credits (the résumé flow) ----------

export interface QuickCreditInput { work?: unknown; role?: unknown }

/**
 * Search, tap the song, tap what you did: the work is on the member's profile (Bogo 2026-12-06, "a résumé that doesn't
 * feel like filling one out"). No verification step: the member's own credit is saved as theirs. A song they already
 * added gets the extra role instead of a second copy. Cover art comes from the lookup's own host, stored in R2.
 */
/**
 * The member's own copy of a song, if they already have one: the same title once "(feat. …)", "- Remastered" and the
 * like are set aside, and the same artist. The same song found on Spotify and on Apple, or added twice, is one work.
 * For the member's own songs (Primary Artist) the artist is the member, whatever name the catalogue spells.
 */
async function sameWork(db: D1Database, userId: string, title: string, artist: string, role: CreditRole, myName = '') {
  const want = sameTitle(title);
  if (!want) return null;
  const { results } = await db.prepare(
    `SELECT r.id, r.title,
       (SELECT group_concat(lower(c.name), '|') FROM release_credits c WHERE c.release_id = r.id AND c.role = 'primary-artist' AND c.track_id IS NULL AND c.user_id IS NULL) AS artists,
       EXISTS (SELECT 1 FROM release_credits c WHERE c.release_id = r.id AND c.role = 'primary-artist' AND c.track_id IS NULL AND c.user_id = ?1) AS mine
     FROM releases r WHERE r.owner_user_id = ?1 LIMIT 400`).bind(userId).all<{ id: string; title: string; artists: string | null; mine: number }>();
  const a = artist.trim().toLowerCase();
  const self = !a || a === myName.trim().toLowerCase();
  return results.find((r) => sameTitle(r.title) === want && (
    role === 'primary-artist' || self ? !!r.mine || !r.artists : (r.artists ?? '').split('|').includes(a)
  )) ?? null;
}

/** Copies a catalogue's cover into R2 for a work. Returns the key, or null when there was no usable artwork. */
async function keepArtwork(env: Env, id: string, url: string): Promise<string | null> {
  if (!url) return null;
  try {
    const { fetchArtwork } = await import('./works-lookup');
    const { body: img, type } = await fetchArtwork(url);
    if (type === 'image/png') throw new Error('png');
    const key = `r/${id}/cover-${randomId(12)}.${type === 'image/webp' ? 'webp' : 'jpg'}`;
    await env.MEDIA.put(key, img, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } }).then(() => undefined);
    await env.DB.prepare('UPDATE releases SET cover_key = ? WHERE id = ?').bind(key, id).run();
    return key;
  } catch { return null; /* no artwork: the tile draws its own face */ }
}

/**
 * A work the member already has, found again in a catalogue (Bogo 2026-12-15: "I readded scenic and it didnt update"):
 * what the work is missing is filled from what the catalogue showed. A cover when it has none, the date when it has
 * none, and the listen links it doesn't have yet. Nothing the member set is replaced.
 */
async function refreshFromCatalogue(env: Env, id: string, w: Record<string, unknown>): Promise<string[]> {
  const row = await env.DB.prepare('SELECT cover_key, release_date, links FROM releases WHERE id = ?').bind(id).first<{ cover_key: string | null; release_date: string | null; links: string }>();
  if (!row) return [];
  const did: string[] = [];
  if (!row.cover_key && (await keepArtwork(env, id, str(w.artwork, 400)))) did.push('cover');
  const have = parse<Record<string, string>>(row.links, {});
  const links = { ...readLinks(w.links), ...have };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(w.releaseDate, 10)) && !row.release_date ? str(w.releaseDate, 10) : null;
  const moreLinks = Object.keys(links).length > Object.keys(have).length;
  if (moreLinks) did.push('links');
  if (date) did.push('date');
  if (moreLinks) await env.WAITLIST.delete(`rmeta:v1:${id}`).catch(() => undefined); // release details are read again with the new links
  if (moreLinks || date) await env.DB.prepare('UPDATE releases SET links = ?, release_date = coalesce(?, release_date), released = CASE WHEN ? IS NOT NULL THEN 1 ELSE released END, updated_at = ? WHERE id = ?')
    .bind(JSON.stringify(links), date, date, now(), id).run();
  else if (did.length) await env.DB.prepare('UPDATE releases SET updated_at = ? WHERE id = ?').bind(now(), id).run();
  return did;
}

export async function quickCredit(env: Env, user: SessionUser, body: QuickCreditInput) {
  const db = env.DB;
  const w = (body.work && typeof body.work === 'object' ? body.work : {}) as Record<string, unknown>;
  const title = str(w.title, 120), artist = str(w.artist, 80);
  if (!title) throw new HttpError(400, 'Pick a song first.');
  if (!isCreditRole(body.role)) throw new HttpError(400, 'Pick what you did on it.');
  const role = body.role;
  const me = await myMusicianProfile(db, user.id);
  if (!me) throw new HttpError(403, 'Set up your Opus profile first, so your work has a home.');
  const t = now();
  const same = await sameWork(db, user.id, title, role === 'primary-artist' ? '' : artist, role, me.display_name);
  if (same) {
    const has = await db.prepare('SELECT 1 FROM release_credits WHERE release_id = ? AND user_id = ? AND role = ? AND track_id IS NULL').bind(same.id, user.id, role).first();
    if (!has) await db.prepare("INSERT INTO release_credits (id, release_id, role, user_id, name, status, created_by, created_at, responded_at) VALUES (?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)")
      .bind(randomId(), same.id, role, user.id, me.display_name, user.id, t, t).run();
    const refreshed = await refreshFromCatalogue(env, same.id, w);
    return { id: same.id, existing: true, published: true, refreshed };
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(w.releaseDate, 10)) ? str(w.releaseDate, 10) : '';
  const { id } = await createRelease(env, user, { quick: true, skipSame: true, past: !!date, title, kind: w.kind, role, artist: role === 'primary-artist' ? '' : artist || 'Unknown artist', releaseDate: date, links: w.links });
  // The artwork the search showed, kept on Opus so the profile never depends on another site's image.
  await keepArtwork(env, id, str(w.artwork, 400));
  let published = false;
  if (me.status === 'published') { try { await setReleaseStatus(env, user, id, true); published = true; } catch { /* stays a draft in My Works */ } }
  return { id, existing: false, published };
}

// ---------- everyone on a song ----------

/**
 * The same song as other members added it (Bogo 2026-12-07: each member adds a song to their own profile, so one song
 * can exist as several works). Returns the members with a confirmed whole-release credit on every other published
 * work with the same title and artist, so the song's page can show everyone on it. Another work's typed names are
 * never brought over. The page gathers people by member, never by matching names (src/lib/credit-groups.ts).
 */
export async function siblingCredits(db: D1Database, releaseId: string): Promise<Credit[]> {
  const base = await db.prepare(
    `SELECT r.title, (SELECT lower(c.name) FROM release_credits c WHERE c.release_id = r.id AND c.role = 'primary-artist' AND c.track_id IS NULL AND c.status <> 'declined' LIMIT 1) AS artist FROM releases r WHERE r.id = ?`)
    .bind(releaseId).first<{ title: string; artist: string | null }>();
  if (!base?.artist) return [];
  const { results } = await db.prepare(
    `SELECT c.id, c.role, c.user_id, c.name, c.status, c.created_by, r.owner_user_id AS owner, p.handle, p.display_name, p.photo_key
     FROM release_credits c JOIN releases r ON r.id = c.release_id
     LEFT JOIN profiles p ON p.owner_user_id = c.user_id AND p.kind = 'musician' AND p.status = 'published'
     WHERE c.track_id IS NULL AND c.status = 'confirmed' AND c.user_id IS NOT NULL AND r.id <> ?1 AND r.status = 'published' AND lower(r.title) = lower(?2)
       AND EXISTS (SELECT 1 FROM release_credits a WHERE a.release_id = r.id AND a.role = 'primary-artist' AND a.track_id IS NULL AND lower(a.name) = ?3)
     ORDER BY c.created_at LIMIT 200`).bind(releaseId, base.title, base.artist)
    .all<{ id: string; role: string; user_id: string | null; name: string; status: CreditStatus; created_by: string | null; owner: string; handle: string | null; display_name: string | null; photo_key: string | null }>();
  // Only members, never another work's typed names; and nothing from a work whose owner and this one's have blocked each other.
  const mine = (await db.prepare('SELECT owner_user_id FROM releases WHERE id = ?').bind(releaseId).first<{ owner_user_id: string }>())?.owner_user_id ?? '';
  const blocked = new Set<string>();
  for (const o of new Set(results.map((c) => c.owner))) if (o !== mine && (await isBlockedEitherWay(db, mine, o))) blocked.add(o);
  return results.filter((c) => !blocked.has(c.owner)).map((c) => ({ id: c.id, trackId: null, role: c.role, name: (c.user_id ? c.display_name : null) ?? c.name, status: c.status, note: '', userId: c.user_id, createdBy: c.created_by, handle: c.handle, photoKey: c.photo_key }));
}

// ---------- claim a credit from the song's page ----------

/**
 * "I worked on this" (Bogo 2026-12-07: send your producer the song's page and they put themselves on it). A member
 * adds or takes back their own credits on any published work: one or several roles, on the whole release or on the
 * tracks they choose. No approval step for now (his call: no verification yet), so these read Self-reported; the
 * work's owner can remove any credit. A name the owner typed is never turned into this member by its spelling: the
 * owner is asked on the page whether it is the same person (linkName).
 */
export async function claimCredit(env: Env, user: SessionUser, releaseId: string, body: { role?: unknown; roles?: unknown; trackId?: unknown; tracks?: unknown; remove?: unknown }) {
  const db = env.DB;
  const roles = readRoles(body);
  if (!roles.length) throw new HttpError(400, 'Pick what you did on it.');
  const r = await db.prepare("SELECT id, owner_user_id FROM releases WHERE id = ? AND status = 'published'").bind(releaseId).first<{ id: string; owner_user_id: string }>();
  if (!r) throw new HttpError(404, 'That work isn’t on Opus.');
  const me = await myMusicianProfile(db, user.id);
  if (!me) throw new HttpError(403, 'Set up your Opus profile first, so the credit has a name.');
  const isOwner = r.owner_user_id === user.id;
  if (!isOwner && (await isBlockedEitherWay(db, user.id, r.owner_user_id))) throw new HttpError(404, 'That work isn’t on Opus.');
  if (body.remove === true) {
    // Taking a role back takes it back everywhere on this work. The owner's own artist credit stays: a work always has its artist.
    if (r.owner_user_id === user.id && roles.includes('primary-artist')) throw new HttpError(400, 'This is your work. Change its artist in the editor.');
    // Only standing credits go. A request still waiting, or one this member declined, keeps its record (so they are not asked again).
    await db.batch(roles.map((role) => db.prepare("DELETE FROM release_credits WHERE release_id = ? AND user_id = ? AND role = ? AND status = 'confirmed'").bind(r.id, user.id, role)));
    return { ok: true, on: false };
  }
  if (!isOwner && (me.status !== 'published' || !user.emailVerified)) throw new HttpError(403, 'Publish your profile and confirm your email first.');
  // The artist of someone else's work is named by its owner (and confirmed by the artist), never claimed.
  if (!isOwner && roles.includes('primary-artist')) throw new HttpError(403, 'Ask the release’s owner to add you as an artist.');
  const scope = await readScope(db, r.id, body);
  // An artist is credited on the whole release; this also keeps the owner's own artist credit from being replaced by track rows.
  if (scope[0] && roles.includes('primary-artist')) throw new HttpError(400, 'An artist is credited on the whole release.');
  await limit(db, `credit-claim:${user.id}`, 60, DAY);
  if (!isOwner) {
    // One member can't fill someone else's release: at most 60 credit rows of their own on it.
    const own = await db.prepare('SELECT COUNT(*) AS n FROM release_credits WHERE release_id = ? AND user_id = ?').bind(r.id, user.id).first<{ n: number }>();
    if ((own?.n ?? 0) + roles.length * scope.length > 60) throw new HttpError(400, 'That is more credits than one person can add here. Choose fewer roles or tracks.');
  }
  const n = await db.prepare('SELECT COUNT(*) AS n FROM release_credits WHERE release_id = ?').bind(r.id).first<{ n: number }>();
  if ((n?.n ?? 0) + roles.length * scope.length > LIMITS.credits) throw new HttpError(400, 'This work has as many credits as it can hold.');
  const t = now();
  const stmts = roles.flatMap((role) => [
    // The scope chosen now is the scope: a role moved from the whole release to two tracks (or back) leaves no stale rows.
    // Only rows this member added themselves are replaced; a credit someone else gave them and they confirmed stays as it is.
    db.prepare("DELETE FROM release_credits WHERE release_id = ? AND user_id = ? AND role = ? AND created_by = ? AND status = 'confirmed'").bind(r.id, user.id, role, user.id),
    // A request for exactly this role and place that was waiting (or that they once declined) is answered by this: it is theirs to say yes to.
    ...scope.map((trackId) => db.prepare("UPDATE release_credits SET status = 'confirmed', responded_at = ? WHERE release_id = ? AND user_id = ? AND role = ? AND coalesce(track_id, '') = ? AND status IN ('pending', 'declined')").bind(t, r.id, user.id, role, trackId ?? '')),
    ...scope.map((trackId) => db.prepare("INSERT OR IGNORE INTO release_credits (id, release_id, track_id, role, user_id, name, status, created_by, created_at, responded_at) VALUES (?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)")
      .bind(randomId(), r.id, trackId, role, user.id, me.display_name, user.id, t, t)),
  ]);
  await batchAll(db, stmts);
  await audit(db, user.id, 'credit.claimed', { release: r.id, roles: roles.join(','), tracks: scope[0] ? scope.length : 0 });
  return { ok: true, on: true };
}
