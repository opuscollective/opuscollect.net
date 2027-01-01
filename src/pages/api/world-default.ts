import type { APIRoute } from 'astro';
import { PLACE_BY_ID } from '@/data/places';
import { cleanDefault, type Spot, type WorldDefault } from '@/lib/world-scope';
import { homeMetroOf } from '@/server/progress';
import { getMyProfile } from '@/server/profiles';
import { limit } from '@/server/ratelimit';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * Where World opens for this member (Bogo 2027-01-01: Worldwide, My City, Last Explored, or a city they picked).
 * Private to them, one small KV document, removed with the account. Saving it never touches their profile, and "Last
 * explored" keeps no record here: the last city stays on their own device. The same document holds whether their map is
 * Satellite; the two are saved apart and never undo one another.
 */
const KEY = (userId: string) => 'world:' + userId;
const headers = { 'cache-control': 'private, no-store' };

async function home(env: Env, userId: string): Promise<Spot | null> {
  const p = await getMyProfile(env.DB, userId), id = p && homeMetroOf(p.placeId), m = id ? PLACE_BY_ID.get(id) : null;
  return m ? { name: m.name, lat: m.lat, lng: m.lng } : null;
}
async function read(env: Env, userId: string): Promise<{ pref: WorldDefault; satellite: boolean }> {
  try { const v = JSON.parse((await env.WAITLIST.get(KEY(userId))) || 'null') as { satellite?: unknown } | null; return { pref: cleanDefault(v), satellite: v?.satellite === true }; } catch { return { pref: cleanDefault(null), satellite: false }; }
}

export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, [kept, mine] = await Promise.all([read(env, locals.user.id), home(env, locals.user.id)]);
    return json({ ...kept, home: mine }, { headers });
  } catch (e) { return fail(e); }
};

/** POST { mode: 'world' | 'home' | 'last' | 'city', city?: { name, lat, lng } }, or { satellite: boolean } */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    await limit(env.DB, `worlddef:${locals.user.id}`, 60, 10 * 60_000);
    const b = await readJson<{ mode?: unknown; satellite?: unknown }>(request, 1000), next = await read(env, locals.user.id);
    if (typeof b?.satellite === 'boolean' && b.mode === undefined) next.satellite = b.satellite;
    else { next.pref = cleanDefault(b); if (next.pref.mode !== b?.mode) throw new HttpError(400, 'Choose where World opens.'); }
    if (next.pref.mode === 'world' && !next.satellite) await env.WAITLIST.delete(KEY(locals.user.id));
    else await env.WAITLIST.put(KEY(locals.user.id), JSON.stringify({ ...next.pref, ...(next.satellite ? { satellite: true } : {}) }));
    return json({ ok: true, ...next }, { headers });
  } catch (e) { return fail(e); }
};
