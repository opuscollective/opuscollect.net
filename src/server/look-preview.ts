/**
 * "Use this look on the whole preview" (the identity playground): a cookie names a look, and every page this browser
 * opens on a preview or local build then carries it, prerendered pages included. The page itself is not changed: the
 * attributes go on <html> and one stylesheet goes at the end of <head>. Production never reads the cookie.
 */
import { PICK, decode, encode, lookAttrs } from '../lib/look';

/** The Workers runtime's own rewriter; the site's types are the browser's, which has none. */
interface El { setAttribute(name: string, value: string): void; append(content: string, options: { html: boolean }): void }
interface Rewriter { on(selector: string, handler: { element(el: El): void }): Rewriter; transform(res: Response): Response }

export function withLook(request: Request, siteEnv: string | undefined, res: Response): Response {
  if (siteEnv !== 'preview' && siteEnv !== 'development') return res;
  if (!res.headers.get('content-type')?.startsWith('text/html') || new URL(request.url).pathname.startsWith('/lab/')) return res;
  const raw = /(?:^|;\s*)opus_look=([\w.-]+)/.exec(request.headers.get('cookie') ?? '')?.[1];
  // A preview shows the look Bogo chose unless this browser asked for another (`now` is Opus as it is on production).
  const l = decode(raw) ?? (siteEnv === 'preview' ? decode(PICK) : null);
  if (!l || l.id === 'now') return res;
  // What was asked for is written again from what was understood, so nothing from the cookie reaches the page as it came.
  const code = encode(l), attrs = lookAttrs(l);
  const Rewriter = (globalThis as unknown as { HTMLRewriter: new () => Rewriter }).HTMLRewriter;
  return new Rewriter()
    .on('html', { element(el) { el.setAttribute('data-look', l.id); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); } })
    .on('head', { element(el) { el.append('<link rel="stylesheet" href="/lab/identity/look.css?c=' + code + '">', { html: true }); } })
    .transform(res);
}
