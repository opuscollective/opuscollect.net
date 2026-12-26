import type { APIRoute } from 'astro';
import { GROUP_SECTIONS, getPageConfig, savePageConfig } from '@/server/page-config';
import { getMemberPage, saveMemberPage } from '@/server/identity';
import { getClanByHandle, isClanAdmin } from '@/server/clans';
import { getMyProfile, saveLinks } from '@/server/profiles';
import { canShowcase } from '@/lib/showcase';
import { limit } from '@/server/ratelimit';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/** GET / POST the signed-in member's page settings (tagline, featured work, link buttons, sections). */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    const g = url.searchParams.get('group');
    if (g) {
      const c = await getClanByHandle(env.DB, g);
      if (!c || !(await isClanAdmin(env.DB, c, locals.user.id))) throw new HttpError(404, 'Group not found.');
      return json({ page: await getPageConfig(env.WAITLIST, c.id, GROUP_SECTIONS) });
    }
    const p = await getMyProfile(env.DB, locals.user.id);
    if (!p) throw new HttpError(404, 'Set up your profile first.');
    return json({ page: await getMemberPage(env, p.id) });
  } catch (e) { return fail(e); }
};
export const POST: APIRoute = async ({ locals, request, url }) => {
  try {
    if (!locals.user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    await limit(env.DB, `page-save:${locals.user.id}`, 60, 10 * 60_000);
    const g = url.searchParams.get('group');
    if (g) {
      const c = await getClanByHandle(env.DB, g);
      if (!c || !(await isClanAdmin(env.DB, c, locals.user.id))) throw new HttpError(404, 'Group not found.');
      let gb = await readJson<Record<string, unknown>>(request);
      const gcur = await getPageConfig(env.WAITLIST, c.id, GROUP_SECTIONS);
      if (gb.bannerOnly === true) gb = { ...gcur, bannerY: gb.bannerY };
      else if (!('bannerY' in gb)) gb.bannerY = gcur.bannerY;
      if (!('role' in gb)) gb.role = gcur.role;
      return json({ page: await savePageConfig(env.WAITLIST, c.id, gb, GROUP_SECTIONS) });
    }
    const p = await getMyProfile(env.DB, locals.user.id);
    if (!p) throw new HttpError(404, 'Set up your profile first.');
    let body = await readJson<Record<string, unknown>>(request);
    // A single answer (setup, the add-a-credit screen, a banner's band): only that one changes. Anything not sent stays.
    if (body.sinceOnly === true) body = { since: body.since };
    else if (body.bannerOnly === true) body = { bannerY: body.bannerY };
    else if (body.roleOnly === true) body = { role: body.role };
    // The full showcase is for Verified members. Picks and lines saved earlier are kept, never dropped.
    if (!canShowcase(p.verification)) { delete body.essentials; delete body.notes; }
    // Social links live on the profile itself; they are edited here so links have one home.
    const socials = body.socials && typeof body.socials === 'object' ? await saveLinks(env.DB, p.id, body.socials) : undefined;
    return json({ page: await saveMemberPage(env, p.id, body), socials });
  } catch (e) { return fail(e); }
};
