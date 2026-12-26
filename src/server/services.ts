/**
 * Professional Services, paid opportunities and projects on the server (Bogo 2026-12-12).
 *
 * Rules enforced here on every request, never in a page:
 * - Offering, asking and proposing need a confirmed email and a published profile. Blocks hold both ways.
 * - A project is private to its two people. Anyone else, admins included, gets the same 404 as a missing one;
 *   an admin sees a project only while it is `disputed`.
 * - Every step goes through `nextStatus` (src/lib/services.ts) and is written with a guard on the status it was
 *   read at, so two taps or two people cannot both win. Every step is recorded in `project_events`.
 * - Money: prices are whole cents, checked against limits on the server. The amount a payment reports must equal
 *   the agreed price before a project is marked paid. Payment state only changes on the payment provider's own
 *   signed message (or the labelled test page when the mock adapter is on), never on a browser's word.
 * - Files and conversation are not rebuilt: a project links a Demo as its workroom and uses Messages.
 * - Paid work is never created by asking for a Session or contributing to a Demo.
 * Safe before migration 0045 reaches a database (`servicesReady`).
 */
import { SERVICES_ENABLED } from '@/lib/features';
import { CATEGORIES, SERVICE_LIMITS as L, FINAL, STATUS_LABEL, categoryLabel, isCategory, isMode, nextStatus, parseMoney, platformFee,
  type Action, type CategoryKey, type PriceKind, type ProjectFacts, type ProjectStatus, type Role, type WorkMode } from '@/lib/services';
import { HttpError, audit, now, randomId, str } from './util';
import { limit } from './ratelimit';
import { mediaUrl } from './profiles';
import { isBlockedEitherWay } from './connections';
import { notify } from './notify';
import { demosReady, inviteCollaborator } from './demos';
import { feeBps, feeMinCents, payAdapter, PayError, type PayAdapter } from './pay';
import type { SessionUser } from './session';

/** The version of the service terms both people accept with a proposal. Draft until a lawyer has read them. */
export const TERMS_VERSION = 'draft-2026-12-12';

/** On everywhere except production, where it also needs SERVICES_LIVE=1 (set only with Bogo's OK). */
export const servicesOn = (env: Env) => SERVICES_ENABLED && (env.SITE_ENV !== 'production' || env.SERVICES_LIVE === '1');
let ready: Promise<boolean> | null = null;
export function servicesReady(env: Env): Promise<boolean> {
  if (!servicesOn(env)) return Promise.resolve(false);
  ready ??= env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pay_events'").first().then((r) => !!r).catch(() => false);
  return ready.then((ok) => { if (!ok) ready = null; return ok; });
}
const gone = () => new HttpError(404, 'That isn’t here.');
async function mustBeReady(env: Env) { if (!(await servicesReady(env))) throw gone(); }

// ---------- shapes ----------

export interface SvcPerson { userId: string; name: string; handle: string | null; photo: string | null; kind: 'musician' | 'studio' }
export interface Service {
  id: string; title: string; category: CategoryKey; description: string; deliverables: string; priceKind: PriceKind; priceCents: number | null; currency: string;
  turnaroundDays: number | null; revisions: number; mode: WorkMode; terms: string; status: 'active' | 'paused' | 'removed'; exampleWorkId: string | null;
  example: { id: string; title: string; cover: string | null } | null; by: SvcPerson; updatedAt: number;
}
export interface Opportunity {
  id: string; title: string; category: CategoryKey; description: string; budgetMin: number | null; budgetMax: number | null; currency: string; mode: WorkMode; neededBy: string;
  demoId: string | null; status: 'open' | 'filled' | 'closed' | 'removed'; by: SvcPerson; at: number; proposals?: number; mine?: boolean;
}
export interface ProjectEvent { action: string; from: string; to: string; note: string; at: number; by: 'client' | 'provider' | 'opus' }
export interface Project {
  id: string; origin: 'service' | 'opportunity'; serviceId: string | null; opportunityId: string | null; title: string; brief: string; scope: string;
  priceCents: number | null; currency: string; turnaroundDays: number | null; revisions: number; revisionsUsed: number; mode: string; status: ProjectStatus; statusLabel: string;
  demoId: string | null; payState: string; payProvider: string; feeCents: number; client: SvcPerson; provider: SvcPerson; role: Role | 'admin'; other: SvcPerson;
  createdAt: number; updatedAt: number; facts: ProjectFacts;
}

interface PCols { p_name: string | null; p_handle: string | null; p_photo: string | null }
const personOf = (userId: string, r: PCols, kind: 'musician' | 'studio' = 'musician'): SvcPerson => ({ userId, name: r.p_name ?? 'Opus member', handle: r.p_handle, photo: mediaUrl(r.p_photo), kind });
const line = (v: unknown, n: number) => str(v, n * 2).replace(/\s+/g, ' ').trim().slice(0, n);
const text = (v: unknown, n: number) => str(v, n * 2).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const int = (v: unknown, min: number, max: number): number | null => { const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,4}$/.test(v.trim()) ? Number(v) : NaN; return Number.isInteger(n) && n >= min && n <= max ? n : null; };

async function myMusician(db: D1Database, userId: string) {
  return db.prepare("SELECT id, handle, display_name, photo_key, status FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(userId).first<{ id: string; handle: string; display_name: string; photo_key: string | null; status: string }>();
}
/** A confirmed email and a published profile: the bar for offering, asking and proposing. */
async function mustBePublished(db: D1Database, user: SessionUser, doing: string) {
  if (!user.emailVerified) throw new HttpError(403, 'Confirm your email before ' + doing + '.');
  const p = await myMusician(db, user.id);
  if (!p || p.status !== 'published') throw new HttpError(403, 'Publish your profile before ' + doing + ', so people can see who you are.');
  return p;
}
async function userPerson(db: D1Database, userId: string): Promise<SvcPerson> {
  const r = await db.prepare("SELECT display_name AS p_name, handle AS p_handle, photo_key AS p_photo FROM profiles WHERE owner_user_id = ? AND kind = 'musician' AND status = 'published'").bind(userId).first<PCols>();
  return personOf(userId, r ?? { p_name: null, p_handle: null, p_photo: null });
}
function priceIn(v: unknown, field: string): number {
  const c = parseMoney(v);
  if (c === null) throw new HttpError(400, 'Enter a price like 150.', field);
  if (c < L.minCents) throw new HttpError(400, 'The smallest price is $' + L.minCents / 100 + '.', field);
  if (c > L.maxCents) throw new HttpError(400, 'The largest price is $' + (L.maxCents / 100).toLocaleString('en-US') + '.', field);
  return c;
}

// ---------- services ----------

const SVC_SELECT = `SELECT s.*, p.display_name AS p_name, p.handle AS p_handle, p.photo_key AS p_photo, p.kind AS p_kind, p.status AS p_status,
    r.title AS ex_title, r.cover_key AS ex_cover
  FROM pro_services s JOIN profiles p ON p.id = s.profile_id
  LEFT JOIN releases r ON r.id = s.example_work_id AND r.status = 'published'`;
type SvcRow = Record<string, unknown> & PCols;
const svc = (r: SvcRow): Service => ({
  id: r.id as string, title: r.title as string, category: r.category as CategoryKey, description: r.description as string, deliverables: r.deliverables as string,
  priceKind: r.price_kind as PriceKind, priceCents: (r.price_cents as number | null) ?? null, currency: r.currency as string, turnaroundDays: (r.turnaround_days as number | null) ?? null,
  revisions: r.revisions as number, mode: r.mode as WorkMode, terms: r.terms as string, status: r.status as Service['status'], exampleWorkId: (r.example_work_id as string | null) ?? null,
  example: r.ex_title ? { id: r.example_work_id as string, title: r.ex_title as string, cover: mediaUrl((r.ex_cover as string | null) ?? null) } : null,
  by: personOf(r.owner_user_id as string, r, r.p_kind === 'studio' ? 'studio' : 'musician'), updatedAt: r.updated_at as number,
});

/** The profiles this member can list services on: their own, and studios they own. */
export async function myOfferProfiles(db: D1Database, userId: string) {
  const { results } = await db.prepare("SELECT id, kind, handle, display_name AS name, status FROM profiles WHERE owner_user_id = ? AND kind IN ('musician', 'studio') ORDER BY kind = 'musician' DESC, created_at").bind(userId).all<{ id: string; kind: string; handle: string; name: string; status: string }>();
  return results;
}

export async function saveService(env: Env, user: SessionUser, body: Record<string, unknown>) {
  await mustBeReady(env);
  const db = env.DB;
  await mustBePublished(db, user, 'offering a service');
  await limit(db, 'svc-save:' + user.id, 60, 10 * 60_000);
  const title = line(body.title, 80);
  if (title.length < 3) throw new HttpError(400, 'Name the service, for example “Mix a song”.', 'title');
  if (!isCategory(body.category)) throw new HttpError(400, 'Choose what kind of work this is.', 'category');
  const priceKind: PriceKind = body.priceKind === 'fixed' || body.priceKind === 'quote' ? body.priceKind : 'from';
  const price = priceKind === 'quote' ? null : priceIn(body.price, 'price');
  const mode: WorkMode = isMode(body.mode) ? body.mode : 'remote';
  const turnaround = body.turnaroundDays === '' || body.turnaroundDays == null ? null : int(body.turnaroundDays, 1, L.maxTurnaroundDays);
  const revisions = int(body.revisions, 0, L.maxRevisions) ?? 1;
  const description = text(body.description, 600), deliverables = text(body.deliverables, 300), terms = text(body.terms, 400);
  // The example must be one of the member's own published Works.
  let example: string | null = str(body.exampleWorkId, 40) || null;
  if (example && !(await db.prepare("SELECT 1 FROM releases WHERE id = ? AND owner_user_id = ? AND status = 'published'").bind(example, user.id).first().catch(() => null))) example = null;
  const t = now();
  const id = str(body.id, 40);
  if (id) {
    const r = await db.prepare(`UPDATE pro_services SET title=?, category=?, description=?, deliverables=?, price_kind=?, price_cents=?, turnaround_days=?, revisions=?, mode=?, example_work_id=?, terms=?, updated_at=?
      WHERE id=? AND owner_user_id=? AND status <> 'removed'`).bind(title, body.category, description, deliverables, priceKind, price, turnaround, revisions, mode, example, terms, t, id, user.id).run();
    if (!r.meta.changes) throw gone();
    return { id };
  }
  // Which profile it sits on: the member's own, or a studio they own.
  const profiles = await myOfferProfiles(db, user.id);
  const target = profiles.find((p) => p.id === str(body.profileId, 40) && p.status === 'published') ?? profiles.find((p) => p.kind === 'musician');
  if (!target) throw new HttpError(403, 'Publish your profile first.');
  const n = (await db.prepare("SELECT COUNT(*) AS n FROM pro_services WHERE profile_id = ? AND status <> 'removed'").bind(target.id).first<{ n: number }>())?.n ?? 0;
  if (n >= L.perProfile) throw new HttpError(400, 'A profile lists up to ' + L.perProfile + ' services.');
  const newId = randomId();
  await db.prepare(`INSERT INTO pro_services (id, profile_id, owner_user_id, title, category, description, deliverables, price_kind, price_cents, turnaround_days, revisions, mode, example_work_id, terms, status, sort, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`).bind(newId, target.id, user.id, title, body.category, description, deliverables, priceKind, price, turnaround, revisions, mode, example, terms, n, t, t).run();
  await audit(db, user.id, 'service.created', { id: newId });
  return { id: newId };
}

/** Pause, resume or remove a service. Projects already under way are not touched. */
export async function setServiceStatus(env: Env, user: SessionUser, idRaw: unknown, to: unknown) {
  await mustBeReady(env);
  if (to !== 'active' && to !== 'paused' && to !== 'removed') throw new HttpError(400, 'Unknown state.');
  const r = await env.DB.prepare("UPDATE pro_services SET status = ?, updated_at = ? WHERE id = ? AND owner_user_id = ? AND status <> 'removed'").bind(to, now(), str(idRaw, 40), user.id).run();
  if (!r.meta.changes) throw gone();
  return { ok: true };
}

/** Services on one profile. Others see only active ones on a published profile. */
export async function listProfileServices(env: Env, profileId: string, isOwner: boolean, viewerId?: string): Promise<Service[]> {
  if (!(await servicesReady(env))) return [];
  if (!isOwner && viewerId) {
    const o = await env.DB.prepare('SELECT owner_user_id FROM profiles WHERE id = ?').bind(profileId).first<{ owner_user_id: string }>();
    if (o && (await isBlockedEitherWay(env.DB, viewerId, o.owner_user_id))) return [];
  }
  const { results } = await env.DB.prepare(SVC_SELECT + ' WHERE s.profile_id = ? AND ' + (isOwner ? "s.status <> 'removed'" : "s.status = 'active' AND p.status = 'published'") + ' ORDER BY s.sort, s.created_at').bind(profileId).all<SvcRow>();
  return results.map(svc);
}
export async function myServices(env: Env, user: SessionUser): Promise<Service[]> {
  if (!(await servicesReady(env))) return [];
  const { results } = await env.DB.prepare(SVC_SELECT + " WHERE s.owner_user_id = ? AND s.status <> 'removed' ORDER BY s.sort, s.created_at").bind(user.id).all<SvcRow>();
  return results.map(svc);
}
/** One service, for a member. A paused or removed one is visible only to its owner. */
export async function getService(env: Env, idRaw: unknown, viewer: SessionUser | null): Promise<Service | null> {
  if (!viewer || !(await servicesReady(env))) return null;
  const r = await env.DB.prepare(SVC_SELECT + ' WHERE s.id = ?').bind(str(idRaw, 40)).first<SvcRow>();
  if (!r || r.status === 'removed') return null;
  const mine = r.owner_user_id === viewer.id;
  if (!mine && (r.status !== 'active' || r.p_status !== 'published' || (await isBlockedEitherWay(env.DB, viewer.id, r.owner_user_id as string)))) return null;
  return svc(r);
}
/** Active services, newest first. Order is never paid for; blocked people are left out. */
export async function browseServices(env: Env, viewer: SessionUser, opts: { category?: string; max?: number; notMine?: boolean; /** One member's own, by handle. */ by?: string } = {}): Promise<Service[]> {
  if (!(await servicesReady(env))) return [];
  const cat = isCategory(opts.category) ? opts.category : null;
  const { results } = await env.DB.prepare(SVC_SELECT + ` WHERE s.status = 'active' AND p.status = 'published' ${cat ? 'AND s.category = ?2' : ''} ${opts.by ? 'AND p.handle = ?3' : ''} ${opts.notMine ? 'AND s.owner_user_id <> ?1' : ''}
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ?1 AND b.blocked_id = s.owner_user_id) OR (b.blocker_id = s.owner_user_id AND b.blocked_id = ?1))
    ORDER BY s.updated_at DESC LIMIT ` + clampMax(opts.max)).bind(...(opts.by ? [viewer.id, cat, opts.by] : cat ? [viewer.id, cat] : [viewer.id])).all<SvcRow>();
  return results.map(svc);
}

const clampMax = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(Math.max(Math.floor(n), 1), 100) : 60);

// ---------- opportunities ----------

const OPP_SELECT = `SELECT o.*, p.display_name AS p_name, p.handle AS p_handle, p.photo_key AS p_photo
  FROM opportunities o LEFT JOIN profiles p ON p.owner_user_id = o.owner_user_id AND p.kind = 'musician' AND p.status = 'published'`;
const opp = (r: SvcRow, viewerId?: string): Opportunity => ({
  id: r.id as string, title: r.title as string, category: r.category as CategoryKey, description: r.description as string, budgetMin: (r.budget_min_cents as number | null) ?? null,
  budgetMax: (r.budget_max_cents as number | null) ?? null, currency: r.currency as string, mode: r.mode as WorkMode, neededBy: r.needed_by as string, demoId: (r.demo_id as string | null) ?? null,
  status: r.status as Opportunity['status'], by: personOf(r.owner_user_id as string, r), at: r.created_at as number, mine: viewerId ? r.owner_user_id === viewerId : undefined,
});

export async function saveOpportunity(env: Env, user: SessionUser, body: Record<string, unknown>) {
  await mustBeReady(env);
  const db = env.DB;
  await mustBePublished(db, user, 'posting a paid opportunity');
  await limit(db, 'opp-save:' + user.id, 20, 86_400_000);
  const title = line(body.title, 90);
  if (title.length < 6) throw new HttpError(400, 'Say what you need, for example “Mixing engineer for a 4-song EP”.', 'title');
  if (!isCategory(body.category)) throw new HttpError(400, 'Choose what kind of work this is.', 'category');
  const description = text(body.description, 1200);
  if (description.length < 20) throw new HttpError(400, 'Describe the work in a sentence or two.', 'description');
  const min = body.budgetMin === '' || body.budgetMin == null ? null : priceIn(body.budgetMin, 'budgetMin');
  let max = body.budgetMax === '' || body.budgetMax == null ? null : priceIn(body.budgetMax, 'budgetMax');
  if (min != null && max != null && max < min) max = min;
  const mode: WorkMode = isMode(body.mode) ? body.mode : 'remote';
  // A Demo can be named only by its owner. Naming it grants nobody access to it.
  let demoId: string | null = str(body.demoId, 40) || null;
  if (demoId && !((await demosReady(db)) && (await db.prepare("SELECT 1 FROM demos WHERE id = ? AND owner_user_id = ? AND status = 'active'").bind(demoId, user.id).first()))) demoId = null;
  const t = now();
  const id = str(body.id, 40);
  if (id) {
    const r = await db.prepare("UPDATE opportunities SET title=?, category=?, description=?, budget_min_cents=?, budget_max_cents=?, mode=?, needed_by=?, demo_id=?, updated_at=? WHERE id=? AND owner_user_id=? AND status = 'open'")
      .bind(title, body.category, description, min, max, mode, line(body.neededBy, 80), demoId, t, id, user.id).run();
    if (!r.meta.changes) throw gone();
    return { id };
  }
  const open = (await db.prepare("SELECT COUNT(*) AS n FROM opportunities WHERE owner_user_id = ? AND status = 'open'").bind(user.id).first<{ n: number }>())?.n ?? 0;
  if (open >= L.openOpportunities) throw new HttpError(400, 'You can have ' + L.openOpportunities + ' open at a time. Close one first.');
  const newId = randomId();
  await db.prepare(`INSERT INTO opportunities (id, owner_user_id, title, category, description, budget_min_cents, budget_max_cents, mode, needed_by, demo_id, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`).bind(newId, user.id, title, body.category, description, min, max, mode, line(body.neededBy, 80), demoId, t, t).run();
  await audit(db, user.id, 'opportunity.created', { id: newId });
  return { id: newId };
}
export async function setOpportunityStatus(env: Env, user: SessionUser, idRaw: unknown, to: unknown) {
  await mustBeReady(env);
  if (to !== 'closed' && to !== 'filled') throw new HttpError(400, 'Unknown state.');
  const id = str(idRaw, 40);
  const r = await env.DB.prepare("UPDATE opportunities SET status = ?, updated_at = ? WHERE id = ? AND owner_user_id = ? AND status = 'open'").bind(to, now(), id, user.id).run();
  if (!r.meta.changes) throw gone();
  await settleProposals(env, id, '', user.id);
  return { ok: true };
}
export async function getOpportunity(env: Env, idRaw: unknown, viewer: SessionUser | null): Promise<Opportunity | null> {
  if (!viewer || !viewer.emailVerified || !(await servicesReady(env))) return null;
  const r = await env.DB.prepare(OPP_SELECT + ' WHERE o.id = ?').bind(str(idRaw, 40)).first<SvcRow>();
  if (!r || r.status === 'removed') return null;
  const mine = r.owner_user_id === viewer.id;
  if (!mine && (!r.p_handle || (await isBlockedEitherWay(env.DB, viewer.id, r.owner_user_id as string)))) return null;
  // A post that is filled or closed stays readable only for its owner and the people who proposed on it.
  if (!mine && r.status !== 'open' && !(await env.DB.prepare('SELECT 1 FROM projects WHERE opportunity_id = ? AND provider_user_id = ?').bind(r.id, viewer.id).first())) return null;
  const o = opp(r, viewer.id);
  if (mine) o.proposals = (await env.DB.prepare("SELECT COUNT(*) AS n FROM projects WHERE opportunity_id = ? AND status = 'proposed'").bind(o.id).first<{ n: number }>())?.n ?? 0;
  return o;
}
export async function browseOpportunities(env: Env, viewer: SessionUser, opts: { category?: string; max?: number; notMine?: boolean; ownerId?: string } = {}): Promise<Opportunity[]> {
  if (!viewer.emailVerified || !(await servicesReady(env))) return [];
  const cat = isCategory(opts.category) ? opts.category : '';
  const { results } = await env.DB.prepare(OPP_SELECT + ` WHERE o.status = 'open' AND p.handle IS NOT NULL AND (?2 = '' OR o.category = ?2) AND (?3 = '' OR o.owner_user_id = ?3) ${opts.notMine ? 'AND o.owner_user_id <> ?1' : ''}
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ?1 AND b.blocked_id = o.owner_user_id) OR (b.blocker_id = o.owner_user_id AND b.blocked_id = ?1))
    ORDER BY o.created_at DESC LIMIT ` + clampMax(opts.max)).bind(viewer.id, cat, opts.ownerId ?? '').all<SvcRow>();
  return results.map((r) => opp(r, viewer.id));
}
export async function myOpportunities(env: Env, user: SessionUser): Promise<Opportunity[]> {
  if (!(await servicesReady(env))) return [];
  const { results } = await env.DB.prepare(OPP_SELECT.replace('SELECT o.*,', "SELECT o.*, (SELECT COUNT(*) FROM projects j WHERE j.opportunity_id = o.id AND j.status = 'proposed') AS n_prop,") + " WHERE o.owner_user_id = ? AND o.status <> 'removed' ORDER BY o.status = 'open' DESC, o.created_at DESC LIMIT 50").bind(user.id).all<SvcRow>();
  return results.map((r) => ({ ...opp(r, user.id), proposals: (r.n_prop as number) ?? 0 }));
}

// ---------- projects ----------

interface PRow {
  id: string; origin: 'service' | 'opportunity'; service_id: string | null; opportunity_id: string | null; client_user_id: string; provider_user_id: string; title: string; brief: string; scope: string;
  price_cents: number | null; currency: string; turnaround_days: number | null; revisions: number; revisions_used: number; mode: string; status: ProjectStatus; demo_id: string | null;
  pay_state: string; pay_provider: string; pay_ref: string; pay_intent: string; fee_bps: number; fee_cents: number; created_at: number; updated_at: number;
}
const factsOf = (r: PRow, paymentsOn: boolean): ProjectFacts => ({ status: r.status, paymentsOn, paid: r.pay_state === 'paid' || r.pay_state === 'released' || r.pay_state === 'refunding', revisions: r.revisions, revisionsUsed: r.revisions_used });

async function record(db: D1Database, projectId: string, actorId: string | null, action: string, from: string, to: string, note = '') {
  await db.prepare('INSERT INTO project_events (id, project_id, actor_id, action, from_status, to_status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(randomId(), projectId, actorId, action, from, to, note.slice(0, 1000), now()).run();
}
const tell = (env: Env, to: string, kind: string, actor: string | null, p: { id: string; title: string }, mail = false, origin?: string) =>
  notify(env, to, kind, actor, p.id, { title: p.title, href: '/projects/' + p.id }, { mail, origin });

/** The viewer's project, or null. Only the two people in it; an admin only while it is under review. */
async function loadProject(env: Env, idRaw: unknown, user: SessionUser): Promise<{ r: PRow; role: Role | 'admin' } | null> {
  if (!(await servicesReady(env))) return null;
  const r = await env.DB.prepare('SELECT * FROM projects WHERE id = ?').bind(str(idRaw, 40)).first<PRow>();
  if (!r) return null;
  if (r.client_user_id === user.id) return { r, role: 'client' };
  if (r.provider_user_id === user.id) return { r, role: 'provider' };
  if (user.role === 'admin' && r.status === 'disputed') return { r, role: 'admin' };
  return null;
}
async function shape(env: Env, r: PRow, role: Role | 'admin'): Promise<Project> {
  const [client, provider] = await Promise.all([userPerson(env.DB, r.client_user_id), userPerson(env.DB, r.provider_user_id)]);
  return {
    id: r.id, origin: r.origin, serviceId: r.service_id, opportunityId: r.opportunity_id, title: r.title, brief: r.brief, scope: r.scope, priceCents: r.price_cents, currency: r.currency,
    turnaroundDays: r.turnaround_days, revisions: r.revisions, revisionsUsed: r.revisions_used, mode: r.mode, status: r.status, statusLabel: STATUS_LABEL[r.status], demoId: r.demo_id,
    payState: r.pay_state, payProvider: r.pay_provider, feeCents: r.fee_cents, client, provider, role, other: role === 'provider' ? client : provider,
    createdAt: r.created_at, updatedAt: r.updated_at, facts: factsOf(r, !!payAdapter(env)),
  };
}
export async function getProject(env: Env, idRaw: unknown, user: SessionUser | null): Promise<{ project: Project; events: ProjectEvent[] } | null> {
  if (!user) return null;
  const hit = await loadProject(env, idRaw, user);
  if (!hit) return null;
  if (hit.r.status === 'completed' && hit.r.pay_state === 'paid') { await tryRelease(env, hit.r.id).catch(() => {}); const again = await loadProject(env, idRaw, user); if (again) hit.r = again.r; }
  const { results } = await env.DB.prepare('SELECT actor_id, action, from_status, to_status, note, created_at FROM project_events WHERE project_id = ? ORDER BY created_at').bind(hit.r.id).all<{ actor_id: string | null; action: string; from_status: string; to_status: string; note: string; created_at: number }>();
  const events = results.map((e): ProjectEvent => ({ action: e.action, from: e.from_status, to: e.to_status, note: e.note, at: e.created_at, by: e.actor_id === hit.r.client_user_id ? 'client' : e.actor_id === hit.r.provider_user_id ? 'provider' : 'opus' }));
  return { project: await shape(env, hit.r, hit.role), events };
}
export async function listMyProjects(env: Env, user: SessionUser): Promise<Project[]> {
  if (!(await servicesReady(env))) return [];
  const { results } = await env.DB.prepare('SELECT * FROM projects WHERE client_user_id = ?1 OR provider_user_id = ?1 ORDER BY updated_at DESC LIMIT 100').bind(user.id).all<PRow>();
  return Promise.all(results.map((r) => shape(env, r, r.client_user_id === user.id ? 'client' : 'provider')));
}
/** Proposals on the owner's opportunity. */
export async function proposalsFor(env: Env, user: SessionUser, opportunityId: string): Promise<Project[]> {
  if (!(await servicesReady(env))) return [];
  const { results } = await env.DB.prepare("SELECT * FROM projects WHERE opportunity_id = ? AND client_user_id = ? AND status NOT IN ('withdrawn') ORDER BY created_at DESC LIMIT 50").bind(opportunityId, user.id).all<PRow>();
  return Promise.all(results.map((r) => shape(env, r, 'client')));
}
/** Projects waiting on this member (for one count on Home's list; activity itself is notifications). */
export async function projectsWaiting(env: Env, userId: string): Promise<number> {
  if (!(await servicesReady(env))) return 0;
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM projects WHERE (provider_user_id = ?1 AND status IN ('inquiry', 'active', 'revision')) OR (client_user_id = ?1 AND status IN ('proposed', 'accepted', 'delivered'))`).bind(userId).first<{ n: number }>();
  return r?.n ?? 0;
}

/** Ask about a service. Creates a project in `inquiry`; nothing is owed. */
export async function inquire(env: Env, user: SessionUser, body: Record<string, unknown>, origin?: string) {
  await mustBeReady(env);
  const db = env.DB;
  await mustBePublished(db, user, 'asking about a service');
  const s = await getService(env, body.serviceId, user);
  if (!s || s.status !== 'active') throw new HttpError(404, 'That service isn’t available.');
  if (s.by.userId === user.id) throw new HttpError(400, 'That’s your own service.');
  const brief = text(body.brief, 1500);
  if (brief.length < 20) throw new HttpError(400, 'Tell them about the project in a sentence or two.', 'brief');
  await limit(db, 'svc-inquire:' + user.id, L.inquiriesPerDay, 86_400_000);
  const open = (await db.prepare("SELECT COUNT(*) AS n FROM projects WHERE client_user_id = ? AND provider_user_id = ? AND status = 'inquiry'").bind(user.id, s.by.userId).first<{ n: number }>())?.n ?? 0;
  if (open >= L.openPerPair) throw new HttpError(409, 'You already have inquiries waiting with them.');
  const id = randomId(), t = now();
  await db.prepare(`INSERT INTO projects (id, origin, service_id, client_user_id, provider_user_id, title, brief, scope, price_cents, currency, turnaround_days, revisions, mode, status, created_at, updated_at)
    VALUES (?, 'service', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'inquiry', ?, ?)`)
    .bind(id, s.id, user.id, s.by.userId, s.title, brief, s.deliverables, s.priceKind === 'fixed' ? s.priceCents : null, s.currency, s.turnaroundDays, s.revisions, s.mode === 'both' ? 'remote' : s.mode, t, t).run();
  await record(db, id, user.id, 'inquire', '', 'inquiry', brief);
  await audit(db, user.id, 'project.inquiry', { id });
  await tell(env, s.by.userId, 'service_inquiry', user.id, { id, title: s.title }, true, origin);
  return { id };
}

interface Terms { scope: string; price: number; turnaround: number | null; revisions: number }
function termsIn(body: Record<string, unknown>): Terms {
  const scope = text(body.scope, 1200);
  if (scope.length < 20) throw new HttpError(400, 'Say what you will deliver, in a sentence or two.', 'scope');
  return { scope, price: priceIn(body.price, 'price'), turnaround: body.turnaroundDays === '' || body.turnaroundDays == null ? null : int(body.turnaroundDays, 1, L.maxTurnaroundDays), revisions: int(body.revisions, 0, L.maxRevisions) ?? 1 };
}
/** With payments on, a provider needs a payout account that is ready before they can send a proposal. */
async function mustBePayable(env: Env, userId: string) {
  if (!payAdapter(env)) return;
  const a = await env.DB.prepare('SELECT ready FROM pay_accounts WHERE user_id = ?').bind(userId).first<{ ready: number }>();
  if (!a?.ready) throw new HttpError(409, 'Set up payouts before sending a proposal, so you can be paid.', 'payouts');
}

/** A professional answers a paid opportunity with a proposal. Creates a project in `proposed`. */
export async function proposeOnOpportunity(env: Env, user: SessionUser, body: Record<string, unknown>, origin?: string) {
  await mustBeReady(env);
  const db = env.DB;
  await mustBePublished(db, user, 'sending a proposal');
  const o = await getOpportunity(env, body.opportunityId, user);
  if (!o || o.status !== 'open') throw new HttpError(404, 'That opportunity is closed.');
  if (o.by.userId === user.id) throw new HttpError(400, 'That’s your own post.');
  const terms = termsIn(body);
  await mustBePayable(env, user.id);
  await limit(db, 'opp-propose:' + user.id, L.proposalsPerDay, 86_400_000);
  if (await db.prepare("SELECT 1 FROM projects WHERE opportunity_id = ? AND provider_user_id = ? AND status IN ('proposed', 'accepted', 'active', 'delivered', 'revision')").bind(o.id, user.id).first()) throw new HttpError(409, 'You already sent a proposal for this.');
  const id = randomId(), t = now();
  await db.prepare(`INSERT INTO projects (id, origin, opportunity_id, client_user_id, provider_user_id, title, brief, scope, price_cents, currency, turnaround_days, revisions, mode, status, created_at, updated_at)
    VALUES (?, 'opportunity', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'proposed', ?, ?)`)
    .bind(id, o.id, o.by.userId, user.id, o.title, o.description, terms.scope, terms.price, o.currency, terms.turnaround, terms.revisions, o.mode === 'both' ? 'remote' : o.mode, t, t).run();
  await record(db, id, user.id, 'propose', '', 'proposed', terms.scope);
  await audit(db, user.id, 'project.proposal', { id, opportunity: o.id });
  await tell(env, o.by.userId, 'opportunity_proposal', user.id, { id, title: o.title }, true, origin);
  return { id };
}

const NOTICE: Partial<Record<Action, string>> = { propose: 'service_proposal', accept: 'service_accepted', decline: 'service_declined', deliver: 'service_delivered', revise: 'service_revision', complete: 'service_completed', cancel: 'service_cancelled', dispute: 'service_disputed' };
const MEMBER_ACTIONS: ReadonlySet<string> = new Set(['propose', 'accept', 'decline', 'withdraw', 'deliver', 'revise', 'complete', 'cancel', 'dispute']);
const ADMIN_ACTIONS: ReadonlySet<string> = new Set(['resolve_complete', 'resolve_cancel']);

/** One step on a project, by one of its two people (or an admin resolving a review). */
export async function actOnProject(env: Env, user: SessionUser, idRaw: unknown, body: Record<string, unknown>, origin?: string) {
  await mustBeReady(env);
  const db = env.DB;
  const hit = await loadProject(env, idRaw, user);
  if (!hit) throw gone();
  const { r, role } = hit;
  const action = String(body.action ?? '') as Action;
  if (role === 'admin' ? !ADMIN_ACTIONS.has(action) : !MEMBER_ACTIONS.has(action)) throw new HttpError(400, 'That can’t be done here.');
  await limit(db, 'project-act:' + user.id, 120, 60 * 60_000);
  const adapter = payAdapter(env);
  const facts = factsOf(r, !!adapter);
  const to = nextStatus(facts, role, action);
  if (!to) throw new HttpError(409, 'That can’t be done now. Refresh to see where the project stands.');
  const other = role === 'provider' ? r.client_user_id : r.provider_user_id;
  if (role !== 'admin' && !FINAL.has(to) && to !== 'disputed' && (await isBlockedEitherWay(db, user.id, other))) throw new HttpError(403, 'You can’t continue this project.');
  const note = text(body.note, 1000);
  const t = now();
  let claimedOpp = false;
  const sets: string[] = ['status = ?', 'updated_at = ?'];
  const vals: unknown[] = [to, t];

  // A refund that is under way can only be finished (cancel again); nothing else moves meanwhile.
  if (r.pay_state === 'refunding' && to !== 'cancelled') throw new HttpError(409, 'A refund is under way on this project.');
  if (action === 'propose') {
    const terms = termsIn(body);
    await mustBePayable(env, user.id);
    await limit(db, 'propose:' + r.id, 6, 86_400_000);
    sets.push('scope = ?', 'price_cents = ?', 'turnaround_days = ?', 'revisions = ?'); vals.push(terms.scope, terms.price, terms.turnaround, terms.revisions);
  }
  if (action === 'accept') {
    if (r.price_cents == null || r.price_cents < L.minCents) throw new HttpError(409, 'This proposal has no price yet.');
    if (body.agree !== true) throw new HttpError(400, 'Tick the box to agree to the scope and the service terms.', 'agree');
    // The client agrees to exactly the proposal their screen showed. A proposal edited since is read again first.
    if (Number(body.price) !== r.price_cents || Number(body.seen) !== r.updated_at) throw new HttpError(409, 'The proposal changed since you opened it. Refresh and read it again.');
    if (r.opportunity_id) {
      const claim = await db.prepare("UPDATE opportunities SET status = 'filled', updated_at = ? WHERE id = ? AND status = 'open'").bind(t, r.opportunity_id).run();
      if (!claim.meta.changes) throw new HttpError(409, 'This post is already filled or closed.');
      claimedOpp = true;
    }
    const bps = adapter ? feeBps(env) : 0;
    sets.push('accepted_at = ?', 'terms_version = ?', 'fee_bps = ?', 'fee_cents = ?', 'pay_state = ?', 'pay_provider = ?');
    vals.push(t, TERMS_VERSION, bps, platformFee(r.price_cents, bps, adapter ? feeMinCents(env) : 0), adapter ? 'unpaid' : 'none', adapter?.name ?? '');
  }
  if (action === 'deliver') { sets.push('delivered_at = ?'); vals.push(t); }
  if (action === 'revise') { if (note.length < 10) throw new HttpError(400, 'Say what should change.', 'note'); sets.push('revisions_used = revisions_used + 1'); }
  if (action === 'dispute') { if (note.length < 20) throw new HttpError(400, 'Describe the problem so a person at Opus can look.', 'note'); }
  if (to === 'completed') { sets.push('completed_at = ?'); vals.push(t); }

  // A paid cancel: claim the project first (so nothing else can move it or pay it out), then refund, then finish.
  // If the refund fails the claim is undone and the project stays where it was; a claim left behind by a crash is
  // finished by cancelling again (the refund request is safe to repeat).
  const refund = to === 'cancelled' && (r.pay_state === 'paid' || r.pay_state === 'refunding');
  let done;
  if (refund) {
    const claim = await db.prepare("UPDATE projects SET pay_state = 'refunding', updated_at = ? WHERE id = ? AND status = ? AND pay_state IN ('paid', 'refunding')").bind(t, r.id, r.status).run();
    if (!claim.meta.changes) throw new HttpError(409, 'Someone got there first. Refresh to see where the project stands.');
    try { await moveMoney(env, r, 'refund'); }
    catch (e) { await db.prepare("UPDATE projects SET pay_state = 'paid' WHERE id = ? AND pay_state = 'refunding'").bind(r.id).run(); throw e; }
    done = await db.prepare('UPDATE projects SET ' + sets.join(', ') + ", pay_state = 'refunded' WHERE id = ? AND pay_state = 'refunding'").bind(...vals, r.id).run();
  } else {
    done = await db.prepare('UPDATE projects SET ' + sets.join(', ') + ' WHERE id = ? AND status = ? AND updated_at = ?').bind(...vals, r.id, r.status, r.updated_at).run();
  }
  if (!done.meta.changes) {
    if (claimedOpp) await db.prepare("UPDATE opportunities SET status = 'open' WHERE id = ? AND status = 'filled'").bind(r.opportunity_id).run();
    throw new HttpError(409, 'Someone got there first. Refresh to see where the project stands.');
  }
  // A payment page opened and not used is closed when the project leaves Awaiting payment without being paid.
  if (r.status === 'accepted' && to === 'cancelled' && r.pay_ref && adapter && adapter.name === r.pay_provider) {
    await adapter.expire(r.pay_ref).catch(() => {});
    await db.prepare("UPDATE projects SET pay_ref = '' WHERE id = ? AND pay_state = 'unpaid'").bind(r.id).run();
  }
  await record(db, r.id, user.id, action, r.status, to, note || (action === 'propose' ? String(vals[2]) : ''));
  await audit(db, user.id, 'project.' + action, { id: r.id, to });

  if (action === 'accept') {
    // Agreeing to work together connects the two, so Messages and Demo sharing work between them.
    await db.prepare("INSERT INTO connections (id, requester_id, addressee_id, message, status, created_at, responded_at) VALUES (?, ?, ?, 'Working together on a project.', 'accepted', ?, ?) ON CONFLICT DO NOTHING").bind(randomId(), r.client_user_id, r.provider_user_id, t, t).run().catch(() => {});
    await db.prepare("UPDATE connections SET status = 'accepted', responded_at = ?3 WHERE status = 'pending' AND ((requester_id = ?1 AND addressee_id = ?2) OR (requester_id = ?2 AND addressee_id = ?1))").bind(r.client_user_id, r.provider_user_id, t).run().catch(() => {});
    // One post, one project: the other proposals on it are closed and their senders told.
    if (r.opportunity_id) await settleProposals(env, r.opportunity_id, r.id, user.id);
  }
  // Approval releases the provider's money from their own balance to their bank. A failure here never undoes the
  // approval: it is recorded, and asked again when either person opens the project or the provider taps Try again
  // (`tryRelease`, `retryRelease`). There is no timer yet: `sweepReleases` is ready for one.
  if (to === 'completed' && r.pay_state === 'paid') await releaseNow(env, r).catch(() => {});

  const kind = NOTICE[action];
  if (role === 'admin') { await tell(env, r.client_user_id, 'service_resolved', null, r); await tell(env, r.provider_user_id, 'service_resolved', null, r); }
  else if (kind) await tell(env, other, kind, user.id, r, action === 'propose' || action === 'deliver' || action === 'dispute', origin);
  return { ok: true, status: to };
}

/** Proposals still waiting on a post that was filled or closed are declined, and their senders told (no email). */
async function settleProposals(env: Env, opportunityId: string, exceptId: string, actorId: string) {
  const db = env.DB;
  const { results } = await db.prepare("SELECT * FROM projects WHERE opportunity_id = ? AND id <> ? AND status = 'proposed' LIMIT 100").bind(opportunityId, exceptId).all<PRow>();
  for (const p of results) {
    const u = await db.prepare("UPDATE projects SET status = 'declined', updated_at = ? WHERE id = ? AND status = 'proposed'").bind(now(), p.id).run();
    if (!u.meta.changes) continue;
    await record(db, p.id, actorId, 'decline', 'proposed', 'declined', 'The post was filled or closed.');
    await tell(env, p.provider_user_id, 'service_declined', actorId, p);
  }
}

/** Use one of your Demos as the project's workroom: the other person is added to it by the Demo's own rules. */
export async function attachDemo(env: Env, user: SessionUser, idRaw: unknown, demoIdRaw: unknown) {
  await mustBeReady(env);
  const hit = await loadProject(env, idRaw, user);
  if (!hit || hit.role === 'admin') throw gone();
  const { r, role } = hit;
  if (!['accepted', 'active', 'delivered', 'revision'].includes(r.status)) throw new HttpError(409, 'Files open once the proposal is accepted.');
  const demoId = str(demoIdRaw, 40);
  const other = await userPerson(env.DB, role === 'provider' ? r.client_user_id : r.provider_user_id);
  if (!other.handle) throw new HttpError(409, 'Their profile isn’t published right now.');
  // inviteCollaborator checks that the Demo is the caller's own, the block list, the connection and the limits.
  await inviteCollaborator(env, user, demoId, other.handle);
  await env.DB.prepare('UPDATE projects SET demo_id = ?, updated_at = ? WHERE id = ?').bind(demoId, now(), r.id).run();
  await record(env.DB, r.id, user.id, 'workroom', r.status, r.status);
  return { ok: true };
}

// ---------- payouts and payment ----------

export interface PayoutState { on: boolean; test: boolean; provider: string; account: boolean; ready: boolean; detail: string }
export async function payoutState(env: Env, user: SessionUser, refresh = false): Promise<PayoutState> {
  const adapter = (await servicesReady(env)) ? payAdapter(env) : null;
  if (!adapter) return { on: false, test: true, provider: '', account: false, ready: false, detail: '' };
  const a = await env.DB.prepare('SELECT account_id, ready, detail, provider FROM pay_accounts WHERE user_id = ?').bind(user.id).first<{ account_id: string; ready: number; detail: string; provider: string }>();
  if (!a || a.provider !== adapter.name) return { on: true, test: adapter.test, provider: adapter.name, account: false, ready: false, detail: '' };
  if (refresh && !a.ready) {
    const s = await adapter.accountReady(a.account_id).catch(() => null);
    if (s) { await env.DB.prepare('UPDATE pay_accounts SET ready = ?, detail = ?, updated_at = ? WHERE user_id = ?').bind(s.ready ? 1 : 0, s.detail.slice(0, 200), now(), user.id).run(); return { on: true, test: adapter.test, provider: adapter.name, account: true, ready: s.ready, detail: s.detail }; }
  }
  return { on: true, test: adapter.test, provider: adapter.name, account: true, ready: !!a.ready, detail: a.detail };
}
/** Start (or continue) payout setup with the payment provider. Returns where to send the member. */
export async function startPayouts(env: Env, user: SessionUser, origin: string) {
  await mustBeReady(env);
  const adapter = payAdapter(env);
  if (!adapter) throw new HttpError(404, 'Payments aren’t on.');
  await mustBePublished(env.DB, user, 'setting up payouts');
  await limit(env.DB, 'payouts:' + user.id, 10, 60 * 60_000);
  let a = await env.DB.prepare('SELECT account_id, provider FROM pay_accounts WHERE user_id = ?').bind(user.id).first<{ account_id: string; provider: string }>();
  try {
    if (!a || a.provider !== adapter.name) {
      const accountId = await adapter.createAccount({ id: user.id, email: user.email });
      const t = now();
      await env.DB.prepare('INSERT INTO pay_accounts (user_id, provider, account_id, ready, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?) ON CONFLICT(user_id) DO UPDATE SET provider = excluded.provider, account_id = excluded.account_id, ready = 0, updated_at = excluded.updated_at').bind(user.id, adapter.name, accountId, t, t).run();
      a = { account_id: accountId, provider: adapter.name };
      await audit(env.DB, user.id, 'payouts.account', { provider: adapter.name });
    }
    return { url: await adapter.onboardingUrl(a.account_id, origin) };
  } catch (e) { throw e instanceof PayError ? new HttpError(502, 'The payment service didn’t answer. Try again in a minute.') : e; }
}

/** The client starts paying for an accepted project. Returns the payment page's address. */
export async function startCheckout(env: Env, user: SessionUser, idRaw: unknown, origin: string) {
  await mustBeReady(env);
  const adapter = payAdapter(env);
  const hit = await loadProject(env, idRaw, user);
  if (!hit || hit.role !== 'client') throw gone();
  const r = hit.r;
  if (!adapter || r.status !== 'accepted' || r.pay_state !== 'unpaid' || r.price_cents == null) throw new HttpError(409, 'There is nothing to pay on this project.');
  if (r.pay_provider !== adapter.name) throw new HttpError(409, 'This project was agreed under a different payment setup.');
  await limit(env.DB, 'checkout:' + user.id, 20, 60 * 60_000);
  const acct = await env.DB.prepare('SELECT account_id, ready FROM pay_accounts WHERE user_id = ? AND provider = ?').bind(r.provider_user_id, adapter.name).first<{ account_id: string; ready: number }>();
  if (!acct?.ready) throw new HttpError(409, 'They haven’t finished setting up payouts yet.');
  try {
    const s = await adapter.checkout({ projectId: r.id, title: r.title, amountCents: r.price_cents, currency: r.currency, feeCents: r.fee_cents, destination: acct.account_id, origin, email: user.email });
    await env.DB.prepare("UPDATE projects SET pay_ref = ?, updated_at = ? WHERE id = ? AND status = 'accepted' AND pay_state = 'unpaid'").bind(s.ref, now(), r.id).run();
    return { url: s.url, test: adapter.test };
  } catch (e) { throw e instanceof PayError ? new HttpError(502, 'The payment service didn’t answer. Nothing was charged.') : e; }
}

async function moveMoney(env: Env, r: PRow, what: 'refund') {
  const adapter = payAdapter(env);
  if (!adapter || adapter.name !== r.pay_provider) throw new HttpError(409, 'This project’s payment can’t be reached from here. Contact Opus.');
  try { if (what === 'refund') await adapter.refund(r.pay_intent); }
  catch (e) { throw e instanceof PayError ? new HttpError(502, 'The refund didn’t go through, so nothing was changed. Try again, or contact Opus.') : e; }
  await record(env.DB, r.id, null, 'refund', r.status, r.status);
}
async function releaseNow(env: Env, r: PRow) {
  const adapter = payAdapter(env);
  if (!adapter || adapter.name !== r.pay_provider || r.price_cents == null) return;
  const acct = await env.DB.prepare('SELECT account_id FROM pay_accounts WHERE user_id = ? AND provider = ?').bind(r.provider_user_id, adapter.name).first<{ account_id: string }>();
  if (!acct) return;
  // Read again: never pay out a project that was refunded, frozen or already paid out in the meantime.
  if (!(await env.DB.prepare("SELECT 1 FROM projects WHERE id = ? AND status = 'completed' AND pay_state = 'paid'").bind(r.id).first())) return;
  try {
    await adapter.release(acct.account_id, r.price_cents - r.fee_cents, r.currency, r.id);
    const u = await env.DB.prepare("UPDATE projects SET pay_state = 'released' WHERE id = ? AND pay_state = 'paid' AND status = 'completed'").bind(r.id).run();
    if (u.meta.changes) await record(env.DB, r.id, null, 'release', 'completed', 'completed');
  } catch { await record(env.DB, r.id, null, 'release_failed', 'completed', 'completed'); }
}
/** The provider's page asks again when an approved project's payout has not gone out (funds may not have settled). */
export async function retryRelease(env: Env, user: SessionUser, idRaw: unknown) {
  const hit = await loadProject(env, idRaw, user);
  if (!hit || hit.role !== 'provider' || hit.r.status !== 'completed' || hit.r.pay_state !== 'paid') return { ok: false };
  await limit(env.DB, 'release:' + hit.r.id, 6, 60 * 60_000);
  await releaseNow(env, hit.r);
  return { ok: true };
}

/** Ask again for a payout that has not gone out, at most 6 times an hour a project. Quiet: used when the project is opened. */
export async function tryRelease(env: Env, projectId: string) {
  const r = await env.DB.prepare("SELECT * FROM projects WHERE id = ? AND status = 'completed' AND pay_state = 'paid'").bind(projectId).first<PRow>();
  if (!r) return;
  try { await limit(env.DB, 'release:' + r.id, 6, 60 * 60_000); } catch { return; }
  await releaseNow(env, r);
}
/** Every approved project whose payout is still waiting. For a timer (not wired: a production config change). */
export async function sweepReleases(env: Env, max = 20) {
  if (!(await servicesReady(env)) || !payAdapter(env)) return;
  const { results } = await env.DB.prepare("SELECT id FROM projects WHERE status = 'completed' AND pay_state = 'paid' ORDER BY completed_at LIMIT ?").bind(max).all<{ id: string }>();
  for (const p of results) await tryRelease(env, p.id).catch(() => {});
}

/** Mark a project paid. Called only from a verified provider message or the mock test page. */
async function markPaid(env: Env, r: PRow, ref: string, intent: string, amountCents: number, currency: string): Promise<boolean> {
  if (r.status !== 'accepted' || r.pay_state !== 'unpaid' || !r.pay_ref || r.pay_ref !== ref) return false;
  // What was paid must be exactly what was agreed.
  if (amountCents !== r.price_cents || currency.toUpperCase() !== r.currency.toUpperCase()) { await record(env.DB, r.id, null, 'payment_mismatch', r.status, r.status, amountCents + ' ' + currency); return false; }
  const u = await env.DB.prepare("UPDATE projects SET status = 'active', pay_state = 'paid', pay_intent = ?, updated_at = ? WHERE id = ? AND status = 'accepted' AND pay_state = 'unpaid' AND pay_ref = ?").bind(intent, now(), r.id, ref).run();
  if (!u.meta.changes) return false;
  await record(env.DB, r.id, null, 'paid', 'accepted', 'active');
  await tell(env, r.provider_user_id, 'service_paid', r.client_user_id, r, true);
  return true;
}

/** The labelled test page's button. Only with the mock adapter (never production), only the client, only this project's own reference. */
export async function mockPay(env: Env, user: SessionUser, idRaw: unknown, refRaw: unknown) {
  await mustBeReady(env);
  const adapter = payAdapter(env);
  if (!adapter || adapter.name !== 'mock') throw gone();
  const hit = await loadProject(env, idRaw, user);
  if (!hit || hit.role !== 'client' || hit.r.price_cents == null) throw gone();
  if (!(await markPaid(env, hit.r, str(refRaw, 120), 'mock_pi_' + hit.r.id, hit.r.price_cents, hit.r.currency))) throw new HttpError(409, 'This test payment is no longer valid.');
  return { ok: true };
}

interface StripeEvent { id?: string; type?: string; account?: string; data?: { object?: Record<string, unknown> } }
/**
 * One verified message from Stripe. Each event id is handled once (`pay_events`); a repeat is acknowledged and
 * ignored. Order is not assumed: every handler re-reads the project and only moves it forward.
 */
export async function handleStripeEvent(env: Env, ev: StripeEvent): Promise<'handled' | 'duplicate' | 'ignored'> {
  if (!(await servicesReady(env)) || !ev.id || !ev.type) return 'ignored';
  const db = env.DB;
  const fresh = await db.prepare("INSERT OR IGNORE INTO pay_events (id, provider, type, created_at) VALUES (?, 'stripe', ?, ?)").bind(String(ev.id).slice(0, 120), String(ev.type).slice(0, 80), now()).run();
  if (!fresh.meta.changes) {
    // Seen before. If it was fully handled, stop; if an earlier attempt failed midway, run it again (handlers are safe to repeat).
    if ((await db.prepare('SELECT handled FROM pay_events WHERE id = ?').bind(ev.id).first<{ handled: number }>())?.handled) return 'duplicate';
  }
  const o = ev.data?.object ?? {};
  let projectId: string | null = null;
  const S = (v: unknown) => (typeof v === 'string' ? v : '');
  if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') {
    if (S(o.payment_status) === 'paid') {
      // Found by the project id Opus put on the payment page, so a payment that arrives after the project was
      // cancelled (its reference cleared) is still recognised.
      const r = await db.prepare("SELECT * FROM projects WHERE id = ? AND pay_provider = 'stripe'").bind(S(o.client_reference_id)).first<PRow>();
      const intent = S(o.payment_intent);
      if (r && intent) {
        projectId = r.id;
        const already = r.pay_intent === intent; // this same payment was applied (or returned) before
        if (!already && !(await markPaid(env, r, S(o.id), intent, Number(o.amount_total), S(o.currency)))) {
          // Money taken that the project cannot use (cancelled meanwhile, wrong amount, a second payment): send it
          // straight back. If the refund fails this throws, the event stays unhandled and Stripe sends it again.
          const adapter = payAdapter(env);
          if (!adapter || adapter.name !== 'stripe') throw new Error('payment to return but Stripe is not configured');
          await adapter.refund(intent);
          await record(db, r.id, null, 'payment_returned', r.status, r.status, String(o.amount_total ?? ''));
        }
      }
    }
  } else if (ev.type === 'charge.dispute.created') {
    // A chargeback: the bank pulled the money back. Freeze the project and put it in front of a person.
    const r = await db.prepare("SELECT * FROM projects WHERE pay_intent = ? AND pay_intent <> '' AND pay_provider = 'stripe'").bind(S(o.payment_intent)).first<PRow>();
    if (r) {
      projectId = r.id;
      const u = await db.prepare("UPDATE projects SET pay_state = 'disputed', status = CASE WHEN status IN ('active', 'delivered', 'revision') THEN 'disputed' ELSE status END, updated_at = ? WHERE id = ? AND pay_state <> 'disputed'").bind(now(), r.id).run();
      if (u.meta.changes) { await record(db, r.id, null, 'chargeback', r.status, 'disputed'); await tell(env, r.provider_user_id, 'service_disputed', r.client_user_id, r, true); }
    }
  } else if (ev.type === 'charge.refunded') {
    const r = await db.prepare("SELECT * FROM projects WHERE pay_intent = ? AND pay_intent <> '' AND pay_provider = 'stripe'").bind(S(o.payment_intent)).first<PRow>();
    if (r && o.refunded === true) { projectId = r.id; const u = await db.prepare("UPDATE projects SET pay_state = 'refunded', updated_at = ? WHERE id = ? AND pay_state IN ('paid', 'released')").bind(now(), r.id).run(); if (u.meta.changes) await record(db, r.id, null, 'refunded', r.status, r.status); }
  } else if (ev.type === 'account.updated') {
    const caps = (o.capabilities ?? {}) as Record<string, unknown>;
    const isReady = caps.transfers === 'active' && o.payouts_enabled === true;
    await db.prepare("UPDATE pay_accounts SET ready = ?, detail = ?, updated_at = ? WHERE provider = 'stripe' AND account_id = ?").bind(isReady ? 1 : 0, isReady ? '' : 'Stripe needs more information.', now(), S(o.id)).run();
  } else { await db.prepare('UPDATE pay_events SET handled = 1 WHERE id = ?').bind(ev.id).run(); return 'ignored'; }
  await db.prepare('UPDATE pay_events SET handled = 1, project_id = ? WHERE id = ?').bind(projectId, ev.id).run();
  return 'handled';
}

/** Projects under review, for admins. */
export async function disputedProjects(env: Env, user: SessionUser): Promise<{ id: string; title: string; at: number }[]> {
  if (user.role !== 'admin' || !(await servicesReady(env))) return [];
  const { results } = await env.DB.prepare("SELECT id, title, updated_at AS at FROM projects WHERE status = 'disputed' ORDER BY updated_at LIMIT 50").all<{ id: string; title: string; at: number }>();
  return results;
}

export { CATEGORIES, categoryLabel };
export type { PayAdapter };
