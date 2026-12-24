/**
 * The living part of a World profile, asked separately from the cacheable profile (GET /api/world/:id/now):
 * - presence: their live public Session right now, and the one action that fits the viewer (src/server/presence.ts);
 * - demos: their public Demos through `listPublicDemos` (confirmed members only, blocked people left out, never
 *   shared or private ones), each with the current version's authorised address: listen only, never download;
 * - services: their active paid services, with the Paid tag, when Services is on.
 * Everything is real rows. Nothing here is stored or counted.
 */
import type { SessionUser } from './session';
import { activityOpen, mayViewActivity } from './status';
import { lockedRooms } from './discord-link';
import { presenceOf, presenceLine, viewerSeat, type SeatRole } from './presence';
import { listPublicDemos } from './demos';
import { DEMOS_ENABLED, needLabel } from '@/lib/demos';
import { listProfileServices } from './services';
import { priceLabel } from '@/lib/services';
import { mayOpen } from './identity';
import { isBlockedEitherWay } from './connections';

export interface NowPresence {
  href: string; title: string; line: string; startedAt: number; faces: { name: string; photo: string | null }[];
  /** "In Session" or "Hosting". */
  kicker: string;
  /** The viewer's one action: Open (host / in), Asked, Invited (join from the page), Request to join, or Full. Null for a private Session seen from outside. */
  action: { label: string; href: string; quiet?: boolean } | null;
}
export interface NowDemo { id: string; href: string; title: string; needs: string; current: { src: string; ms: number; peaks: number[] | null } | null }
export interface NowService { id: string; href: string; title: string; price: string }
export interface WorldNow { presence: NowPresence | null; demos: NowDemo[]; services: NowService[] }
export const NO_NOW: WorldNow = { presence: null, demos: [], services: [] };

function actionFor(role: SeatRole, href: string, full: boolean, self: boolean): NowPresence['action'] {
  if (self || role === 'host' || role === 'in') return { label: 'Open session', href };
  if (role === 'asked') return { label: 'Asked to join', href, quiet: true };
  if (role === 'invited') return { label: 'You’re invited', href };
  return full ? { label: 'Session is full', href, quiet: true } : { label: 'Request to join', href };
}

export async function worldNow(env: Env, profileId: string, viewer: SessionUser): Promise<WorldNow> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(profileId)) return NO_NOW;
  const p = await env.DB.prepare("SELECT owner_user_id FROM profiles WHERE id = ? AND kind = 'musician' AND status = 'published'").bind(profileId).first<{ owner_user_id: string }>();
  if (!p) return NO_NOW;
  const owner = p.owner_user_id, self = owner === viewer.id;
  if (!self && (await isBlockedEitherWay(env.DB, viewer.id, owner).catch(() => false))) return NO_NOW;

  const [presence, demos, services] = await Promise.all([
    (async (): Promise<NowPresence | null> => {
      if (!(await mayViewActivity(env, owner, viewer.id))) return null;
      const pr = await presenceOf(env.DB, owner, viewer.id, undefined, await activityOpen(env));
      if (!pr) return null;
      // A private Session, seen from outside: that it is happening, and nothing else.
      if (pr.masked) return { href: '', title: 'Private Session', line: '', startedAt: 0, faces: [], kicker: 'In Session', action: null };
      const role = self ? (pr.hosting ? 'host' : 'in') : await viewerSeat(env.DB, pr.sessionId, viewer.id);
      const locked = !pr.private && (await lockedRooms(env).catch(() => new Set<string>())).has(pr.sessionId);
      const action = locked && role === null ? { label: 'Room is locked', href: pr.href, quiet: true } : actionFor(role, pr.href, pr.people - 1 >= pr.spots, self);
      return { href: pr.href, title: pr.title, line: presenceLine(pr) + (pr.private ? ' · Private' : locked ? ' · Locked' : ''), startedAt: pr.startedAt, faces: pr.faces, kicker: pr.hosting ? 'Hosting' : 'In Session', action };
    })().catch(() => null),
    DEMOS_ENABLED && (await mayOpen(env.DB, owner, viewer.id, 'demos')) ? listPublicDemos(env.DB, viewer, { ownerId: owner, max: 3, filter: { kinds: ['demo', 'verse', 'remix'] } }).catch(() => []) : Promise.resolve([]),
    listProfileServices(env, profileId, false, viewer.id).catch(() => []),
  ]);
  return {
    presence,
    demos: demos.map((d) => ({ id: d.id, href: d.href, title: d.title, needs: d.needs.length ? 'Needs ' + d.needs.map(needLabel).join(' · ').toLowerCase() : 'Unfinished',
      current: d.current ? { src: d.current.src, ms: d.current.ms, peaks: d.current.peaks } : null })),
    services: services.slice(0, 3).map((s) => ({ id: s.id, href: '/services/' + s.id, title: s.title, price: priceLabel(s.priceKind, s.priceCents, s.currency) })),
  };
}
