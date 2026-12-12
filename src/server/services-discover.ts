/**
 * Services and paid opportunities for Discover. Discover owns the feed (ranking, the "why" line, hiding, drawing);
 * this file only answers "what is on offer". Shaped to Discover's `DiscoverSource` (src/server/discover-sources.ts
 * on the Discover branch): add `serviceSource` and `opportunitySource` to its DISCOVER_SOURCES array.
 * Both return [] when Services is off, migration 0045 is missing, or the viewer has no confirmed email. Blocked
 * people and the viewer's own items are left out. Nothing here is ordered by price or by payment.
 */
import { budgetLabel, categoryLabel, priceLabel, MODE_LABEL } from '@/lib/services';
import { browseOpportunities, browseServices } from './services';
import type { SessionUser } from './session';

export interface DiscoverOffer {
  key: string; kind: 'service' | 'opportunity'; title: string; line: string; href: string;
  person: { userId: string; name: string; handle: string | null; photo: string | null };
  price?: string; category?: string; city?: string; remote?: boolean; at: number;
}
export interface DiscoverSource { kind: 'service' | 'opportunity'; list(env: Env, viewer: SessionUser, max: number): Promise<DiscoverOffer[]> }

const personOf = (p: { userId: string; name: string; handle: string | null; photo: string | null }) => ({ userId: p.userId, name: p.name, handle: p.handle, photo: p.photo });

export const serviceSource: DiscoverSource = {
  kind: 'service',
  async list(env, viewer, max) {
    if (!viewer.emailVerified) return [];
    const rows = await browseServices(env, viewer, { max, notMine: true }).catch(() => []);
    return rows.map((s) => ({
      key: 'service:' + s.id, kind: 'service' as const, title: s.title, line: [categoryLabel(s.category), MODE_LABEL[s.mode]].join(' · '), href: '/services/' + s.id,
      person: personOf(s.by), price: s.priceKind === 'quote' ? undefined : priceLabel(s.priceKind, s.priceCents, s.currency), category: s.category, remote: s.mode !== 'in_person', at: s.updatedAt,
    }));
  },
};

export const opportunitySource: DiscoverSource = {
  kind: 'opportunity',
  async list(env, viewer, max) {
    const rows = await browseOpportunities(env, viewer, { max, notMine: true }).catch(() => []);
    return rows.map((o) => ({
      key: 'opportunity:' + o.id, kind: 'opportunity' as const, title: o.title, line: [categoryLabel(o.category), MODE_LABEL[o.mode], o.neededBy && 'Needed ' + o.neededBy].filter(Boolean).join(' · '), href: '/opportunities/' + o.id,
      person: personOf(o.by), price: o.budgetMin == null && o.budgetMax == null ? undefined : budgetLabel(o.budgetMin, o.budgetMax, o.currency), category: o.category, remote: o.mode !== 'in_person', at: o.at,
    }));
  },
};
