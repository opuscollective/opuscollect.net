import type { APIRoute } from 'astro';
import { getMyProfile } from '@/server/profiles';
import { getPageConfig } from '@/server/page-config';
import { homeMetroOf } from '@/server/progress';
import { happeningFeed } from '@/server/happening';
import { PLACES } from '@/data/places';
import { citySlug } from '@/data/cities';
import { fail, json } from '@/server/util';

export const prerender = false;

/**
 * GET /api/happening[?city=<World address or metro id>]: the Happening pop-up's rows.
 * A member gets the city they say they're in now, else home; anyone can ask for a city. Real rows only.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const env = locals.runtime.env;
    const q = (url.searchParams.get('city') ?? '').toLowerCase();
    let metro = q ? PLACES.find((p) => p.kind === 'metro' && (p.id === q || citySlug(p.name) === q))?.id ?? null : null;
    if (!metro && locals.user) {
      const me = await getMyProfile(env.DB, locals.user.id);
      const page = me ? await getPageConfig(env.WAITLIST, me.id) : null;
      metro = page?.away || (me ? homeMetroOf(me.placeId) : null);
    }
    const f = await happeningFeed(env, metro, locals.user?.id ?? null);
    return json({ city: f.city ? { name: f.city.name, slug: f.slug } : null, local: f.local, global: f.global });
  } catch (e) { return fail(e); }
};
