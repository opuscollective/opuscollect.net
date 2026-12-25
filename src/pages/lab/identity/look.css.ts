/** The stylesheet of one look: `?c=<look>` as src/lib/look.ts writes it. Preview and local builds only. */
import type { APIRoute } from 'astro';
import css from '@/styles/look.css?inline';
import rail from '@/styles/look-rail.css?inline';
import inter from '@/assets/lab/fonts/inter.woff2?url';
import geist from '@/assets/lab/fonts/geist.woff2?url';
import instrument from '@/assets/lab/fonts/instrument.woff2?url';
import { decode, look, lookCss } from '@/lib/look';

export const prerender = false;
const face = (name: string, url: string, more = '') => `@font-face{font-family:'${name}';src:url('${url}') format('woff2');font-weight:100 900;font-display:swap${more}}`;
export const GET: APIRoute = ({ url, locals }) => {
  const env = (locals as { runtime?: { env?: { SITE_ENV?: string } } }).runtime?.env;
  if (env?.SITE_ENV !== 'preview' && env?.SITE_ENV !== 'development') return new Response(null, { status: 404 });
  const l = decode(url.searchParams.get('c')) ?? look('e');
  return new Response([face('Inter Variable', inter), face('Geist Variable', geist), face('Instrument Sans Variable', instrument, ';ascent-override:108%') /* its own metrics sit a pixel high beside an icon */, lookCss(l), css, rail].join('\n'), {
    headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'private, max-age=60' },
  });
};
