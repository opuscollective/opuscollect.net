/** The stylesheet of one look: `?c=<look>` as src/lib/look.ts writes it. Preview and local builds only. */
import type { APIRoute } from 'astro';
import { decode, look } from '@/lib/look';
import { labSheet } from '@/server/look-sheet';

export const prerender = false;
export const GET: APIRoute = ({ url, locals }) => {
  const env = (locals as { runtime?: { env?: { SITE_ENV?: string } } }).runtime?.env;
  if (env?.SITE_ENV !== 'preview' && env?.SITE_ENV !== 'development') return new Response(null, { status: 404 });
  return new Response(labSheet(decode(url.searchParams.get('c')) ?? look('e')), {
    headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'private, max-age=60' },
  });
};
