/**
 * The time zone of any city in the world, from its public centre point. Every town Opus can name has a zone this way,
 * so a Session is never put on UTC because its country is missing from a table. The boundaries come from
 * @photostructure/tz-lookup (CC0, about 80 KB, no service is called): in the browser, load this file only when a clock is needed.
 */
import lookup from '@photostructure/tz-lookup';
import { isTimeZone } from './booking-time.ts';
import { tzForPlace, type TzPlace } from './place-tz.ts';

export function zoneAt(p: { lat: number; lng: number; country?: string; region?: string | null } | null | undefined): string | null {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
  try { const z = lookup(p.lat, p.lng); if (z && isTimeZone(z)) return z; } catch { /* out of range: the table below */ }
  return p.country ? tzForPlace(p as TzPlace) : null;
}
