/**
 * Paid things in Discover: services someone offers and paid opportunities someone posted.
 *
 * Discover owns the ranking, the "why" line, hiding and the drawing. The Services work owns the data: its file
 * src/server/services-discover.ts exports `serviceSource` and `opportunitySource` (agreed 2026-12-12). They are picked
 * up below by themselves as soon as that file is in the same build, whichever work merges first: nobody has to edit
 * this list. While the file is absent, or a loader returns nothing, Discover draws nothing
 * for them and the "Professional opportunities" interest is not offered. Nothing here may look like payments exist
 * before they do.
 *
 * A loader must return [] when its tables are missing or its feature switch is off, must leave out anyone blocked
 * either way and the viewer's own items, and must never throw for a missing table.
 */
import type { SessionUser } from './session';

export interface DiscoverOffer {
  /** 'service:<id>' or 'opportunity:<id>'. Stable: it is what "hide" remembers. */
  key: string;
  kind: 'service' | 'opportunity';
  title: string;
  /** One true line: what is delivered, or what is needed. */
  line: string;
  href: string;
  person: { userId: string; name: string; handle: string | null; photo: string | null };
  /** Already formatted ("From $150", "Budget $200"). Left out when there is none. */
  price?: string;
  /** A Demo need key where one fits (src/lib/demos.ts NEEDS), else photography, videography, direction. */
  category?: string;
  city?: string;
  remote?: boolean;
  /** When it was posted or last changed. */
  at: number;
}
export interface DiscoverSource { kind: 'service' | 'opportunity'; list(env: Env, viewer: SessionUser, max: number): Promise<DiscoverOffer[]> }

const found = import.meta.glob<Record<string, unknown>>('./services-discover.ts', { eager: true });
const isSource = (v: unknown): v is DiscoverSource => !!v && typeof v === 'object' && typeof (v as DiscoverSource).list === 'function' && ['service', 'opportunity'].includes((v as DiscoverSource).kind);
export const DISCOVER_SOURCES: DiscoverSource[] = Object.values(found).flatMap((m) => [m.serviceSource, m.opportunitySource].filter(isSource));
