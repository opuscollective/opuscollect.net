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
 * explored" keeps no record here: the last city stays on their own device.
 */
const KEY = (userId: string) => 'world:' + userId;
const headers = { 'cache-control': 'private, no-store' };

async function home(env: Env, userId: string): Promise<Spot | null> {
  const p = await getMyProfile(env.DB, userId), id = p && homeMetroOf(p.placeId), m = id ? PLACE_BY_ID.get(id) : null;
  return m ? { name: m.name, lat: m.lat, lng: m.lng } : null;
}
async function read(env: Env, userId: string): Promise<WorldDefault> {
  try { return cleanDefault(JSON.parse((await env.WAITLIST.get(KEY(userId))) || 'null')); } catch { return cleanDefault(null); }
}

export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, [pref, mine] = await Promise.all([read(env, locals.user.id), home(env, locals.user.id)]);
    return json({ pref, home: mine }, { headers });
  } catch (e) { return fail(e); }
};

/** POST { mode: 'world' | 'home' | 'last' | 'city', city?: { name, lat, lng } } */
export const POST: APIRoute = async ({ locals, request }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    await limit(env.DB, `worlddef:${locals.user.id}`, 60, 10 * 60_000);
    const b = await readJson<{ mode?: unknown }>(request, 1000), pref = cleanDefault(b);
    if (pref.mode !== b?.mode) throw new HttpError(400, 'Choose where World opens.');
    if (pref.mode === 'world') await env.WAITLIST.delete(KEY(locals.user.id));
    else await env.WAITLIST.put(KEY(locals.user.id), JSON.stringify(pref));
    return json({ ok: true, pref }, { headers });
  } catch (e) { return fail(e); }
};
