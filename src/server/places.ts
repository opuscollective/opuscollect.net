/**
 * Any city in the world as a member's city (Bogo 2026-11-29). The known cities live in the `places` table
 * (src/data/places.ts). A town outside that list arrives as an id that carries its own facts (`parseGeoId`); it is
 * accepted only when the bundled city list has that exact town, and is then added to `places` as its own city, so
 * every join keeps working. A row is data, not a schema change. Nobody can invent a place or move one.
 */
import { parseGeoId } from '@/data/places';
import { parseRows, rowForId, shardPath } from '@/lib/geo-place';

/** True when the place exists (adding it first when it is a real town we had not seen yet). */
export async function ensurePlace(env: Env, id: string | null | undefined): Promise<boolean> {
  if (!id) return false;
  if (await env.DB.prepare('SELECT 1 FROM places WHERE id = ?').bind(id).first()) return true;
  const p = parseGeoId(id);
  if (!p) return false;
  const res = await env.ASSETS.fetch('https://assets.local' + shardPath(p.name)).catch(() => null);
  if (!res?.ok || !rowForId(parseRows(await res.text()), id)) return false;
  await env.DB.prepare(`INSERT OR IGNORE INTO places (id, name, region, country, country_name, lat, lng, kind, metro_id) VALUES (?, ?, ?, ?, ?, ?, ?, 'metro', ?)`)
    .bind(p.id, p.name, p.region ?? null, p.country, p.countryName, p.lat, p.lng, p.id).run();
  return true;
}
