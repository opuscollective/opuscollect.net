import type { APIRoute } from 'astro';
import { createInvite, createWave, endWave, findInvite, rememberInvite, renewInvite, revokeInvite, setAllowance, setRules } from '@/server/access';
import { setArtistConfirmed } from '@/server/connected';
import { limit } from '@/server/ratelimit';
import { restoreMember, revokeMember } from '@/server/revoke';
import { HttpError, clientIp, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * POST /api/access { action: 'create', note, uses, days } | { action: 'revoke', code }: a member's or admin's invitations.
 * POST /api/access { action: 'wave', wave, people | names, days } | { action: 'end-wave', at }: an admin's personal invitations, made and ended together. No code is in the answer.
 * POST /api/access { action: 'renew', code | at }: an admin replaces an unused link, or every expired one of a wave. No code is in the answer.
 * POST /api/access { action: 'rules', allowance, capacity, membersPaused, joiningPaused } | { action: 'allowance', member, n }: an admin decides how Opus grows.
 * POST /api/access { action: 'end-member' | 'restore-member', member }: an admin ends or restores a member's access (src/server/revoke.ts).
 * POST /api/access { action: 'check', code }: anyone typing an invitation code on the sign-up page (rate limited).
 */
export const POST: APIRoute = async ({ locals, request, cookies, url }) => {
  try {
    const env = locals.runtime.env;
    const b = await readJson<Record<string, unknown>>(request, 12_000);
    if (b.action === 'check') {
      await limit(env.DB, `invite-check:${clientIp(request)}`, 20, 15 * 60_000);
      const inv = await findInvite(env.DB, b.code);
      if (!inv?.live) throw new HttpError(404, inv ? 'That invitation has already been used or has ended.' : 'That code isn’t an Opus invitation. Check it and try again.', 'code');
      rememberInvite(cookies, inv.code, url.protocol === 'https:');
      return json({ ok: true });
    }
    const user = locals.user;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    if (b.action === 'create') { const r = await createInvite(env, user, b); return json({ ok: true, code: r.code, link: url.origin + r.path }); }
    if (b.action === 'wave') return json(await createWave(env, user, b));
    if (b.action === 'end-wave') return json(await endWave(env, user, b.at));
    if (b.action === 'renew') return json(await renewInvite(env, user, b));
    if (b.action === 'revoke') return json(await revokeInvite(env, user, b.code));
    if (b.action === 'rules') return json(await setRules(env, user, b));
    if (b.action === 'allowance') return json(await setAllowance(env, user, b.member, b.n));
    if (b.action === 'end-member') return json(await revokeMember(env, user, b.member));
    if (b.action === 'restore-member') return json(await restoreMember(env, user, b.member));
    if (b.action === 'artist-confirm' || b.action === 'artist-unconfirm') return json(await setArtistConfirmed(env, user, b.member, b.action === 'artist-confirm'));
    throw new HttpError(400, 'Unknown action.');
  } catch (e) { return fail(e); }
};
