/**
 * Demos on the server (Bogo 2026-12-12): unfinished music, kept private until its owner says otherwise.
 *
 * Every rule is enforced here, on every request, never in a page:
 * - Who may see, hear, download or add to a Demo is `demoAccess` / `canSeeFile` / `canDownloadFile` (src/lib/demos.ts).
 *   Someone with no access gets exactly what a missing Demo gets (404), so ids tell nothing.
 * - Audio is private in R2 under demo/. The only way to it is `serveFile`, which re-reads the permission from the
 *   database each time, so removing a collaborator or going private takes effect on the next request. No public
 *   addresses, no signed links that could outlive a permission.
 * - Nothing is overwritten: a new version, a project file and a contribution are each a new row.
 * - A request (to contribute, or for a Session) grants nothing until the owner answers. Accepting a Session request
 *   grants no file access; the Session itself is an ordinary one from src/server/open-sessions.ts.
 * - No likes, play counts or follower counts are stored or shown.
 * Safe before migration 0031 reaches a database (`demosReady`).
 */
import { DEMOS_ENABLED, DEMO_AUDIO, DEMO_LIMITS as L, canDownloadFile, canSeeFile, demoAccess, isVisibility, isAudienceChoice, audienceOf, needLabel, parseNeeds, parsePeaks, sniffAudio, FILE_KINDS, NEEDS,
  demoPath, slugCandidates, slugOwns, slugWords, titleSlug, shortId, artSrc, ART_MAX_BYTES, SHORT_ID,
  type Audience, type DemoAccess, type NeedKey, type Visibility, type DemoSource } from '@/lib/demos';
import { SOUNDS_ENABLED, SOUND_KINDS, isKind, kindOf, isSongKind, hasTempo, pickMood, pickInstrument, sameKey, normKey, type SoundKind } from '@/lib/sounds';
import { parseDemoLink, listenName, canEmbed, integration } from '@/lib/integrations';
import { ImageFileError, stripJpeg } from '@/lib/image-strip';
import { HttpError, audit, now, randomId, str } from './util';
import { limit } from './ratelimit';
import { mediaUrl } from './profiles';
import { isBlockedEitherWay } from './connections';
import { areConnected } from './messages';
import { notify, settleNotice } from './notify';
import { track } from './track';
import type { SessionUser } from './session';

let ready: Promise<boolean> | null = null;
/** Whether migration 0031 has reached this database, and Demos is switched on. */
export function demosReady(db: D1Database): Promise<boolean> {
  if (!DEMOS_ENABLED) return Promise.resolve(false);
  ready ??= db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'demo_notes'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}

let audCols: Promise<boolean> | null = null;
/** Whether migration 0046 has added demos.audience and demos.link_token. Before it, Demos behave exactly as they did. */
export function hasAudienceColumns(db: D1Database): Promise<boolean> {
  audCols ??= db.prepare('PRAGMA table_info(demos)').all<{ name: string }>()
    .then((r) => r.results.some((c) => c.name === 'audience') && r.results.some((c) => c.name === 'link_token')).catch(() => false);
  void audCols.then((ok) => { if (!ok) audCols = null; });
  return audCols;
}

let postCols: Promise<boolean> | null = null;
/**
 * Whether migration 0047 is here: demos.source / link_url / provider / artwork_key and the demo_saves table.
 * Before it, Add link, details artwork and Save are simply not offered, and every Demo is an upload.
 */
export function hasPostColumns(db: D1Database): Promise<boolean> {
  postCols ??= Promise.all([
    db.prepare('PRAGMA table_info(demos)').all<{ name: string }>(),
    db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'demo_saves'").first(),
  ]).then(([c, t]) => !!t && ['source', 'link_url', 'provider', 'artwork_key'].every((n) => c.results.some((x) => x.name === n))).catch(() => false);
  void postCols.then((ok) => { if (!ok) postCols = null; });
  return postCols;
}

let soundCols: Promise<boolean> | null = null;
/**
 * Whether Sounds is on and migration 0048 is here: demos.kind / mood / instrument. Before it, every row is an unfinished
 * song, the type step and the type, mood and instrument filters are not offered, and nothing else changes.
 */
export function soundsReady(db: D1Database): Promise<boolean> {
  if (!SOUNDS_ENABLED) return Promise.resolve(false);
  soundCols ??= db.prepare('PRAGMA table_info(demos)').all<{ name: string }>()
    .then((r) => ['kind', 'mood', 'instrument'].every((n) => r.results.some((c) => c.name === n))).catch(() => false);
  void soundCols.then((ok) => { if (!ok) soundCols = null; });
  return soundCols;
}

/** Same answer in the same time for any token of the same length; a wrong length is rejected at once (the length is not secret). */
function sameToken(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
const tokenIn = (v: unknown) => (typeof v === 'string' ? v.slice(0, 64) : '');

// ---------- shapes ----------

export interface DemoPerson { userId: string; name: string; handle: string | null; photo: string | null }
export interface DemoFile {
  id: string; role: 'version' | 'file' | 'contribution'; versionNo: number | null; kind: string; label: string; note: string;
  ms: number; bytes: number; peaks: number[] | null; at: number; by: DemoPerson; mine: boolean; isCurrent: boolean;
  downloadable: boolean; canDownload: boolean; review: '' | 'new' | 'changes' | 'accepted'; reviewNote: string; src: string;
}
/** A link Demo's address and provider. Restricted metadata: only put where the viewer may listen. */
export interface DemoLink { url: string; provider: string; name: string; embed: boolean }
export interface DemoCard {
  source: DemoSource; link: DemoLink | null;
  /** The artwork through the Worker (same rule as the audio), or null. */
  art: string | null;
  id: string; href: string; title: string; context: string; needs: NeedKey[]; visibility: Visibility; audience: Audience; bpm: number | null; musicKey: string; genre: string;
  /** Sounds (0048): the type, mood and instrument. Rows from before it read as an unfinished song with no mood or instrument. */
  kind: SoundKind; mood: string; instrument: string;
  owner: DemoPerson; mine: boolean; updatedAt: number; createdAt: number; finished: boolean;
  /** The current version, when this viewer may hear it. */
  current: Pick<DemoFile, 'id' | 'ms' | 'peaks' | 'src' | 'versionNo'> | null;
}
export interface DemoRequest { id: string; kind: 'contribute' | 'session'; note: string; status: 'pending' | 'accepted' | 'declined' | 'withdrawn'; at: number; sessionId: string | null; by: DemoPerson }
export interface DemoCollaborator extends DemoPerson { canDownload: boolean; canContribute: boolean; since: number }
export interface DemoNote { id: string; body: string; at: number; fileId: string | null; by: DemoPerson; mine: boolean }
export interface DemoSessionRow { id: string; href: string; title: string; when: number; state: 'live' | 'upcoming' | 'past' | 'canceled'; host: string }

interface Row {
  id: string; owner_user_id: string; title: string; context: string; needs: string; visibility: Visibility; bpm: number | null; music_key: string; genre: string;
  audience?: string; link_token?: string | null;
  source?: DemoSource | null; link_url?: string | null; provider?: string | null; artwork_key?: string | null;
  kind?: string; mood?: string; instrument?: string;
  current_file_id: string | null; work_id: string | null; finished_at: number | null; status: 'pending' | 'active' | 'removed'; created_at: number; updated_at: number;
}
interface FileRow {
  id: string; demo_id: string; user_id: string; role: 'version' | 'file' | 'contribution'; version_no: number | null; kind: string; label: string; note: string; r2_key: string; mime: string;
  bytes: number; duration_ms: number | null; peaks: string | null; downloadable: number; review: '' | 'new' | 'changes' | 'accepted'; review_note: string; status: 'pending' | 'active'; created_at: number;
}
interface PRow { p_name: string | null; p_handle: string | null; p_photo: string | null }

/** The person behind a user id: their published profile, else a quiet "Opus member". */
const P_JOIN = (uid: string) => `LEFT JOIN profiles pp ON pp.owner_user_id = ${uid} AND pp.kind = 'musician' AND pp.status = 'published'`;
const P_COLS = 'pp.display_name AS p_name, pp.handle AS p_handle, pp.photo_key AS p_photo';
const person = (userId: string, r: PRow): DemoPerson => ({ userId, name: r.p_name ?? 'Opus member', handle: r.p_handle, photo: mediaUrl(r.p_photo) });
const line = (v: unknown, n: number) => str(v, n * 2).replace(/\s+/g, ' ').trim().slice(0, n);
const text = (v: unknown, n: number) => str(v, n * 2).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
/** The Worker's address for a file. A listener who came by a private link carries the token on every file address. */
const fileSrc = (demoId: string, fileId: string, k?: string) => `/api/demos/${demoId}/files/${fileId}${k ? '?k=' + encodeURIComponent(k) : ''}`;
const notFound = () => new HttpError(404, 'That sound isn’t here.');

// ---------- access ----------

async function getRow(db: D1Database, id: string): Promise<Row | null> {
  if (!(await demosReady(db))) return null;
  return db.prepare('SELECT * FROM demos WHERE id = ?').bind(str(id, 40)).first<Row>();
}

/** The viewer's standing on one Demo, read fresh from the database. `k` is the private-link token they presented, if any. */
async function accessOf(db: D1Database, d: Row, user: SessionUser | null, k?: string): Promise<DemoAccess> {
  const isOwner = !!user && user.id === d.owner_user_id;
  const audience = d.audience === 'connections' ? 'connections' : d.audience === 'link' ? 'link' : '';
  if (isOwner || !user) return demoAccess({ visibility: d.visibility, status: d.status, isOwner, member: false, blocked: false, access: null });
  const [blocked, acc, isConnection] = await Promise.all([
    isBlockedEitherWay(db, user.id, d.owner_user_id),
    db.prepare('SELECT can_download, can_contribute FROM demo_access WHERE demo_id = ? AND user_id = ?').bind(d.id, user.id).first<{ can_download: number; can_contribute: number }>(),
    d.visibility === 'shared' && audience === 'connections' ? areConnected(db, user.id, d.owner_user_id) : Promise.resolve(false),
  ]);
  return demoAccess({
    visibility: d.visibility, status: d.status, isOwner: false, member: user.emailVerified, blocked, access: acc ? { canDownload: !!acc.can_download, canContribute: !!acc.can_contribute } : null,
    audience, isConnection, hasLink: d.visibility === 'shared' && audience === 'link' && !!d.link_token && sameToken(d.link_token, tokenIn(k)),
  });
}

/** The Demo and the viewer's access, or a 404 that says nothing about whether it exists. */
async function open(db: D1Database, id: string, user: SessionUser | null, k?: string) {
  const d = await getRow(db, id);
  if (!d) throw notFound();
  const a = await accessOf(db, d, user, k);
  if (a.role === 'none' || (d.status === 'pending' && a.role !== 'owner')) throw notFound();
  return { d, a };
}
async function own(db: D1Database, id: string, user: SessionUser) {
  const { d, a } = await open(db, id, user);
  if (a.role !== 'owner') throw notFound();
  if (d.status === 'removed') throw new HttpError(403, 'This demo was taken down.');
  return d;
}

function mustBeMember(user: SessionUser, doing: string) {
  if (!user.emailVerified) throw new HttpError(403, `Confirm your email before ${doing}.`);
}
async function publishedHandle(db: D1Database, userId: string) {
  return (await db.prepare("SELECT handle FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first<{ handle: string }>())?.handle ?? null;
}
async function mustBePublished(db: D1Database, user: SessionUser, doing: string) {
  mustBeMember(user, doing);
  if (!(await publishedHandle(db, user.id))) throw new HttpError(403, `Publish your profile before ${doing}, so people can see who you are.`);
}

// ---------- storage allowance ----------

/** Bytes this member has in Demos (their uploads to anyone's Demo). Unfinished uploads count, so a burst can't slip past. */
export async function usage(db: D1Database, userId: string): Promise<{ used: number; max: number }> {
  const r = await db.prepare('SELECT COALESCE(SUM(bytes), 0) AS n FROM demo_files WHERE user_id = ?').bind(userId).first<{ n: number }>();
  return { used: r?.n ?? 0, max: L.accountBytes };
}

/** Drops uploads that never finished (older than an hour) and Demos that never got a file. Runs when the member next uploads. */
async function sweep(env: Env, userId: string) {
  const old = now() - 3_600_000;
  const { results } = await env.DB.prepare("SELECT id, r2_key FROM demo_files WHERE user_id = ? AND status = 'pending' AND created_at < ?").bind(userId, old).all<{ id: string; r2_key: string }>();
  if (results.length) {
    await env.MEDIA.delete(results.map((r) => r.r2_key));
    await env.DB.prepare(`DELETE FROM demo_files WHERE id IN (${results.map(() => '?').join(',')})`).bind(...results.map((r) => r.id)).run();
  }
  await env.DB.prepare("DELETE FROM demos WHERE owner_user_id = ? AND status = 'pending' AND created_at < ?").bind(userId, old).run();
}

// ---------- create and edit ----------

function details(body: Record<string, unknown>) {
  const bpm = Math.round(Number(body.bpm));
  return {
    context: text(body.context, L.contextMax),
    needs: parseNeeds(body.needs).join(','),
    bpm: Number.isFinite(bpm) && bpm >= 30 && bpm <= 300 ? bpm : null,
    musicKey: line(body.musicKey, 16),
    genre: line(body.genre, 40),
  };
}

/**
 * The Sounds columns from a request: the type (unknown text is refused, nothing given keeps the row's own), the mood
 * and the instrument (known keys only). A building block has no "looking for", and a one-shot has no tempo.
 */
function soundDetails(body: Record<string, unknown>, cur: Row | null) {
  let kind: SoundKind = kindOf(cur?.kind);
  if (body.kind !== undefined && body.kind !== '') { if (!isKind(body.kind)) throw new HttpError(400, 'Choose what you are sharing.', 'kind'); kind = body.kind; }
  return {
    kind, blocks: !isSongKind(kind), tempo: hasTempo(kind),
    mood: body.mood === undefined ? cur?.mood ?? '' : pickMood(body.mood),
    instrument: body.instrument === undefined ? cur?.instrument ?? '' : pickInstrument(body.instrument),
  };
}

/**
 * What a change of audience does to the stored columns. Only me = private (audience and token cleared); Public = public;
 * Connections only = shared + 'connections'; Private link = shared + 'link' with a token made here when there is none
 * (or a new one on `newLink`). The older `visibility` field is still read. Without migration 0046 only the old behaviour exists.
 */
async function planAudience(db: D1Database, cur: { visibility: Visibility; audience?: string; link_token?: string | null } | null, body: Record<string, unknown>) {
  const cols = await hasAudienceColumns(db);
  const was = cur ? audienceOf(cur.visibility, cur.audience) : 'private' as Audience;
  let want: Audience = was;
  if (isAudienceChoice(body.audience)) want = body.audience;
  else if (isVisibility(body.visibility)) want = body.visibility === 'shared' ? (was === 'connections' || was === 'link' ? was : 'people') : body.visibility;
  if (!cols && (want === 'connections' || want === 'link' || body.newLink === true)) throw new HttpError(409, 'Connections only and private links aren’t available here yet.');
  const visibility: Visibility = want === 'public' ? 'public' : want === 'private' ? 'private' : 'shared';
  const audience = want === 'connections' ? 'connections' : want === 'link' ? 'link' : '';
  let token: string | null = null;
  if (want === 'link') token = body.newLink === true || was !== 'link' || !cur?.link_token ? randomId(24) : cur.link_token;
  else if (body.newLink === true) throw new HttpError(400, 'Choose Private link first.');
  return { visibility, audience, token, cols, was, want };
}

/** A new id whose first SHORT_ID characters no other Demo has, so its permanent address is never ambiguous. */
async function freshId(db: D1Database): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const id = randomId(12), p = shortId(id);
    const taken = await db.prepare('SELECT 1 AS x FROM demos WHERE id >= ? AND id < ? LIMIT 1').bind(p, p + '~').first();
    if (!taken) return id;
  }
  throw new HttpError(503, 'Please try again.');
}

/**
 * Makes the Demo. An upload's first file is sent next (`uploadFile`), and it does not exist for anyone until that lands.
 * A link Demo (`source: 'link'`, migration 0047) is live at once: its address is checked here and never requested.
 * Private unless asked otherwise.
 */
export async function createDemo(env: Env, user: SessionUser, body: Record<string, unknown>) {
  const db = env.DB;
  if (!(await demosReady(db))) throw new HttpError(503, 'Sounds aren’t available right now.');
  mustBeMember(user, 'adding a demo');
  const isLink = body.source === 'link';
  let link: { url: string; provider: string } | null = null;
  if (isLink) {
    if (!(await hasPostColumns(db))) throw new HttpError(409, 'Links aren’t available here yet. Upload the audio instead.');
    const c = parseDemoLink(body.link);
    if (!c.ok) throw new HttpError(400, c.error, 'link');
    link = { url: c.url, provider: c.provider };
  }
  const title = line(body.title, L.titleMax);
  if (!title) throw new HttpError(400, 'Give it a name.', 'title');
  const sounds = await soundsReady(db);
  // Sounds: one tick on every type, enforced here. Nothing about it is stored; a create without it is refused.
  if (sounds && body.rights !== true) throw new HttpError(400, 'Confirm that this is yours to share.', 'rights');
  const sx = sounds ? soundDetails(body, null) : null;
  const plan = await planAudience(db, null, { audience: body.audience, visibility: body.visibility === 'shared' ? 'private' : body.visibility });
  const visibility = plan.visibility;
  if (visibility === 'public') await mustBePublished(db, user, 'making a demo public');
  await sweep(env, user.id);
  await limit(db, `demo-new:${user.id}`, L.demosPerDay, 86_400_000);
  const id = await freshId(db), t = now(), x = details({ ...body, musicKey: normKey(body.musicKey) || body.musicKey, ...(sx?.blocks ? { needs: [] } : {}), ...(sx && !sx.tempo ? { bpm: null } : {}) });
  await db.prepare(`INSERT INTO demos (id, owner_user_id, title, context, needs, visibility, bpm, music_key, genre, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, user.id, title, x.context, x.needs, visibility, x.bpm, x.musicKey, x.genre, link ? 'active' : 'pending', t, t).run();
  if (sx) await db.prepare('UPDATE demos SET kind = ?, mood = ?, instrument = ? WHERE id = ?').bind(sx.kind, sx.mood, sx.instrument, id).run();
  if (plan.cols && plan.want !== 'private' && plan.want !== 'public') await db.prepare('UPDATE demos SET audience = ?, link_token = ? WHERE id = ?').bind(plan.audience, plan.token, id).run();
  if (link) {
    await db.prepare("UPDATE demos SET source = 'link', link_url = ?, provider = ? WHERE id = ?").bind(link.url, link.provider, id).run();
    await track(env, user.id, 'demo_uploaded');
    if (visibility === 'public') await track(env, user.id, 'demo_published');
  } else if (await hasPostColumns(db)) await db.prepare("UPDATE demos SET source = 'upload' WHERE id = ?").bind(id).run();
  const handle = await publishedHandle(db, user.id);
  return { id, href: demoPath({ id, title, handle }, plan.want === 'link' ? plan.token : null), linkToken: plan.want === 'link' ? plan.token : null };
}

export async function updateDemo(env: Env, user: SessionUser, id: string, body: Record<string, unknown>) {
  const db = env.DB;
  const d = await own(db, id, user);
  const title = body.title === undefined ? d.title : line(body.title, L.titleMax);
  if (!title) throw new HttpError(400, 'Give it a name.', 'title');
  const changing = body.audience !== undefined || body.visibility !== undefined || body.newLink === true;
  const plan = changing ? await planAudience(db, d, body) : null;
  const visibility: Visibility = plan ? plan.visibility : d.visibility;
  if (visibility === 'public' && d.visibility !== 'public') await mustBePublished(db, user, 'making a demo public');
  const sx = (await soundsReady(db)) ? soundDetails(body, d) : null;
  const x = details({ context: body.context ?? d.context, needs: sx?.blocks ? [] : body.needs ?? d.needs, bpm: sx && !sx.tempo ? null : body.bpm === undefined ? d.bpm : body.bpm, musicKey: body.musicKey === undefined ? d.music_key : normKey(body.musicKey) || body.musicKey, genre: body.genre ?? d.genre });
  if (sx) await db.prepare('UPDATE demos SET kind = ?, mood = ?, instrument = ? WHERE id = ?').bind(sx.kind, sx.mood, sx.instrument, d.id).run();
  await db.prepare('UPDATE demos SET title = ?, context = ?, needs = ?, visibility = ?, bpm = ?, music_key = ?, genre = ?, updated_at = ? WHERE id = ?')
    .bind(title, x.context, x.needs, visibility, x.bpm, x.musicKey, x.genre, now(), d.id).run();
  if (plan?.cols) await db.prepare('UPDATE demos SET audience = ?, link_token = ? WHERE id = ?').bind(plan.audience, plan.token, d.id).run();
  // A link Demo's "Replace audio" is a new address on the same or another provider (checked, never requested).
  if (body.link !== undefined && d.source === 'link') {
    const c = parseDemoLink(body.link);
    if (!c.ok) throw new HttpError(400, c.error, 'link');
    await db.prepare('UPDATE demos SET link_url = ?, provider = ? WHERE id = ?').bind(c.url, c.provider, d.id).run();
  }
  // No longer public: requests nobody answered are closed, so nothing lingers that the owner can no longer see a reason for.
  if (d.visibility === 'public' && visibility !== 'public') await db.prepare("UPDATE demo_requests SET status = 'declined', answered_at = ? WHERE demo_id = ? AND status = 'pending'").bind(now(), d.id).run();
  if (plan && plan.want !== plan.was) await audit(db, user.id, 'demo.visibility', { id: d.id, from: plan.was, to: plan.want });
  else if (plan && body.newLink === true) await audit(db, user.id, 'demo.link.new', { id: d.id });
  if (visibility === 'public' && d.visibility !== 'public') await track(env, user.id, 'demo_published');
  const token = plan ? plan.token : d.visibility === 'shared' && d.audience === 'link' ? d.link_token ?? null : null;
  return { ok: true, audience: plan ? plan.want : audienceOf(d.visibility, d.audience), linkToken: plan ? plan.token : null,
    href: demoPath({ id: d.id, title, handle: await publishedHandle(db, user.id) }, token) };
}

/** Deletes the Demo and every file in it, other people's contributions included. Cannot be undone. */
export async function deleteDemo(env: Env, user: SessionUser, id: string) {
  const { d, a } = await open(env.DB, id, user);
  if (a.role !== 'owner') throw notFound();
  const { results } = await env.DB.prepare('SELECT r2_key FROM demo_files WHERE demo_id = ?').bind(d.id).all<{ r2_key: string }>();
  const keys = [...results.map((r) => r.r2_key), ...(d.artwork_key ? [d.artwork_key] : [])];
  if (keys.length) await env.MEDIA.delete(keys);
  if (await hasPostColumns(env.DB)) await env.DB.prepare('DELETE FROM demo_saves WHERE demo_id = ?').bind(d.id).run();
  await env.DB.prepare('DELETE FROM demos WHERE id = ?').bind(d.id).run();
  await audit(env.DB, user.id, 'demo.delete', { id: d.id, files: results.length });
  return { ok: true };
}

/** Every R2 key that must go when an account is deleted: their own Demos' files (whoever uploaded them) and their uploads elsewhere. */
export async function demoKeysOf(db: D1Database, userId: string): Promise<string[]> {
  if (!(await demosReady(db))) return [];
  const { results } = await db.prepare('SELECT f.r2_key FROM demo_files f JOIN demos d ON d.id = f.demo_id WHERE d.owner_user_id = ?1 OR f.user_id = ?1').bind(userId).all<{ r2_key: string }>();
  const art = (await hasPostColumns(db))
    ? (await db.prepare('SELECT artwork_key AS k FROM demos WHERE owner_user_id = ? AND artwork_key IS NOT NULL').bind(userId).all<{ k: string }>()).results.map((r) => r.k) : [];
  return [...results.map((r) => r.r2_key), ...art];
}

// ---------- files ----------

/**
 * Stores one audio file. The request body is the file; what it is travels in the address:
 * ?role=version|file|contribution &kind= &label= &note= &ms=<length> &peaks=<measured waveform>.
 * The member confirms it is theirs to share with the header x-opus-rights: 1.
 */
export async function uploadFile(env: Env, user: SessionUser, id: string, url: URL, request: Request) {
  const db = env.DB;
  mustBeMember(user, 'uploading');
  const { d, a } = await open(db, id, user);
  if (d.status === 'removed') throw new HttpError(403, 'This demo was taken down.');
  const q = url.searchParams;
  const role = q.get('role') === 'contribution' ? 'contribution' : q.get('role') === 'file' ? 'file' : 'version';
  if (role === 'contribution' ? !(a.role === 'collab' && a.contribute) : a.role !== 'owner') throw new HttpError(403, role === 'contribution' ? 'You can’t add to this demo.' : 'Only the owner can do that.');
  if (d.status === 'pending' && role !== 'version') throw new HttpError(409, 'Add the demo itself first.');
  if (d.source === 'link' && role === 'version') throw new HttpError(409, 'This demo is a link. Change the link instead.');
  if (request.headers.get('x-opus-rights') !== '1') throw new HttpError(400, 'Confirm that this is yours to share.');
  const mime = (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  const ext = DEMO_AUDIO[mime];
  if (!ext) throw new HttpError(415, 'Upload an audio file: MP3, M4A, WAV, FLAC, AIFF or OGG.');
  const bytes = Number(request.headers.get('content-length') || 0);
  if (!bytes || !request.body) throw new HttpError(411, 'That file looks empty.');
  if (bytes > L.fileBytes) throw new HttpError(413, `That file is too large. Keep each file under ${Math.floor(L.fileBytes / 1048576)} MB.`);
  const ms = Math.round(Number(q.get('ms')));
  if (!Number.isFinite(ms) || ms < 500) throw new HttpError(400, 'We couldn’t read that file. Try an MP3, M4A or WAV.');
  if (ms > L.maxMinutes * 60_000) throw new HttpError(400, `Keep it under ${L.maxMinutes} minutes.`);
  await sweep(env, user.id);
  const [use, count] = await Promise.all([usage(db, user.id), db.prepare('SELECT COUNT(*) AS n FROM demo_files WHERE demo_id = ?').bind(d.id).first<{ n: number }>()]);
  if (use.used + bytes > use.max) throw new HttpError(413, `You’ve used your ${Math.floor(use.max / 1048576)} MB of demo storage. Delete a file you no longer need to make room.`);
  if ((count?.n ?? 0) >= L.filesPerDemo) throw new HttpError(409, `A demo holds up to ${L.filesPerDemo} files.`);
  await limit(db, `demo-up:${user.id}`, L.uploadsPerDay, 86_400_000);

  const fileId = randomId(12), t = now();
  const key = `demo/${d.id}/${fileId}.${ext}`;
  const peaks = parsePeaks(q.get('peaks'));
  const kinds = role === 'contribution' ? NEEDS.map(([k]) => k as string) : FILE_KINDS.map(([k]) => k as string);
  const kind = role === 'version' ? '' : kinds.includes(q.get('kind') ?? '') ? q.get('kind')! : role === 'file' ? 'other' : 'collab';
  // A version's number is taken in the same statement that adds the row (unfinished uploads included), so two uploads
  // at once can never both be "v3" (independent review 2026-12-13).
  await db.prepare(`INSERT INTO demo_files (id, demo_id, user_id, role, kind, label, note, r2_key, mime, bytes, duration_ms, peaks, review, status, created_at, version_no)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?,
      CASE WHEN ? = 'version' THEN (SELECT COALESCE(MAX(version_no), 0) + 1 FROM demo_files WHERE demo_id = ? AND role = 'version') ELSE NULL END`)
    .bind(fileId, d.id, user.id, role, kind, line(q.get('label'), L.labelMax), text(q.get('note'), L.noteMax), key, mime, bytes, ms, peaks ? peaks.join(',') : null, role === 'contribution' ? 'new' : '', t, role, d.id).run();
  const drop = async (status: number, msg: string) => { await env.MEDIA.delete(key).catch(() => undefined); await db.prepare('DELETE FROM demo_files WHERE id = ?').bind(fileId).run(); return new HttpError(status, msg); };
  try {
    // Storage wants a stream of known length. In the Worker the declared length is enforced as the bytes pass through
    // (more or fewer fails the upload); the local dev server has no such stream, so there the file is read whole.
    const Fixed = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream<Uint8Array, Uint8Array> }).FixedLengthStream;
    const body = Fixed ? request.body!.pipeThrough(new Fixed(bytes)) : await request.arrayBuffer();
    if (body instanceof ArrayBuffer && body.byteLength > L.fileBytes) throw await drop(413, `That file is too large. Keep each file under ${Math.floor(L.fileBytes / 1048576)} MB.`);
    const put = await env.MEDIA.put(key, body as never, { httpMetadata: { contentType: mime } });
    if (!put || put.size !== bytes) throw await drop(400, 'The upload was cut off. Please try again.');
    // The first bytes must be the audio the file claims to be: a renamed file of another kind is refused.
    const head = await env.MEDIA.get(key, { range: { offset: 0, length: 16 } });
    if (!head || !sniffAudio(new Uint8Array(await head.arrayBuffer()), ext)) throw await drop(415, 'That doesn’t look like an audio file. Try an MP3, M4A or WAV.');
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error('demo upload', e);
    throw await drop(500, 'The upload didn’t finish. Please try again.');
  }

  if (role === 'version') {
    const n = (await db.prepare('SELECT version_no AS n FROM demo_files WHERE id = ?').bind(fileId).first<{ n: number | null }>())?.n ?? 1;
    await db.batch([
      db.prepare("UPDATE demo_files SET status = 'active' WHERE id = ?").bind(fileId),
      db.prepare("UPDATE demos SET current_file_id = ?, status = CASE WHEN status = 'pending' THEN 'active' ELSE status END, updated_at = ? WHERE id = ?").bind(fileId, t, d.id),
    ]);
    if (n > 1) for (const c of await collaboratorIds(db, d.id)) await tell(env, c, 'demo_version', user.id, d);
    else { await track(env, user.id, 'demo_uploaded'); if (d.visibility === 'public') await track(env, user.id, 'demo_published'); }
  } else {
    await db.batch([
      db.prepare("UPDATE demo_files SET status = 'active' WHERE id = ?").bind(fileId),
      db.prepare('UPDATE demos SET updated_at = ? WHERE id = ?').bind(t, d.id),
    ]);
    if (role === 'contribution') { await tell(env, d.owner_user_id, 'demo_contribution', user.id, d); await track(env, user.id, 'demo_contribution'); }
  }
  return { ok: true, fileId, href: demoPath({ id: d.id, title: d.title, handle: await publishedHandle(db, d.owner_user_id) }, d.visibility === 'shared' && d.audience === 'link' && a.role === 'owner' ? d.link_token : null) };
}

async function fileOf(db: D1Database, d: Row, a: DemoAccess, user: SessionUser | null, fileId: string) {
  const f = await db.prepare('SELECT * FROM demo_files WHERE id = ? AND demo_id = ?').bind(str(fileId, 40), d.id).first<FileRow>();
  if (!f) return null;
  const facts = { role: f.role, isCurrent: f.id === d.current_file_id, uploaderIsViewer: !!user && f.user_id === user.id, downloadable: !!f.downloadable, review: f.review, status: f.status };
  return canSeeFile(a, facts) ? { f, facts } : null;
}

const safeName = (s: string) => s.normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'demo';

/**
 * Plays or downloads one file. The permission is read again on every request (range requests included).
 * Listening is inline and never cached; `?download=1` needs the separate download permission.
 * An authorised listener can still record what they hear, and a downloaded file cannot be taken back: the pages say so.
 */
export async function serveFile(env: Env, user: SessionUser | null, id: string, fileId: string, request: Request, download: boolean): Promise<Response> {
  const deny = (status: number, msg: string) => new Response(msg, { status, headers: { 'cache-control': 'no-store' } });
  if (!user) return deny(401, 'Sign in to listen.');
  const d = await getRow(env.DB, id);
  if (!d) return deny(404, 'Not found');
  const a = await accessOf(env.DB, d, user, new URL(request.url).searchParams.get('k') ?? undefined);
  const got = a.listen ? await fileOf(env.DB, d, a, user, fileId) : null;
  if (!got) return deny(404, 'Not found');
  if (download && !canDownloadFile(a, got.facts)) return deny(403, 'Downloading isn’t allowed for this file.');
  const { f } = got;
  const size = f.bytes;
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  let start = 0, end = size - 1, partial = false;
  if (m && (m[1] || m[2])) {
    partial = true;
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); }
    else start = Math.max(0, size - Number(m[2]));
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}`, 'cache-control': 'no-store' } });
  }
  const obj = await env.MEDIA.get(f.r2_key, partial ? { range: { offset: start, length: end - start + 1 } } : undefined);
  if (!obj) return deny(404, 'Not found');
  const ext = DEMO_AUDIO[f.mime] ?? 'audio';
  const name = safeName([d.title, f.role === 'version' ? `v${f.version_no ?? 1}` : f.label || needLabel(f.kind)].filter(Boolean).join(' '));
  const headers = new Headers({
    'content-type': f.mime, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex',
    'content-disposition': download ? `attachment; filename="${name}.${ext}"` : 'inline',
    'content-length': String(partial ? end - start + 1 : size),
  });
  if (partial) headers.set('content-range', `bytes ${start}-${end}/${size}`);
  if (download) await audit(env.DB, user.id, 'demo.download', { demo: d.id, file: f.id }).catch(() => undefined);
  return new Response(obj.body as unknown as ReadableStream, { status: partial ? 206 : 200, headers });
}

/** The owner removes any file; a collaborator removes their own contribution. The current version stays until another replaces it. */
export async function deleteFile(env: Env, user: SessionUser, id: string, fileId: string) {
  const { d, a } = await open(env.DB, id, user);
  const f = await env.DB.prepare('SELECT * FROM demo_files WHERE id = ? AND demo_id = ?').bind(str(fileId, 40), d.id).first<FileRow>();
  if (!f || !(a.role === 'owner' || (a.role === 'collab' && f.user_id === user.id && f.role === 'contribution'))) throw new HttpError(404, 'That file isn’t here.');
  if (f.id === d.current_file_id) throw new HttpError(409, 'This is the current version. Upload a new version or choose another first, or delete the whole demo.');
  await env.MEDIA.delete(f.r2_key);
  await env.DB.prepare('DELETE FROM demo_files WHERE id = ?').bind(f.id).run();
  return { ok: true };
}

/** Owner only: who may download this file, which version is current, and the answer to a contribution. */
export async function changeFile(env: Env, user: SessionUser, id: string, fileId: string, body: Record<string, unknown>) {
  const db = env.DB;
  const d = await own(db, id, user);
  const f = await db.prepare("SELECT * FROM demo_files WHERE id = ? AND demo_id = ? AND status = 'active'").bind(str(fileId, 40), d.id).first<FileRow>();
  if (!f) throw new HttpError(404, 'That file isn’t here.');
  const t = now();
  if (typeof body.downloadable === 'boolean') await db.prepare('UPDATE demo_files SET downloadable = ? WHERE id = ?').bind(body.downloadable ? 1 : 0, f.id).run();
  if (body.current === true) {
    if (f.role !== 'version') throw new HttpError(400, 'Only a version can be the current one.');
    await db.prepare('UPDATE demos SET current_file_id = ?, updated_at = ? WHERE id = ?').bind(f.id, t, d.id).run();
  }
  if (body.review !== undefined) {
    if (f.role !== 'contribution') throw new HttpError(400, 'Only a contribution can be reviewed.');
    const review = body.review === 'accepted' ? 'accepted' : body.review === 'changes' ? 'changes' : 'new';
    await db.prepare('UPDATE demo_files SET review = ?, review_note = ? WHERE id = ?').bind(review, text(body.note, 300), f.id).run();
    if (review !== 'new' && f.user_id !== user.id) await tell(env, f.user_id, 'demo_review', user.id, d);
  }
  return { ok: true };
}

// ---------- requests ----------

/** Ask to contribute, or ask for a Session. Public Demos only; nothing is granted and no Session is made. */
export async function requestDemo(env: Env, user: SessionUser, id: string, kindRaw: unknown, noteRaw: unknown, k?: unknown) {
  const db = env.DB;
  const { d, a } = await open(db, id, user, tokenIn(k));
  const kind = kindRaw === 'session' ? 'session' : 'contribute';
  if (a.role === 'owner') throw new HttpError(400, 'This is your demo.');
  if (a.role === 'collab' && kind === 'contribute') throw new HttpError(409, 'You’re already working on this one.');
  if (!(a.request || (a.role === 'collab' && kind === 'session'))) throw notFound();
  await mustBePublished(db, user, 'sending a request');
  await limit(db, `demo-req:${user.id}`, L.requestsPerDay, 86_400_000);
  const reqId = randomId(12);
  const r = await db.prepare(`INSERT INTO demo_requests (id, demo_id, user_id, kind, note, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?) ON CONFLICT DO NOTHING`)
    .bind(reqId, d.id, user.id, kind, text(noteRaw, 300), now()).run();
  if (!r.meta.changes) throw new HttpError(409, 'You’ve already asked. The owner will answer.');
  await tell(env, d.owner_user_id, kind === 'session' ? 'demo_session_request' : 'demo_contribute_request', user.id, d, true);
  await track(env, user.id, 'demo_request');
  return { ok: true };
}

export async function withdrawRequest(env: Env, user: SessionUser, id: string, reqId: unknown) {
  await env.DB.prepare("UPDATE demo_requests SET status = 'withdrawn', answered_at = ? WHERE id = ? AND demo_id = ? AND user_id = ? AND status = 'pending'").bind(now(), str(reqId, 40), str(id, 40), user.id).run();
  return { ok: true };
}

/**
 * The owner answers. Accepting a contribute request adds the person as a collaborator (listen, download what is
 * downloadable, contribute). Accepting a Session request grants no access at all: it only lets the two of them open a Session.
 */
export async function answerRequest(env: Env, user: SessionUser, id: string, reqId: unknown, accept: boolean) {
  const db = env.DB;
  const d = await own(db, id, user);
  const r = await db.prepare("SELECT id, user_id, kind FROM demo_requests WHERE id = ? AND demo_id = ? AND status = 'pending'").bind(str(reqId, 40), d.id).first<{ id: string; user_id: string; kind: 'contribute' | 'session' }>();
  if (!r) throw new HttpError(404, 'That request is gone.');
  const t = now();
  if (accept && r.kind === 'contribute') {
    const n = (await db.prepare('SELECT COUNT(*) AS n FROM demo_access WHERE demo_id = ?').bind(d.id).first<{ n: number }>())?.n ?? 0;
    if (n >= L.collaborators) throw new HttpError(409, `A demo has up to ${L.collaborators} collaborators.`);
    await db.prepare("INSERT OR IGNORE INTO demo_access (demo_id, user_id, can_download, can_contribute, source, created_at) VALUES (?, ?, 1, 1, 'request', ?)").bind(d.id, r.user_id, t).run();
    await audit(db, user.id, 'demo.access.grant', { demo: d.id, to: r.user_id, via: 'request' });
  }
  await db.prepare('UPDATE demo_requests SET status = ?, answered_at = ? WHERE id = ?').bind(accept ? 'accepted' : 'declined', t, r.id).run();
  // A decline is told quietly: no notification, the asker simply sees it on the Demo.
  await settleNotice(db, user.id, r.kind === 'session' ? 'demo_session_request' : 'demo_contribute_request', d.id, r.user_id);
  if (accept) await tell(env, r.user_id, 'demo_request_accepted', user.id, d, true);
  return { ok: true };
}

// ---------- collaborators ----------

const collaboratorIds = async (db: D1Database, demoId: string) =>
  (await db.prepare('SELECT user_id FROM demo_access WHERE demo_id = ?').bind(demoId).all<{ user_id: string }>()).results.map((r) => r.user_id);

/** The owner adds someone they are connected with. A private Demo becomes Shared, since it now has two people in it. */
export async function inviteCollaborator(env: Env, user: SessionUser, id: string, handleRaw: unknown) {
  const db = env.DB;
  const d = await own(db, id, user);
  const handle = str(handleRaw, 60).replace(/^@/, '').toLowerCase();
  const p = await db.prepare("SELECT owner_user_id AS id FROM profiles WHERE handle = ? AND kind = 'musician' AND status = 'published'").bind(handle).first<{ id: string }>();
  if (!p || p.id === user.id || (await isBlockedEitherWay(db, user.id, p.id))) throw new HttpError(404, 'That member can’t be added.');
  if (!(await areConnected(db, user.id, p.id))) throw new HttpError(403, 'Connect with them first. You can add people you’re connected with.');
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM demo_access WHERE demo_id = ?').bind(d.id).first<{ n: number }>())?.n ?? 0;
  if (n >= L.collaborators) throw new HttpError(409, `A demo has up to ${L.collaborators} collaborators.`);
  await limit(db, `demo-invite:${user.id}`, L.invitesPerDay, 86_400_000);
  const t = now();
  const r = await db.prepare("INSERT OR IGNORE INTO demo_access (demo_id, user_id, can_download, can_contribute, source, created_at) VALUES (?, ?, 1, 1, 'invite', ?)").bind(d.id, p.id, t).run();
  if (d.visibility === 'private') await db.prepare("UPDATE demos SET visibility = 'shared', updated_at = ? WHERE id = ?").bind(t, d.id).run();
  if (r.meta.changes) {
    await audit(db, user.id, 'demo.access.grant', { demo: d.id, to: p.id, via: 'invite' });
    await tell(env, p.id, 'demo_invited', user.id, d);
  }
  return { ok: true, shared: d.visibility === 'private' };
}

export async function setCollaborator(env: Env, user: SessionUser, id: string, targetId: unknown, body: Record<string, unknown>) {
  const d = await own(env.DB, id, user);
  const sets: string[] = [], vals: number[] = [];
  if (typeof body.canDownload === 'boolean') { sets.push('can_download = ?'); vals.push(body.canDownload ? 1 : 0); }
  if (typeof body.canContribute === 'boolean') { sets.push('can_contribute = ?'); vals.push(body.canContribute ? 1 : 0); }
  if (sets.length) await env.DB.prepare(`UPDATE demo_access SET ${sets.join(', ')} WHERE demo_id = ? AND user_id = ?`).bind(...vals, d.id, str(targetId, 60)).run();
  return { ok: true };
}

/**
 * Removes a collaborator (the owner), or leaves (the collaborator, with no target). From the next request they can
 * no longer see, hear or download anything here. What they already downloaded stays with them; their own
 * contributions stay in the Demo unless they delete them first.
 */
export async function removeCollaborator(env: Env, user: SessionUser, id: string, targetId: unknown) {
  const db = env.DB;
  const d = await getRow(db, id);
  if (!d) throw notFound();
  const who = user.id === d.owner_user_id ? str(targetId, 60) : user.id;
  if (user.id !== d.owner_user_id && targetId && targetId !== user.id) throw notFound();
  const r = await db.prepare('DELETE FROM demo_access WHERE demo_id = ? AND user_id = ?').bind(d.id, who).run();
  if (r.meta.changes) await audit(db, user.id, 'demo.access.revoke', { demo: d.id, from: who });
  return { ok: true };
}

// ---------- notes ----------

/** A note inside the project. The owner and collaborators only; on a public Demo that asks for Feedback, any member who can listen. */
export async function addNote(env: Env, user: SessionUser, id: string, bodyRaw: unknown, fileIdRaw: unknown, k?: unknown) {
  const db = env.DB;
  const { d, a } = await open(db, id, user, tokenIn(k));
  const feedback = a.role === 'listener' && parseNeeds(d.needs).includes('feedback');
  if (!a.note && !feedback) throw new HttpError(403, 'Notes are for the people working on this demo.');
  if (feedback) await mustBePublished(db, user, 'leaving feedback');
  const body = text(bodyRaw, L.noteMax);
  if (!body) throw new HttpError(400, 'Write something first.');
  await limit(db, `demo-note:${user.id}`, L.notesPerHour, 3_600_000);
  const got = fileIdRaw ? await fileOf(db, d, a, user, str(fileIdRaw, 40)) : null;
  await db.prepare('INSERT INTO demo_notes (id, demo_id, user_id, file_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(randomId(12), d.id, user.id, got?.f.id ?? null, body, now()).run();
  // One notification to whoever the note is for: the owner, or the contributor when the owner writes about their file.
  const to = a.role === 'owner' ? (got && got.f.user_id !== user.id ? got.f.user_id : null) : d.owner_user_id;
  if (to) await tell(env, to, 'demo_feedback', user.id, d);
  return { ok: true };
}

export async function deleteNote(env: Env, user: SessionUser, id: string, noteId: unknown) {
  const d = await getRow(env.DB, id);
  if (!d) throw notFound();
  await env.DB.prepare('DELETE FROM demo_notes WHERE id = ?1 AND demo_id = ?2 AND (user_id = ?3 OR ?3 = ?4)').bind(str(noteId, 40), d.id, user.id, d.owner_user_id).run();
  return { ok: true };
}

// ---------- finished: link to a Work ----------

/**
 * The record is out: the owner ties the Demo to one of their own Works. Nothing else happens. No credit, split,
 * ownership or verification is created; the page only reminds the owner who contributed here so they can add
 * credits in Works themselves, where each person confirms their own.
 */
export async function linkWork(env: Env, user: SessionUser, id: string, workId: unknown) {
  const db = env.DB;
  const d = await own(db, id, user);
  if (!workId) { await db.prepare('UPDATE demos SET work_id = NULL, finished_at = NULL, updated_at = ? WHERE id = ?').bind(now(), d.id).run(); return { ok: true }; }
  const w = await db.prepare('SELECT id FROM releases WHERE id = ? AND owner_user_id = ?').bind(str(workId, 40), user.id).first<{ id: string }>();
  if (!w) throw new HttpError(400, 'Choose one of your works.');
  await db.prepare('UPDATE demos SET work_id = ?, finished_at = ?, updated_at = ? WHERE id = ?').bind(w.id, now(), now(), d.id).run();
  return { ok: true };
}

// ---------- Sessions ----------

/**
 * Ties an ordinary Session to a Demo, right after the Session is made. Allowed for the owner, a collaborator, or
 * someone whose Session request the owner accepted. With `requestId` (the owner opening the Session they accepted),
 * that request is marked as having its Session. The Session keeps all of its own rules.
 */
export async function linkSession(env: Env, user: SessionUser, demoId: unknown, sessionId: string, requestId?: unknown) {
  const db = env.DB;
  const d = await getRow(db, str(demoId, 40));
  if (!d || d.status !== 'active') return { linked: false };
  const a = await accessOf(db, d, user);
  const accepted = await db.prepare("SELECT 1 AS x FROM demo_requests WHERE demo_id = ? AND user_id = ? AND kind = 'session' AND status = 'accepted'").bind(d.id, user.id).first();
  if (!(a.role === 'owner' || a.role === 'collab' || (a.role === 'listener' && accepted))) return { linked: false };
  const s = await db.prepare('SELECT id FROM open_sessions WHERE id = ? AND host_user_id = ?').bind(sessionId, user.id).first();
  if (!s) return { linked: false };
  await db.prepare('INSERT OR IGNORE INTO demo_sessions (session_id, demo_id, created_at) VALUES (?, ?, ?)').bind(sessionId, d.id, now()).run();
  if (requestId && a.role === 'owner') await db.prepare("UPDATE demo_requests SET session_id = ? WHERE id = ? AND demo_id = ? AND kind = 'session' AND status = 'accepted'").bind(sessionId, str(requestId, 40), d.id).run();
  return { linked: true };
}

/** For the new-Session page: the Demo's title, and (for the owner) the person whose accepted request this Session answers. Null when the viewer may not tie a Session to it. */
export async function sessionSeed(db: D1Database, user: SessionUser, demoId: string, requestId: string | null): Promise<{ id: string; title: string; closed: boolean; requestId: string | null; invite: { handle: string; name: string; photo: string | null } | null } | null> {
  const d = await getRow(db, demoId);
  if (!d || d.status !== 'active') return null;
  const a = await accessOf(db, d, user);
  if (a.role === 'none') return null;
  if (a.role === 'listener') {
    const ok = await db.prepare("SELECT 1 AS x FROM demo_requests WHERE demo_id = ? AND user_id = ? AND kind = 'session' AND status = 'accepted'").bind(d.id, user.id).first();
    if (!ok) return null;
  }
  let invite = null, rid: string | null = null;
  if (a.role === 'owner' && requestId) {
    const r = await db.prepare(`SELECT r.id, ${P_COLS} FROM demo_requests r ${P_JOIN('r.user_id')} WHERE r.id = ? AND r.demo_id = ? AND r.kind = 'session' AND r.status = 'accepted'`).bind(str(requestId, 40), d.id).first<PRow & { id: string }>();
    if (r?.p_handle) { rid = r.id; invite = { handle: r.p_handle, name: r.p_name ?? 'Opus member', photo: mediaUrl(r.p_photo) }; }
  } else if (a.role !== 'owner') {
    // Someone other than the owner opens it: the owner is the person to invite.
    const o = await db.prepare(`SELECT ${P_COLS} FROM users u ${P_JOIN('u.id')} WHERE u.id = ?`).bind(d.owner_user_id).first<PRow>();
    if (o?.p_handle) invite = { handle: o.p_handle, name: o.p_name ?? 'Opus member', photo: mediaUrl(o.p_photo) };
  }
  return { id: d.id, title: d.title, closed: d.visibility !== 'public', requestId: rid, invite };
}

/** The Demo a Session is for, when this viewer may know the Demo exists. For the Session page. */
export async function demoOfSession(db: D1Database, sessionId: string, user: SessionUser | null): Promise<{ id: string; href: string; title: string } | null> {
  if (!user || !(await demosReady(db))) return null;
  const d = await db.prepare('SELECT d.* FROM demo_sessions x JOIN demos d ON d.id = x.demo_id WHERE x.session_id = ?').bind(sessionId).first<Row>().catch(() => null);
  if (!d) return null;
  const a = await accessOf(db, d, user);
  return a.role === 'none' ? null : { id: d.id, href: demoPath({ id: d.id, title: d.title, handle: null }), title: d.title };
}

// ---------- reading ----------

function fileView(d: Row, a: DemoAccess, viewerId: string, f: FileRow & PRow, k?: string): DemoFile | null {
  const facts = { role: f.role, isCurrent: f.id === d.current_file_id, uploaderIsViewer: f.user_id === viewerId, downloadable: !!f.downloadable, review: f.review, status: f.status };
  if (!canSeeFile(a, facts)) return null;
  return {
    id: f.id, role: f.role, versionNo: f.version_no, kind: f.kind, label: f.label, note: f.note, ms: f.duration_ms ?? 0, bytes: f.bytes, peaks: parsePeaks(f.peaks), at: f.created_at,
    by: person(f.user_id, f), mine: f.user_id === viewerId, isCurrent: facts.isCurrent, downloadable: !!f.downloadable, canDownload: canDownloadFile(a, facts),
    review: f.review, reviewNote: f.review_note, src: fileSrc(d.id, f.id, a.role === 'listener' ? k : undefined),
  };
}

type CardRow = Row & PRow & { f_id: string | null; f_ms: number | null; f_peaks: string | null; f_no: number | null };
const CARD = `SELECT d.*, ${P_COLS}, f.id AS f_id, f.duration_ms AS f_ms, f.peaks AS f_peaks, f.version_no AS f_no
  FROM demos d ${P_JOIN('d.owner_user_id')} LEFT JOIN demo_files f ON f.id = d.current_file_id AND f.status = 'active'`;
/** Only for a viewer `demoAccess` lets listen: every caller of these has checked that. */
const linkOf = (r: Pick<Row, 'source' | 'link_url' | 'provider'>): DemoLink | null =>
  r.source === 'link' && r.link_url ? { url: r.link_url, provider: r.provider ?? 'link', name: listenName(r.provider, r.link_url), embed: canEmbed(r.provider) } : null;
const card = (r: CardRow, viewerId: string, k?: string | null): DemoCard => ({
  source: r.source === 'link' ? 'link' : 'upload', link: linkOf(r), art: artSrc(r.id, r.artwork_key, k),
  id: r.id, href: demoPath({ id: r.id, title: r.title, handle: r.p_handle }), title: r.title, context: r.context, needs: parseNeeds(r.needs), visibility: r.visibility, audience: audienceOf(r.visibility, r.audience), bpm: r.bpm, musicKey: r.music_key, genre: r.genre,
  kind: kindOf(r.kind), mood: r.mood ?? '', instrument: r.instrument ?? '',
  owner: person(r.owner_user_id, r), mine: r.owner_user_id === viewerId, updatedAt: r.updated_at, createdAt: r.created_at, finished: !!r.work_id,
  current: r.f_id ? { id: r.f_id, ms: r.f_ms ?? 0, peaks: parsePeaks(r.f_peaks), src: fileSrc(r.id, r.f_id), versionNo: r.f_no } : null,
});

/**
 * Public sounds by id, for a post that shares one (src/server/feed.ts). The same rule as `listPublicDemos`: public,
 * active, a confirmed owner with a published profile, nobody blocked either way. A sound that stops being public
 * simply stops coming back, so the post shows no attachment.
 */
export async function publicDemoCards(db: D1Database, viewer: SessionUser | null, ids: string[]): Promise<DemoCard[]> {
  const list = [...new Set(ids)].slice(0, 60);
  if (!list.length || !viewer?.emailVerified || !(await demosReady(db))) return [];
  const { results } = await db.prepare(`${CARD}
    WHERE d.visibility = 'public' AND d.status = 'active' AND pp.id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.blocker_id = ?1 AND k.blocked_id = d.owner_user_id) OR (k.blocker_id = d.owner_user_id AND k.blocked_id = ?1))
      AND d.id IN (${list.map((_, i) => '?' + (i + 2)).join(',')})`).bind(viewer.id, ...list).all<CardRow>();
  return results.map((r) => card(r, viewer.id));
}

export interface SoundFilter {
  kinds?: string[]; bpmMin?: number; bpmMax?: number; key?: string; genre?: string; mood?: string; instrument?: string;
  /** Only sounds that ask for people. */
  needs?: boolean; q?: string;
}
/**
 * Public Demos that are still open, newest activity first: the query Discover and profiles read.
 * Members only (a visitor gets nothing). Finished Demos and anyone blocked either way are left out.
 * `filter` (Sounds) only narrows: type, tempo, key, genre, mood, instrument, "asks for people", words.
 * `need` keeps one need; `ownerId` keeps one member's (the profile's "Working on").
 */
export async function listPublicDemos(db: D1Database, viewer: SessionUser | null, opts: { need?: string; ownerId?: string; max?: number; notMine?: boolean; filter?: SoundFilter } = {}): Promise<DemoCard[]> {
  if (!viewer?.emailVerified || !(await demosReady(db))) return [];
  const max = Math.min(60, Math.max(1, (opts.max ?? 30) | 0));
  const need = NEEDS.some(([k]) => k === opts.need) ? opts.need! : '';
  // Extra WHERE terms only ever narrow the one query above: visibility, status, confirmed owner and blocks are unchanged.
  const f = opts.filter ?? {}, extra: string[] = [], binds: unknown[] = [];
  const add = (sql: string, ...v: unknown[]) => { let i = binds.length; extra.push(sql.replace(/\?/g, () => '?' + (5 + i++))); binds.push(...v); };
  if (await soundsReady(db)) {
    const kinds = (f.kinds ?? []).filter(isKind);
    if (kinds.length) add(`d.kind IN (${kinds.map(() => '?').join(',')})`, ...kinds);
    if (f.mood && pickMood(f.mood)) add('d.mood = ?', pickMood(f.mood));
    if (f.instrument && pickInstrument(f.instrument)) add('d.instrument = ?', pickInstrument(f.instrument));
  }
  const lo = Number.isFinite(f.bpmMin) ? Math.round(f.bpmMin!) : null, hi = Number.isFinite(f.bpmMax) ? Math.round(f.bpmMax!) : null;
  if (lo != null) add('d.bpm >= ?', lo);
  if (hi != null) add('d.bpm <= ?', hi);
  const genre = line(f.genre, 40).toLowerCase().replace(/[%_]/g, '');
  if (genre) add("LOWER(d.genre) LIKE '%' || ? || '%'", genre);
  if (f.needs) extra.push("d.needs <> ''");
  // Words (the Sounds search bar): every word must be found somewhere in the sound: its name, description, genre,
  // mood, instrument, its type's name, or the name of who made it.
  const typedOn = await soundsReady(db);
  for (const w of line(f.q, 60).toLowerCase().replace(/[%_]/g, '').split(' ').filter(Boolean).slice(0, 6)) {
    const cols = ['d.title', 'd.context', 'd.genre', 'pp.display_name', ...(typedOn ? ['d.mood', 'd.instrument'] : [])];
    const kinds = typedOn && w.length > 2 ? SOUND_KINDS.filter((k) => (k.key + ' ' + k.label + ' ' + k.plural).toLowerCase().includes(w)).map((k) => k.key) : [];
    add('(' + cols.map((c) => `LOWER(COALESCE(${c}, '')) LIKE '%' || ? || '%'`).join(' OR ') + (kinds.length ? ` OR d.kind IN (${kinds.map(() => '?').join(',')})` : '') + ')', ...cols.map(() => w), ...kinds);
  }
  const wantKey = f.key && normKey(f.key) ? normKey(f.key) : '';
  // A key is free text in old rows, so it is compared in code (by its sound) over a bounded, newest-first set.
  const take = wantKey ? 300 : max;
  const { results } = await db.prepare(`${CARD}
    WHERE d.visibility = 'public' AND d.status = 'active' AND d.work_id IS NULL AND pp.id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.blocker_id = ?1 AND k.blocked_id = d.owner_user_id) OR (k.blocker_id = d.owner_user_id AND k.blocked_id = ?1))
      AND (?2 = '' OR (',' || d.needs || ',') LIKE '%,' || ?2 || ',%')
      AND (?3 = '' OR d.owner_user_id = ?3) AND (?4 = 0 OR d.owner_user_id <> ?1)${extra.map((e) => ' AND ' + e).join('')}
    ORDER BY d.updated_at DESC LIMIT ${take}`).bind(viewer.id, need, opts.ownerId ?? '', opts.notMine ? 1 : 0, ...binds).all<CardRow>();
  const rows = wantKey ? results.filter((r) => sameKey(r.music_key, wantKey)).slice(0, max) : results;
  return rows.map((r) => card(r, viewer.id));
}

export interface ProfileDemo {
  id: string; title: string; context: string; needs: string[]; seeking: boolean; audience: Audience; kind: SoundKind;
  ms: number; peaks: number[] | null;
  /** The Worker's address for the current version, e.g. /api/demos/<id>/files/<fileId>. Nobody gets a token here: a private link is never listed. */
  src: string;
  /** This viewer would be given the file (canDownloadFile): the button is never drawn for someone the server would refuse. */
  downloadable: boolean; updatedAt: number;
  bpm: number | null; musicKey: string; genre: string;
  /** The canonical address, the artwork (or null) and, for a link Demo, where it plays. */
  href: string; art: string | null; link: DemoLink | null;
  collaborators: { handle: string; name: string; photo: string | null }[];
  finished: boolean;
}

/**
 * The Demos on one member's profile. The owner sees every active Demo that has a current version, with its audience.
 * Anyone else sees only what `demoAccess` lets them hear AND that is public, or connections-only for a connection, or
 * where they are a collaborator. A Demo reached by a private link is never listed, and a private one never is.
 * Blocked either way, a visitor and an unconfirmed member get an empty list.
 */
export async function profileDemos(db: D1Database, ownerUserId: string, viewer: SessionUser | null): Promise<ProfileDemo[]> {
  if (!viewer || !(await demosReady(db))) return [];
  const isOwner = viewer.id === ownerUserId;
  if (!isOwner && (!viewer.emailVerified || (await isBlockedEitherWay(db, viewer.id, ownerUserId)))) return [];
  const cols = await hasAudienceColumns(db);
  const post = await hasPostColumns(db);
  const { results } = await db.prepare(`SELECT d.*, f.duration_ms AS f_ms, f.peaks AS f_peaks, f.downloadable AS f_dl, f.id AS f_id,
        (SELECT handle FROM profiles WHERE owner_user_id = d.owner_user_id AND kind = 'musician' AND status = 'published') AS p_handle
      FROM demos d LEFT JOIN demo_files f ON f.id = d.current_file_id AND f.status = 'active'
      WHERE d.owner_user_id = ? AND d.status = 'active' AND (f.id IS NOT NULL ${post ? "OR (d.source = 'link' AND d.link_url IS NOT NULL)" : ''}) ORDER BY d.updated_at DESC LIMIT 60`)
    .bind(ownerUserId).all<Row & { f_ms: number | null; f_peaks: string | null; f_dl: number; f_id: string | null; p_handle: string | null }>();
  if (!results.length) return [];
  let mineAccess = new Map<string, { canDownload: boolean; canContribute: boolean }>();
  let connected = false;
  if (!isOwner) {
    const ids = results.map((r) => r.id);
    const [acc, conn] = await Promise.all([
      db.prepare(`SELECT demo_id, can_download, can_contribute FROM demo_access WHERE user_id = ? AND demo_id IN (${ids.map(() => '?').join(',')})`).bind(viewer.id, ...ids)
        .all<{ demo_id: string; can_download: number; can_contribute: number }>(),
      cols ? areConnected(db, viewer.id, ownerUserId) : Promise.resolve(false),
    ]);
    mineAccess = new Map(acc.results.map((r) => [r.demo_id, { canDownload: !!r.can_download, canContribute: !!r.can_contribute }]));
    connected = conn;
  }
  const shown = results.filter((r) => {
    if (isOwner) return true;
    const audience = audienceOf(r.visibility, r.audience);
    const a = demoAccess({ visibility: r.visibility, status: r.status, isOwner: false, member: true, blocked: false, access: mineAccess.get(r.id) ?? null,
      audience: r.audience === 'connections' ? 'connections' : r.audience === 'link' ? 'link' : '', isConnection: connected, hasLink: false });
    if (!a.listen) return false;
    return a.role === 'collab' || audience === 'public' || (audience === 'connections' && connected);
  }).slice(0, 60);
  if (!shown.length) return [];

  const people = new Map<string, ProfileDemo['collaborators']>();
  const ids = shown.map((r) => r.id);
  const { results: rows } = await db.prepare(`SELECT x.demo_id, ${P_COLS} FROM demo_access x ${P_JOIN('x.user_id')} WHERE x.demo_id IN (${ids.map(() => '?').join(',')}) AND pp.id IS NOT NULL ORDER BY x.created_at`)
    .bind(...ids).all<PRow & { demo_id: string }>();
  for (const r of rows) {
    const list = people.get(r.demo_id) ?? [];
    if (list.length < 4 && r.p_handle) list.push({ handle: r.p_handle, name: r.p_name ?? 'Opus member', photo: mediaUrl(r.p_photo) });
    people.set(r.demo_id, list);
  }
  return shown.map((r) => {
    const needs = parseNeeds(r.needs), finished = !!r.work_id;
    return {
      id: r.id, title: r.title, context: r.context, needs: needs.map(needLabel), seeking: needs.length > 0 && !finished,
      audience: audienceOf(r.visibility, r.audience), kind: kindOf(r.kind), ms: r.f_ms ?? 0, peaks: parsePeaks(r.f_peaks), src: r.f_id ? fileSrc(r.id, r.f_id) : '',
      href: demoPath({ id: r.id, title: r.title, handle: r.p_handle }), art: artSrc(r.id, r.artwork_key), link: linkOf(r),
      downloadable: !!r.f_id && (isOwner || (!!r.f_dl && !!mineAccess.get(r.id)?.canDownload && r.visibility !== 'private')), updatedAt: r.updated_at,
      bpm: r.bpm ?? null, musicKey: r.music_key ?? '', genre: r.genre ?? '',
      collaborators: isOwner || mineAccess.has(r.id) ? people.get(r.id) ?? [] : [], finished,
    };
  });
}

/** The member's own Demos and the ones shared with them, with what is waiting on them. */
export async function listMyDemos(db: D1Database, user: SessionUser): Promise<{ mine: (DemoCard & { waiting: number; files: number })[]; shared: DemoCard[]; asked: (DemoCard & { request: 'pending' | 'accepted' | 'declined'; ask: 'contribute' | 'session' })[]; usage: { used: number; max: number } }> {
  if (!(await demosReady(db))) return { mine: [], shared: [], asked: [], usage: { used: 0, max: L.accountBytes } };
  const [mine, shared, asked, use] = await Promise.all([
    db.prepare(`${CARD.replace('f.version_no AS f_no', `f.version_no AS f_no,
        (SELECT COUNT(*) FROM demo_requests q WHERE q.demo_id = d.id AND q.status = 'pending') + (SELECT COUNT(*) FROM demo_files c WHERE c.demo_id = d.id AND c.role = 'contribution' AND c.review = 'new' AND c.status = 'active') AS waiting,
        (SELECT COUNT(*) FROM demo_files c WHERE c.demo_id = d.id AND c.status = 'active') AS files`)}
      WHERE d.owner_user_id = ? AND d.status <> 'pending' ORDER BY d.updated_at DESC LIMIT 200`).bind(user.id).all<CardRow & { waiting: number; files: number }>(),
    db.prepare(`${CARD} JOIN demo_access x ON x.demo_id = d.id AND x.user_id = ?1
      WHERE d.status = 'active' AND d.visibility <> 'private'
        AND NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.blocker_id = ?1 AND k.blocked_id = d.owner_user_id) OR (k.blocker_id = d.owner_user_id AND k.blocked_id = ?1))
      ORDER BY d.updated_at DESC LIMIT 100`).bind(user.id).all<CardRow>(),
    // What they asked for and is still worth showing: pending, or answered in the last two weeks. Public Demos only (the title of a Demo gone private is not shown).
    db.prepare(`${CARD.replace('f.version_no AS f_no', 'f.version_no AS f_no, q.status AS q_status, q.kind AS q_kind')} JOIN demo_requests q ON q.demo_id = d.id AND q.user_id = ?1
      WHERE d.status = 'active' AND d.visibility = 'public' AND (q.status = 'pending' OR (q.status IN ('accepted', 'declined') AND q.kind = 'session' AND q.session_id IS NULL AND q.answered_at > ?2))
        AND NOT EXISTS (SELECT 1 FROM demo_access x WHERE x.demo_id = d.id AND x.user_id = ?1)
      ORDER BY q.created_at DESC LIMIT 30`).bind(user.id, now() - 14 * 86_400_000).all<CardRow & { q_status: 'pending' | 'accepted' | 'declined'; q_kind: 'contribute' | 'session' }>(),
    usage(db, user.id),
  ]);
  return {
    mine: mine.results.map((r) => ({ ...card(r, user.id), waiting: r.waiting, files: r.files })),
    // demoAccess gives an unconfirmed account nothing, so its Shared list is empty too (no title, artwork or link address).
    shared: user.emailVerified ? shared.results.map((r) => card(r, user.id)) : [],
    asked: asked.results.map((r) => ({ ...card(r, user.id), request: r.q_status, ask: r.q_kind })),
    usage: use,
  };
}

/** How many things are waiting on this member across their Demos (requests and unreviewed contributions). A real count. */
export async function demoWaiting(db: D1Database, userId: string): Promise<number> {
  if (!(await demosReady(db))) return 0;
  const r = await db.prepare(`SELECT
      (SELECT COUNT(*) FROM demo_requests q JOIN demos d ON d.id = q.demo_id WHERE d.owner_user_id = ?1 AND d.status = 'active' AND q.status = 'pending') +
      (SELECT COUNT(*) FROM demo_files c JOIN demos d ON d.id = c.demo_id WHERE d.owner_user_id = ?1 AND d.status = 'active' AND c.role = 'contribution' AND c.review = 'new' AND c.status = 'active') AS n`).bind(userId).first<{ n: number }>().catch(() => null);
  return r?.n ?? 0;
}

export interface DemoPage {
  demo: DemoCard & { status: Row['status'] };
  access: DemoAccess;
  versions: DemoFile[]; files: DemoFile[]; contributions: DemoFile[];
  collaborators: DemoCollaborator[];
  /** Owner: everyone waiting. Others: their own requests. */
  requests: DemoRequest[];
  notes: DemoNote[];
  sessions: DemoSessionRow[];
  work: { id: string; title: string; href: string } | null;
  /** May the viewer leave feedback although they are not a collaborator? */
  feedbackOpen: boolean;
  /** Migration 0046 is on this database: Connections only and Private link can be chosen. */
  audienceOn: boolean;
  /** Owner only: the private link's token (null when the audience is not Private link). */
  linkToken: string | null;
  /** The token this viewer arrived with, when it opened the Demo for them. */
  k: string | null;
  /** Migration 0047: links, artwork and Save exist here. */
  postOn: boolean;
  /** Sounds (0048): the type, mood and instrument exist here. */
  soundsOn: boolean;
  saved: boolean;
}

/** Everything one viewer may see of one Demo, or null (which the page turns into the site's 404). */
export async function getDemoPage(db: D1Database, id: string, user: SessionUser | null, k?: string): Promise<DemoPage | null> {
  const d = await getRow(db, id);
  if (!d || !user) return null;
  const a = await accessOf(db, d, user, k);
  if (a.role === 'none' || (d.status === 'pending' && a.role !== 'owner')) return null;
  const inside = a.role === 'owner' || a.role === 'collab';
  const head = await db.prepare(`${CARD} WHERE d.id = ?`).bind(d.id).first<CardRow>();
  if (!head) return null;

  const { results: fileRows } = await db.prepare(`SELECT f.*, ${P_COLS} FROM demo_files f ${P_JOIN('f.user_id')} WHERE f.demo_id = ? AND f.status = 'active' ORDER BY f.created_at DESC LIMIT 100`).bind(d.id).all<FileRow & PRow>();
  const all = fileRows.map((f) => fileView(d, a, user.id, f, k)).filter((f): f is DemoFile => !!f);

  const collaborators = inside
    ? (await db.prepare(`SELECT x.user_id, x.can_download, x.can_contribute, x.created_at, ${P_COLS} FROM demo_access x ${P_JOIN('x.user_id')} WHERE x.demo_id = ? ORDER BY x.created_at`).bind(d.id)
        .all<PRow & { user_id: string; can_download: number; can_contribute: number; created_at: number }>()).results
        .map((r) => ({ ...person(r.user_id, r), canDownload: !!r.can_download, canContribute: !!r.can_contribute, since: r.created_at }))
    : [];

  const reqs = (await db.prepare(`SELECT r.id, r.user_id, r.kind, r.note, r.status, r.created_at, r.session_id, ${P_COLS} FROM demo_requests r ${P_JOIN('r.user_id')}
      WHERE r.demo_id = ?1 AND (${a.role === 'owner' ? "r.status = 'pending' OR (r.status = 'accepted' AND r.kind = 'session' AND r.session_id IS NULL)" : "r.user_id = ?2 AND r.status IN ('pending', 'accepted', 'declined')"})
      ORDER BY r.created_at DESC LIMIT 50`).bind(...(a.role === 'owner' ? [d.id] : [d.id, user.id]))
    .all<PRow & { id: string; user_id: string; kind: 'contribute' | 'session'; note: string; status: DemoRequest['status']; created_at: number; session_id: string | null }>()).results
    // A request from someone who has since unpublished or been blocked is not offered to the owner.
    .filter((r) => a.role !== 'owner' || r.p_handle)
    .map((r) => ({ id: r.id, kind: r.kind, note: r.note, status: r.status, at: r.created_at, sessionId: r.session_id, by: person(r.user_id, r) }));

  // Notes: the people inside see all of them; a listener who left feedback sees only their own.
  const notes = (inside || a.role === 'listener')
    ? (await db.prepare(`SELECT n.id, n.user_id, n.file_id, n.body, n.created_at, ${P_COLS} FROM demo_notes n ${P_JOIN('n.user_id')} WHERE n.demo_id = ?1 ${inside ? '' : 'AND n.user_id = ?2'} ORDER BY n.created_at ASC LIMIT 200`)
        .bind(...(inside ? [d.id] : [d.id, user.id])).all<PRow & { id: string; user_id: string; file_id: string | null; body: string; created_at: number }>()).results
        .map((n) => ({ id: n.id, body: n.body, at: n.created_at, fileId: n.file_id, by: person(n.user_id, n), mine: n.user_id === user.id }))
    : [];

  // Sessions held for this Demo. Only the people inside see them, and an invite-only Session only if they are part of it.
  const t = now();
  const sessions = inside
    ? (await db.prepare(`SELECT s.id, s.title, s.start_at, s.end_at, s.status, hp.display_name AS host FROM demo_sessions x JOIN open_sessions s ON s.id = x.session_id
        LEFT JOIN profiles hp ON hp.owner_user_id = s.host_user_id AND hp.kind = 'musician'
        WHERE x.demo_id = ?1 AND (COALESCE(s.visibility, 'public') = 'public' OR s.host_user_id = ?2
          OR EXISTS (SELECT 1 FROM open_session_joins j WHERE j.session_id = s.id AND j.user_id = ?2 AND j.status = 'accepted')
          OR EXISTS (SELECT 1 FROM open_session_invites i WHERE i.session_id = s.id AND i.user_id = ?2))
        ORDER BY s.start_at DESC LIMIT 20`).bind(d.id, user.id)
        .all<{ id: string; title: string; start_at: number; end_at: number | null; status: string; host: string | null }>().catch(() => ({ results: [] as { id: string; title: string; start_at: number; end_at: number | null; status: string; host: string | null }[] }))).results
        .map((s) => { const end = s.end_at ?? s.start_at + 4 * 3_600_000; return { id: s.id, href: '/sessions/' + s.id, title: s.title, when: s.start_at, host: s.host ?? 'Opus member',
          state: s.status === 'canceled' ? 'canceled' as const : end < t ? 'past' as const : s.start_at <= t ? 'live' as const : 'upcoming' as const }; })
    : [];

  const work = d.work_id ? await db.prepare("SELECT id, title, status FROM releases WHERE id = ?").bind(d.work_id).first<{ id: string; title: string; status: string }>() : null;

  return {
    demo: { ...card(head, user.id, a.role === 'listener' && d.audience === 'link' ? tokenIn(k) : null), status: d.status, current: all.find((f) => f.isCurrent) ?? null },
    postOn: await hasPostColumns(db),
    soundsOn: await soundsReady(db),
    saved: a.role !== 'owner' && (await isSaved(db, user.id, d.id)),
    access: a,
    versions: all.filter((f) => f.role === 'version').sort((x, y) => (y.versionNo ?? 0) - (x.versionNo ?? 0)),
    files: all.filter((f) => f.role === 'file'),
    contributions: all.filter((f) => f.role === 'contribution'),
    collaborators, requests: reqs, notes, sessions,
    work: work && (work.status === 'published' || a.role === 'owner') ? { id: work.id, title: work.title, href: '/r/' + work.id } : null,
    feedbackOpen: a.role === 'listener' && parseNeeds(d.needs).includes('feedback'),
    audienceOn: await hasAudienceColumns(db),
    linkToken: a.role === 'owner' && d.visibility === 'shared' && d.audience === 'link' ? d.link_token ?? null : null,
    k: a.role === 'listener' && d.audience === 'link' ? tokenIn(k) : null,
  };
}

// ---------- notifications ----------

/** One notification through the shared system (src/server/notify.ts). Never lets a failure there break the action. */
async function tell(env: Env, to: string, kind: string, actorId: string, d: Pick<Row, 'id' | 'title'>, mail = false) {
  if (to === actorId) return;
  await notify(env, to, kind, actorId, d.id, { title: d.title, href: demoPath({ id: d.id, title: d.title, handle: null }) }, { mail }).catch((e) => console.error('demo notify', e));
}

// ---------- artwork ----------

/**
 * The owner sets the square artwork: a JPEG the browser has already cropped, shrunk and re-encoded (which drops
 * every tag, GPS included); the server strips metadata again and checks it is a JPEG. Private in R2 beside the audio.
 */
export async function uploadArt(env: Env, user: SessionUser, id: string, request: Request) {
  const db = env.DB;
  if (!(await hasPostColumns(db))) throw new HttpError(409, 'Artwork isn’t available here yet.');
  const d = await own(db, id, user);
  const type = (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (type !== 'image/jpeg') throw new HttpError(415, 'Use a JPEG or PNG image.');
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > ART_MAX_BYTES) throw new HttpError(413, 'That image is too large.');
  const raw = new Uint8Array(await request.arrayBuffer());
  if (!raw.length || raw.length > ART_MAX_BYTES) throw new HttpError(raw.length ? 413 : 400, raw.length ? 'That image is too large.' : 'That image looks empty.');
  if (!(raw[0] === 0xff && raw[1] === 0xd8)) throw new HttpError(415, 'That doesn’t look like an image.');
  let clean: Uint8Array;
  try { clean = stripJpeg(raw); } catch (e) { if (e instanceof ImageFileError) throw new HttpError(400, 'That image couldn’t be read.'); throw e; }
  await limit(db, `demo-art:${user.id}`, L.uploadsPerDay, 86_400_000);
  const key = `demo/${d.id}/art-${randomId(9)}.jpg`;
  await env.MEDIA.put(key, clean, { httpMetadata: { contentType: 'image/jpeg' } });
  await db.prepare('UPDATE demos SET artwork_key = ?, updated_at = ? WHERE id = ?').bind(key, now(), d.id).run();
  if (d.artwork_key) await env.MEDIA.delete(d.artwork_key).catch(() => undefined);
  return { ok: true, art: artSrc(d.id, key) };
}

export async function deleteArt(env: Env, user: SessionUser, id: string) {
  if (!(await hasPostColumns(env.DB))) return { ok: true };
  const d = await own(env.DB, id, user);
  if (d.artwork_key) { await env.MEDIA.delete(d.artwork_key).catch(() => undefined); await env.DB.prepare('UPDATE demos SET artwork_key = NULL WHERE id = ?').bind(d.id).run(); }
  return { ok: true };
}

/** The artwork, to whoever may listen (the same rule, read fresh on every request). Anyone else: the same 404 as no Demo. */
export async function serveArt(env: Env, user: SessionUser | null, id: string, request: Request): Promise<Response> {
  const deny = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  if (!user || !(await hasPostColumns(env.DB))) return deny();
  const d = await getRow(env.DB, id);
  if (!d || !d.artwork_key) return deny();
  const a = await accessOf(env.DB, d, user, new URL(request.url).searchParams.get('k') ?? undefined);
  if (!a.listen || (d.status === 'pending' && a.role !== 'owner')) return deny();
  const obj = await env.MEDIA.get(d.artwork_key);
  if (!obj) return deny();
  return new Response(obj.body as unknown as ReadableStream, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
}

// ---------- save ----------

/** Save a Demo the member may hear; private to them, never counted. A private-link save keeps the token they used. */
export async function saveDemo(env: Env, user: SessionUser, id: string, on: boolean, k?: unknown) {
  const db = env.DB;
  if (!(await hasPostColumns(db))) throw new HttpError(409, 'Saving isn’t available here yet.');
  if (!on) { await db.prepare('DELETE FROM demo_saves WHERE user_id = ? AND demo_id = ?').bind(user.id, str(id, 40)).run(); return { ok: true, saved: false }; }
  const { d, a } = await open(db, id, user, tokenIn(k));
  if (a.role === 'owner') throw new HttpError(400, 'This is your demo.');
  if (!a.listen || d.status !== 'active') throw notFound();
  const viaLink = d.visibility === 'shared' && d.audience === 'link' && a.role === 'listener';
  await db.prepare('INSERT INTO demo_saves (user_id, demo_id, k, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, demo_id) DO UPDATE SET k = excluded.k')
    .bind(user.id, d.id, viaLink ? tokenIn(k) : null, now()).run();
  return { ok: true, saved: true };
}

export async function isSaved(db: D1Database, userId: string, demoId: string): Promise<boolean> {
  if (!(await hasPostColumns(db))) return false;
  return !!(await db.prepare('SELECT 1 AS x FROM demo_saves WHERE user_id = ? AND demo_id = ?').bind(userId, demoId).first());
}

/** The member's saved Demos that they may still hear. One they lost access to is left out silently (and its row stays harmless). */
export async function listSaved(db: D1Database, user: SessionUser): Promise<DemoCard[]> {
  if (!(await demosReady(db)) || !(await hasPostColumns(db))) return [];
  const { results } = await db.prepare(`${CARD.replace('f.version_no AS f_no', 'f.version_no AS f_no, s.k AS s_k')} JOIN demo_saves s ON s.demo_id = d.id AND s.user_id = ?
      WHERE d.status = 'active' ORDER BY s.created_at DESC LIMIT 100`).bind(user.id).all<CardRow & { s_k: string | null }>();
  const out: DemoCard[] = [];
  for (const r of results) {
    const a = await accessOf(db, r, user, r.s_k ?? undefined);
    if (!a.listen || a.role === 'owner') continue;
    const k = a.role === 'listener' && r.audience === 'link' ? r.s_k : null;
    const c = card(r, user.id, k);
    if (k && c.current) c.current.src = fileSrc(r.id, c.current.id, k);
    out.push({ ...c, href: demoPath({ id: r.id, title: r.title, handle: r.p_handle }, k) });
  }
  return out;
}

// ---------- the permanent address ----------

/**
 * The Demo a /<handle>/demos/<slug> address names, by the short id at its end alone (the words and the handle are
 * not trusted). Null when nothing matches, or when two old Demos share the short id and the words don't tell them
 * apart. The caller still decides access; a null and a "not for you" must look the same.
 */
export async function resolveSlug(db: D1Database, slug: string): Promise<string | null> {
  if (!(await demosReady(db))) return null;
  const { exact, prefix } = slugCandidates(slug);
  if (!exact.length && !prefix) return null;
  const parts: string[] = [], vals: string[] = [];
  if (exact.length) { parts.push(`id IN (${exact.map(() => '?').join(',')})`); vals.push(...exact); }
  if (prefix) { parts.push('(id >= ? AND id < ?)'); vals.push(prefix, prefix + '~'); }
  const { results } = await db.prepare(`SELECT id, title FROM demos WHERE ${parts.join(' OR ')} LIMIT 20`).bind(...vals).all<{ id: string; title: string }>();
  const hits = results.filter((r) => slugOwns(slug, r.id));
  if (hits.length === 1) return hits[0]!.id;
  const byWords = hits.filter((r) => titleSlug(r.title) === slugWords(slug, r.id));
  return byWords.length === 1 ? byWords[0]!.id : null;
}

/** The canonical path for a Demo this viewer may open (never call it for one they may not: it names the title). */
export async function canonicalPath(db: D1Database, id: string, k?: string | null): Promise<string | null> {
  const d = await getRow(db, id);
  if (!d) return null;
  const handle = await publishedHandle(db, d.owner_user_id);
  if (!handle) return null;
  // An old Demo whose short id another shares keeps its full id in the address, so the address stays unambiguous.
  const p = shortId(d.id);
  const many = d.id.length > SHORT_ID && ((await db.prepare('SELECT COUNT(*) AS n FROM (SELECT 1 FROM demos WHERE id >= ? AND id < ? LIMIT 2)').bind(p, p + '~').first<{ n: number }>())?.n ?? 0) > 1;
  if (many) return null;
  return demoPath({ id: d.id, title: d.title, handle }, k);
}

/**
 * For a session request "About" a Demo: the Demo, when this member may hear it (and, with `ownerId`, it belongs to
 * that member). Null otherwise; a reference never grants access to anything.
 */
export async function demoForRequest(db: D1Database, user: SessionUser, id: string, ownerId?: string): Promise<{ id: string; title: string; href: string } | null> {
  const d = await getRow(db, id);
  if (!d || d.status !== 'active' || (ownerId && d.owner_user_id !== ownerId)) return null;
  const a = await accessOf(db, d, user);
  if (!a.listen) return null;
  return { id: d.id, title: d.title, href: demoPath({ id: d.id, title: d.title, handle: await publishedHandle(db, d.owner_user_id) }) };
}

/**
 * Sounds someone was sent a link to, for this viewer only (Messages). Each is read through the one access rule, with
 * the private-link token the link carried if it had one: a link in a message never opens a sound to anybody.
 */
export async function heardCards(db: D1Database, viewer: SessionUser, want: { id: string; k?: string }[]): Promise<Map<string, DemoCard>> {
  const out = new Map<string, DemoCard>();
  if (!(await demosReady(db))) return out;
  await Promise.all(want.slice(0, 30).map(async ({ id, k }) => {
    const d = await getRow(db, id);
    if (!d || d.status !== 'active' || !(await accessOf(db, d, viewer, k)).listen) return;
    const r = await db.prepare(`${CARD} WHERE d.id = ?`).bind(id).first<CardRow>();
    if (r) { const c = card(r, viewer.id, k); if (k && c.current) c.current.src = fileSrc(id, c.current.id, k); out.set(id, c); }
  }));
  return out;
}

/** My own finished uploads, newest first, and whether this other member may already hear each one. */
export async function soundsToSend(db: D1Database, me: SessionUser, otherId: string | null): Promise<{ card: DemoCard; heard: boolean }[]> {
  if (!(await demosReady(db))) return [];
  const { results } = await db.prepare(`${CARD} WHERE d.owner_user_id = ? AND d.status = 'active' AND d.current_file_id IS NOT NULL ORDER BY d.updated_at DESC LIMIT 40`).bind(me.id).all<CardRow>();
  const them = otherId ? { ...me, id: otherId, role: 'member' as const, emailVerified: true } : null;
  return Promise.all(results.map(async (r) => ({ card: card(r, me.id), heard: them ? (await accessOf(db, r, them)).listen : r.visibility === 'public' })));
}
