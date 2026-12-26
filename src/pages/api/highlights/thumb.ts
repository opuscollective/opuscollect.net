import type { APIRoute } from 'astro';
import { isVimeoId, vimeoWatch, youtubeStills } from '@/lib/highlights';

export const prerender = false;

/**
 * GET /api/highlights/thumb?id=<YouTube or Vimeo id>: the video's official still, fetched by the Worker and passed on, so a
 * profile can show it without the visitor's browser talking to YouTube before they press play. Widest still first;
 * YouTube answers a missing size with a small grey placeholder and a 404, so the next size is tried. Bytes only:
 * always served as an image, never as a document.
 */
/** Vimeo names a video's still only through its oEmbed; the address must be Vimeo's own image host. */
async function vimeoStill(id: string): Promise<string[]> {
  try {
    const res = await fetch('https://vimeo.com/api/oembed.json?width=1280&url=' + encodeURIComponent(vimeoWatch(id)), { signal: AbortSignal.timeout(4000), headers: { accept: 'application/json' }, cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit);
    const u = new URL(res.ok ? String(((await res.json()) as { thumbnail_url?: unknown }).thumbnail_url ?? '') : '');
    return u.protocol === 'https:' && u.hostname === 'i.vimeocdn.com' ? [u.href] : [];
  } catch { return []; }
}

export const GET: APIRoute = async ({ url }) => {
  const id = url.searchParams.get('id') ?? '';
  const stills = isVimeoId(id) ? await vimeoStill(id) : youtubeStills(id);
  if (!stills.length) return new Response(null, { status: 404 });
  for (const src of stills) {
    try {
      const res = await fetch(src, { signal: AbortSignal.timeout(4000), cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit);
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) continue;
      return new Response(res.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
    } catch { /* try the next size */ }
  }
  return new Response(null, { status: 404 });
};
