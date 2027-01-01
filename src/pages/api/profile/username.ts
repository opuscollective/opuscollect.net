import type { APIRoute } from 'astro';
import { getMyProfile } from '@/server/profiles';
import { limit } from '@/server/ratelimit';
import { USERNAME_MAX, checkUsername, slugify } from '@/server/usernames';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;

/** GET ?u=: whether a username is free for this member, and a free one close to it when it isn't. The save checks again. */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const db = locals.runtime.env.DB, raw = (url.searchParams.get('u') ?? '').slice(0, 60);
    await limit(db, `username:${locals.user.id}`, 120, 10 * 60_000);
    const mine = (await getMyProfile(db, locals.user.id))?.id ?? null;
    const a = await checkUsername(db, raw, mine);
    if (a.ok || a.username.length < 2) return json(a);
    const base = slugify(a.username).slice(0, USERNAME_MAX - 6);
    for (const t of [`${base}-music`, `its-${base}`, `${base}-${100 + Math.floor(Math.random() * 900)}`]) {
      const s = await checkUsername(db, t, mine);
      if (s.ok) return json({ ...a, suggest: s.username });
    }
    return json(a);
  } catch (e) { return fail(e); }
};
