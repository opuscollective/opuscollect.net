import type { APIRoute } from 'astro';
import { mediaUrl } from '@/server/profiles';
import { PLACE_BY_ID } from '@/data/places';
import { SPECIALTIES } from '@/data/specialties';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

interface Row { id: string; handle: string; display_name: string; photo_key: string | null; primary_specialty: string | null; place_id: string | null; status: string; show_on_map: number; location_visibility: string | null }
const mine = (db: D1Database, userId: string) =>
  db.prepare("SELECT id, handle, display_name, photo_key, primary_specialty, place_id, status, show_on_map, location_visibility FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(userId).first<Row>();

/**
 * The member's own pin, shown at the top of World (Bogo 2026-12-02: see how you appear on the map, and switch it on or off
 * right where you view everyone else). GET: how they appear. POST { onMap }: `profiles.show_on_map`, the existing setting,
 * so no migration. Off keeps them in the list and on their page; only the pin leaves the map.
 */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const p = await mine(locals.runtime.env.DB, locals.user.id);
    if (!p) return json({ me: null });
    const pl = PLACE_BY_ID.get(p.place_id ?? '');
    const hidden = (p.location_visibility ?? 'city') === 'hidden' || (p.location_visibility ?? 'city') === 'region';
    return json({ me: {
      id: p.id, href: '/' + p.handle, name: p.display_name, photo: mediaUrl(p.photo_key), published: p.status === 'published',
      specialty: SPECIALTIES[p.primary_specialty as keyof typeof SPECIALTIES]?.label ?? '', city: pl ? (PLACE_BY_ID.get(pl.metroId) ?? pl).name : '',
      onMap: p.show_on_map !== 0, canPin: !!pl && !hidden,
    } });
  } catch (e) { return fail(e); }
};

export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const body = await readJson(request);
    if (typeof body.onMap !== 'boolean') throw new HttpError(400, 'Invalid request.');
    const r = await locals.runtime.env.DB.prepare("UPDATE profiles SET show_on_map = ?, updated_at = ? WHERE owner_user_id = ? AND kind = 'musician'").bind(body.onMap ? 1 : 0, Date.now(), locals.user.id).run();
    if (!r.meta.changes) throw new HttpError(404, 'Set up your profile first.');
    return json({ ok: true, onMap: body.onMap });
  } catch (e) { return fail(e); }
};
