import type { APIRoute } from 'astro';
import { fail, json } from '@/server/util';
import { KIND_LABEL, recognise, stillPath, vimeoWatch } from '@/lib/highlights';

export const prerender = false;

/**
 * GET /api/highlights/lookup?url=<pasted link>: what the link is, and for a YouTube or Vimeo video its title and channel from
 * the provider's own oEmbed. The only address ever fetched is that oEmbed for an id Opus has checked; the member's
 * link itself is never fetched, and no markup from the answer is kept (title and author as plain text only).
 * `state`: ok (plays in place) | restricted (the owner switched embedding off) | unavailable (private or removed) | unknown (YouTube did not answer).
 */
export const GET: APIRoute = async ({ url }) => {
  try {
    const r = recognise(url.searchParams.get('url'));
    if (!r) return json({ ok: false });
    const out = { ok: true, provider: r.provider, source: r.source, kind: r.kind, label: KIND_LABEL[r.kind], playable: r.playable, id: r.id, start: r.start, title: '', author: '', thumb: r.id ? stillPath(r.id) : '', state: 'unknown' as 'ok' | 'restricted' | 'unavailable' | 'unknown' };
    if ((r.provider !== 'youtube' && r.provider !== 'vimeo') || !r.id) return json(out);
    try {
      const ask = r.provider === 'vimeo' ? 'https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(vimeoWatch(r.id)) : 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + r.id);
      const res = await fetch(ask, { signal: AbortSignal.timeout(4000), headers: { accept: 'application/json' } });
      if (res.ok) {
        const d = (await res.json()) as { title?: unknown; author_name?: unknown };
        out.title = typeof d.title === 'string' ? d.title.slice(0, 200) : '';
        out.author = typeof d.author_name === 'string' ? d.author_name.slice(0, 120) : '';
        out.state = 'ok';
      } else if (res.status === 401 || res.status === 403) out.state = 'restricted';
      else if (res.status === 404 || res.status === 400) out.state = 'unavailable';
    } catch { /* YouTube did not answer: the card still draws from the id alone */ }
    return json(out, { headers: { 'cache-control': out.state === 'ok' ? 'private, max-age=3600' : 'no-store' } });
  } catch (e) { return fail(e); }
};
