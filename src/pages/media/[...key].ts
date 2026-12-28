import type { APIRoute } from 'astro';
import { getPost } from '@/server/posts';
import { reachable, socialReady } from '@/server/feed';

export const prerender = false;

/**
 * Serves public images from R2. Keys are random. Only profile images (p/{profile}/photo|cover|gallery-…)
 * a work's artwork and pictures (r/{release}/cover-…|shot-…) and post pictures (po/{post}/pic-…) are served; anything else (e.g. verification evidence) is not.
 *
 * A post's picture is not public: it is served only while its post is up (or to its author while it is a draft), to a
 * signed-in member who may read that post, and it is not kept by shared caches. A post that was deleted or hidden by a moderator stops
 * serving its pictures at once, even to someone who kept the address.
 */
export const GET: APIRoute = async ({ params, locals, request }) => {
  const key = params.key ?? '';
  if (!/^(p\/[\w-]+\/(photo|cover|gallery)|r\/[\w-]+\/(cover|shot)|po\/[\w-]+\/pic)-[\w-]+\.(jpg|webp)$/.test(key)) return new Response('Not found', { status: 404 });
  const post = /^po\/([\w-]+)\//.exec(key)?.[1];
  if (post) {
    const gone = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
    const user = locals.user;
    if (!user) return gone();
    const env = locals.runtime.env;
    const row = await env.DB.prepare('SELECT user_id, status, on_feed FROM posts WHERE id = ?').bind(post).first<{ user_id: string; status: string; on_feed: number }>().catch(() => null);
    if (!row || row.status === 'removed') return gone();
    if (row.user_id !== user.id) {
      // Someone else's post: the same rule as reading the post itself. On the feed that is `reachable` (confirmed
      // reader, author published and not revoked, nobody blocked); a Session's post keeps the Session's own rule.
      if (row.status !== 'visible' || !(await getPost(env.DB, post, user.id).catch(() => null))) return gone();
      if (row.on_feed && (await socialReady(env.DB).catch(() => false)) && !(await reachable(env, user, post).catch(() => null))) return gone();
    }
  }
  const obj = await locals.runtime.env.MEDIA.get(key, { onlyIf: request.headers as unknown as import('@cloudflare/workers-types').Headers });
  if (!obj) return new Response('Not found', { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers as unknown as import('@cloudflare/workers-types').Headers);
  headers.set('etag', obj.httpEtag);
  // Post pictures are asked again after five minutes, so a removal reaches every browser quickly.
  headers.set('cache-control', post ? 'private, max-age=300' : 'public, max-age=31536000, immutable');
  headers.set('content-disposition', 'inline');
  headers.set('x-content-type-options', 'nosniff');
  if (!('body' in obj) || !obj.body) return new Response(null, { status: 304, headers });
  return new Response(obj.body as unknown as ReadableStream, { headers });
};
