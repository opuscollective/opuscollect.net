/**
 * The things a post can point at, one source per kind (the list of kinds: src/lib/activity.ts).
 *
 * A source answers three questions and nothing else in the feed knows what a "sound" or a "release" is:
 *   - `own`: may this member put this thing on a post of theirs?
 *   - `cards`: for these ids and THIS viewer, what may be drawn right now? Read on every request through the kind's
 *     own public rule, so anything that stops being public, or whose owner blocked the viewer, is simply not returned
 *     and the post shows no attachment.
 *   - `mine` (optional): what the composer offers the member to attach.
 * A new kind (a Session, an opportunity, a credit) is a new entry in SOURCES plus `live: true` in the list. The feed's
 * queries, ranking, markup and pages do not change.
 */
import { isLiveRefKind, type RefKindKey } from '@/lib/activity';
import { soundCover } from '@/lib/sound-cover';
import { readMedia, workKind } from '@/lib/mediums';
import { mediumsReady } from './schema';
import { NOT_BLOCKED } from './feedback';
import { listPublicDemos, publicDemoCards } from './demos';
import { mediaUrl } from './profiles';
import type { SessionUser } from './session';
import { HttpError, str } from './util';

export interface RefAudio { src: string; ms: number; peaks: number[] | null; title: string }
/** What a post draws for the thing it points at. `audio` makes it playable in place; `tag` is a small mark ("Paid"). */
export interface FeedRef { kind: RefKindKey; href: string; title: string; sub: string; cover: string | null; audio: RefAudio | null; tag?: string }
export interface Attachable { kind: RefKindKey; id: string; title: string; sub: string; cover: string | null }

interface RefSource {
  /** Why it was refused, in words; shown to the member. */
  refused: string;
  own(db: D1Database, user: SessionUser, id: string): Promise<boolean>;
  cards(env: Env, viewer: SessionUser, ids: string[]): Promise<Map<string, FeedRef>>;
  mine?(env: Env, user: SessionUser): Promise<Attachable[]>;
}

const marks = (n: number, from: number) => Array.from({ length: n }, (_, i) => `?${from + i}`).join(',');
interface WorkRow { id: string; title: string; kind: string; medium: string | null; media: string | null; release_date: string | null; cover_key: string | null }
/** Before migration 0054 every work is a release. */
const workCols = async (db: D1Database) => `r.id, r.title, r.kind, r.release_date, r.cover_key, ${(await mediumsReady(db)) ? 'r.medium, r.media' : "'' AS medium, '' AS media"}`;
const workCover = (w: WorkRow) => mediaUrl(w.cover_key ?? readMedia(w.media, w.id).shots[0]?.k);
const year = (d: string | null) => (d ?? '').slice(0, 4);

const SOURCES: Partial<Record<RefKindKey, RefSource>> = {
  sound: {
    refused: 'Only your own public sounds can be shared in a post.',
    own: async (db, user, id) => !!(await db.prepare("SELECT 1 FROM demos WHERE id = ? AND owner_user_id = ? AND visibility = 'public' AND status = 'active'").bind(id, user.id).first().catch(() => null)),
    async cards(env, viewer, ids) {
      const out = new Map<string, FeedRef>();
      for (const d of await publicDemoCards(env.DB, viewer, ids).catch(() => [])) {
        out.set(d.id, { kind: 'sound', href: d.href, title: d.title, sub: d.owner.name, cover: soundCover({ art: d.art, kind: d.kind, id: d.id }),
          audio: d.current ? { src: d.current.src, ms: d.current.ms, peaks: d.current.peaks, title: d.title } : null });
      }
      return out;
    },
    mine: async (env, user) => (await listPublicDemos(env.DB, user, { ownerId: user.id, max: 20 }).catch(() => []))
      .map((d) => ({ kind: 'sound' as const, id: d.id, title: d.title, sub: 'Sound', cover: soundCover({ art: d.art, kind: d.kind, id: d.id }) })),
  },
  release: {
    refused: 'Only releases on your own profile can be shared in a post.',
    own: async (db, user, id) => !!(await db.prepare("SELECT 1 FROM releases r WHERE r.id = ?1 AND r.status = 'published' AND (r.owner_user_id = ?2 OR EXISTS (SELECT 1 FROM release_credits c WHERE c.release_id = r.id AND c.user_id = ?2 AND c.status = 'confirmed'))").bind(id, user.id).first().catch(() => null)),
    async cards(env, viewer, ids) {
      const out = new Map<string, FeedRef>();
      const rows = await env.DB.prepare(`SELECT ${await workCols(env.DB)}, pp.display_name AS owner_name,
          (SELECT group_concat(c.name, ', ') FROM release_credits c WHERE c.release_id = r.id AND c.role = 'primary-artist' AND c.track_id IS NULL AND c.status IN ('confirmed', 'unlinked', 'pending')) AS artist
        FROM releases r JOIN profiles pp ON pp.owner_user_id = r.owner_user_id AND pp.kind = 'musician' AND pp.status = 'published'
        WHERE r.status = 'published' AND ${NOT_BLOCKED('r.owner_user_id')} AND r.id IN (${marks(ids.length, 2)})`).bind(viewer.id, ...ids)
        .all<WorkRow & { owner_name: string; artist: string | null }>().then((r) => r.results).catch(() => []);
      for (const w of rows) out.set(w.id, { kind: 'release', href: '/r/' + w.id, title: w.title, sub: [w.artist || w.owner_name, workKind(w), year(w.release_date)].filter(Boolean).join(' · '), cover: workCover(w), audio: null });
      return out;
    },
    mine: async (env, user) => (await env.DB.prepare(`SELECT ${await workCols(env.DB)} FROM releases r WHERE r.owner_user_id = ? AND r.status = 'published' ORDER BY coalesce(r.published_at, r.updated_at) DESC LIMIT 30`).bind(user.id)
      .all<WorkRow>().then((r) => r.results).catch(() => []))
      .map((w) => ({ kind: 'release' as const, id: w.id, title: w.title, sub: [workKind(w), year(w.release_date)].filter(Boolean).join(' · '), cover: workCover(w) })),
  },
};

const sourceOf = (kind: unknown): RefSource | null => (isLiveRefKind(kind) ? SOURCES[kind] ?? null : null);

/** Every pointer on a page of posts, resolved for this viewer: one read per kind present, whatever the page holds. */
export async function resolveRefs(env: Env, viewer: SessionUser, rows: { ref_kind: string | null; ref_id: string | null }[]): Promise<(kind: string | null, id: string | null) => FeedRef | null> {
  const want = new Map<RefKindKey, Set<string>>();
  for (const r of rows) if (r.ref_id && sourceOf(r.ref_kind)) (want.get(r.ref_kind as RefKindKey) ?? want.set(r.ref_kind as RefKindKey, new Set()).get(r.ref_kind as RefKindKey)!).add(r.ref_id);
  const found = new Map<string, FeedRef>();
  await Promise.all([...want].map(async ([kind, ids]) => {
    const cards = await SOURCES[kind]!.cards(env, viewer, [...ids].slice(0, 60)).catch((e) => { console.error('feed ref', kind, e); return new Map<string, FeedRef>(); });
    for (const [id, card] of cards) found.set(kind + ':' + id, card);
  }));
  return (kind, id) => (kind && id ? found.get(kind + ':' + id) ?? null : null);
}

/** Whether this pointer may go on this member's post. Nothing sent = no pointer; an unknown or switched-off kind is refused. */
export async function checkRef(db: D1Database, user: SessionUser, ref: unknown): Promise<{ kind: RefKindKey; id: string } | null> {
  if (!ref || typeof ref !== 'object') return null;
  const kind = (ref as { kind?: unknown }).kind, id = str((ref as { id?: unknown }).id, 60);
  if (!id) return null;
  const src = sourceOf(kind);
  if (!src) throw new HttpError(400, 'That can’t be shared in a post.', 'ref');
  if (!(await src.own(db, user, id))) throw new HttpError(400, src.refused, 'ref');
  return { kind: kind as RefKindKey, id };
}

/** What the composer offers this member to attach, kind by kind in the list's order. */
export async function attachablesOf(env: Env, user: SessionUser): Promise<Attachable[]> {
  const lists = await Promise.all(Object.values(SOURCES).map((s) => (s?.mine ? s.mine(env, user).catch(() => []) : Promise.resolve([]))));
  return lists.flat();
}
