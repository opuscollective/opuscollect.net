/**
 * The look Opus wears (docs/visual-identity.md): `PICK` in src/lib/look.ts, on every page, prerendered ones included.
 * The page itself is not changed: the attributes go on <html> and one stylesheet goes at the end of <head>, after every
 * sheet a page brings. `LOOK_ENABLED = false` (features.ts) is Opus as it was before.
 *
 * On preview and local builds a cookie from the playground may name another look for that browser (`now` is Opus without
 * one), and `opus_glass` another strength of glass. Production never reads either.
 */
import { LOOK_ENABLED } from '../lib/features';
import { decode, encode, lookAttrs } from '../lib/look';
import { brandHead, brandOf, brandSwitch, brandWord } from './brand-compare';
import { PICKED, PICK_FONT, PICK_HREF } from './look-sheet';

/** The Workers runtime's own rewriter; the site's types are the browser's, which has none. */
interface El { setAttribute(name: string, value: string): void; append(content: string, options: { html: boolean }): void; prepend(content: string, options: { html: boolean }): void }
interface Rewriter { on(selector: string, handler: { element(el: El): void }): Rewriter; transform(res: Response): Response }

export function withLook(request: Request, siteEnv: string | undefined, res: Response): Response {
  if (!res.headers.get('content-type')?.startsWith('text/html') || new URL(request.url).pathname.startsWith('/lab/')) return res;
  const compare = siteEnv === 'preview' || siteEnv === 'development', cookie = compare ? request.headers.get('cookie') ?? '' : '';
  const trying = decode(/(?:^|;\s*)opus_look=([\w.-]+)/.exec(cookie)?.[1]);
  const glass = /(?:^|;\s*)opus_glass=(clear|deep)\b/.exec(cookie)?.[1]; // the strength being tried (/lab/glass); none is balanced
  // What a preview may compare (/lab/profile-top): the app before its calmer finish.
  const before = /(?:^|;\s*)opus_shell=today\b/.test(cookie);
  const l = trying ?? (LOOK_ENABLED ? PICKED : null);
  if (!l || l.id === 'now') return res;
  // What was asked for is written again from what was understood, so nothing from the cookie reaches the page as it came.
  const href = trying ? '/lab/identity/look.css?c=' + encode(l) : PICK_HREF, attrs = lookAttrs(l);
  const links = (trying ? '' : `<link rel="preload" as="font" type="font/woff2" href="${PICK_FONT}" crossorigin>`) + `<link rel="stylesheet" href="${href}">`;
  const brand = brandOf(cookie);
  const Rewriter = (globalThis as unknown as { HTMLRewriter: new () => Rewriter }).HTMLRewriter;
  const worn = new Rewriter()
    .on('html', { element(el) { el.setAttribute('data-look', l.id); if (glass) el.setAttribute('data-glass', glass); if (before) el.setAttribute('data-shell', 'today'); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); } })
    .on('head', { element(el) { el.append(links, { html: true }); } });
  // The side bar's name, while it is being chosen (brand-compare.ts). Never on production. First in the body: what stands
  // after the shell is the page's own and runs again on every move (soft-nav.ts).
  if (compare) worn.on('html', { element(el) { el.setAttribute('data-brand', brand); } }).on('head', { element(el) { el.append(brandHead, { html: true }); } }).on('.rail__brand', { element(el) { el.append(brandWord, { html: true }); } }).on('body', { element(el) { el.prepend(brandSwitch(brand), { html: true }); } });
  return worn.transform(res);
}
