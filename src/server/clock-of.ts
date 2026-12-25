/**
 * A member's clock, for people arranging a time with them. It follows the city they chose to show and nothing else:
 * someone who shows only their region, or nothing, has no city and no clock here, because a zone says roughly where a
 * person is. Never worked out from a device, an address or where they say they are now.
 */
import { PLACE_BY_ID } from '@/data/places';
import { zoneAt } from '@/lib/tz-any';

export function publicClock(placeId: string | null | undefined, visibility: string | null | undefined): { city: string | null; tz: string | null } {
  const p = (visibility ?? 'city') === 'city' || visibility === 'metro' ? PLACE_BY_ID.get(placeId ?? '') : undefined;
  if (!p) return { city: null, tz: null };
  const m = PLACE_BY_ID.get(p.metroId) ?? p, tz = zoneAt(m);
  return tz ? { city: m.name, tz } : { city: null, tz: null };
}
