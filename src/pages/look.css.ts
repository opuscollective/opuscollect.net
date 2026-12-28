/** The stylesheet of the look Opus wears (src/server/look-sheet.ts). The same for everyone, so it is open to visitors. */
import type { APIRoute } from 'astro';
import { PICK_HREF, PICK_SHEET } from '@/server/look-sheet';

export const prerender = false;
export const GET: APIRoute = ({ url }) => new Response(PICK_SHEET, { headers: {
  'content-type': 'text/css; charset=utf-8',
  // Kept for good only under its own version: another one is an older page asking, or a page newer than this Worker.
  'cache-control': url.pathname + url.search === PICK_HREF ? 'public, max-age=31536000, immutable' : 'no-store',
} });
