import type { APIRoute } from 'astro';
import { suggestions, newInCity } from '@/server/people';
import { fail, json } from '@/server/util';

export const prerender = false;

/** GET: people the signed-in member could connect with. Empty for visitors. */
export const GET: APIRoute = async ({ locals }) => {
  try {
    if (!locals.user) return json({ people: [] });
    const env = locals.runtime.env;
    // New in your city first; People to meet never repeats someone already shown there.
    const [fresh, people] = await Promise.all([newInCity(env, locals.user.id, 12), suggestions(env, locals.user.id, 20)]);
    const shown = new Set(fresh.people.map((p) => p.id));
    return json({ city: fresh.city, fresh: fresh.people.map(({ at: _, ...p }) => p), people: people.filter((p) => !shown.has(p.id)).slice(0, 12) });
  } catch (e) { return fail(e); }
};
