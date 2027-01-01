import type { APIRoute } from 'astro';
import { passOwner } from '@/server/lab/community';
import { createSession } from '@/server/session';

export const prerender = false;
/** Opens an example account in this browser (src/server/lab/community.ts). Previews and local builds only. */
export const GET: APIRoute = async ({ locals, params, cookies, request, url, redirect }) => {
  const env = locals.runtime.env, u = await passOwner(env, params.token ?? '');
  if (!u) return new Response('This link has ended.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  await createSession(env.DB, cookies, u.id, request.headers.get('user-agent'), url.protocol === 'https:');
  return redirect(u.fresh ? '/start' : '/account/world');
};
