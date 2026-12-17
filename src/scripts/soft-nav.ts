/**
 * One continuous app, part 2 (Bogo 2026-12-17: "Why does it need to load the whole entire page anytime you click a
 * different section?"). For signed-in members, moving between places swaps the content of <main> and leaves the
 * navigation where it is: no reload, on every browser. Part 1 is src/scripts/soft-boot.js (what a page started stops
 * when it is left).
 *
 * The rules:
 *  - Only between places on the list below, both ends. Everything else is an ordinary page load, exactly as before.
 *  - The server's answer is still the truth: the page is fetched as the same HTML a load would get. A sign-in page,
 *    a redirect off the list, an error or a page with a different shell becomes an ordinary load of that address.
 *  - The new page's own scripts run again, as fresh copies; shell scripts never run twice.
 *  - Back and Forward work, and return to where the member had scrolled.
 *  - A page that warns before leaving (unsaved changes), or has a dialog open, is left by an ordinary load.
 *
 * Just before the content changes `opus:going` is sent on window (the shell closes its menus), and after each change `opus:page`, for shell pieces that read the page once (the top bar's title).
 * `window.opusGo(href, { replace })` asks for a place from code; it answers false when that place needs a real load.
 */
import { noteRecent } from './recent';
import { softPlace } from '@/lib/soft-place';

interface Soft {
  on: boolean; epoch: number; count: number; pages: string[] | null; guarded: boolean;
  pathOf(u: string): string; scan(d?: Document): HTMLScriptElement[]; reset(): void;
}
const S = (window as unknown as { __soft?: Soft }).__soft;

const key = (u: URL | Location) => u.pathname + u.search;
let shown = key(location);          // the address whose content is in <main>
let run = 0;                        // the latest request wins
const ready = new Map<string, { at: number; p: Promise<{ doc: Document; url: URL } | null> }>();
const seenScripts = new Set<string>();
let visits = 0;

const eligible = (a: HTMLAnchorElement | URL): URL | null => {
  const u = a instanceof URL ? a : new URL(a.href, location.href);
  if (u.origin !== location.origin || !softPlace(u.pathname) || !softPlace(location.pathname)) return null;
  if (u.searchParams.has('edit') || new URLSearchParams(location.search).has('edit')) return null; // the profile's editing mode
  return u;
};

function get(u: URL): Promise<{ doc: Document; url: URL } | null> {
  const k = key(u), hit = ready.get(k);
  if (hit && Date.now() - hit.at < 12_000) return hit.p;
  const p = fetch(u.href, { headers: { accept: 'text/html' }, credentials: 'same-origin' }).then(async (r) => {
    const url = new URL(r.url);
    if (!r.ok || url.origin !== location.origin || !softPlace(url.pathname) || !(r.headers.get('content-type') ?? '').includes('text/html')) return null;
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    if (!doc.getElementById('main') || !doc.getElementById('shell-end') || !doc.querySelector('[data-rail]')) return null;
    url.hash = u.hash;
    return { doc, url };
  }).catch(() => null);
  ready.set(k, { at: Date.now(), p });
  if (ready.size > 8) ready.delete(ready.keys().next().value!);
  return p;
}

/** Stylesheets and style blocks the new page needs are in place before it is shown; the old page's go after. */
async function styles(doc: Document): Promise<() => void> {
  const sheet = (d: Document) => [...d.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]')];
  const block = (d: Document) => [...d.head.querySelectorAll<HTMLStyleElement>('style')];
  const want = new Set(sheet(doc).map((l) => l.getAttribute('href')!)), wantCss = new Set(block(doc).map((s) => s.textContent ?? ''));
  const have = new Set(sheet(document).map((l) => l.getAttribute('href')!)), haveCss = new Set(block(document).map((s) => s.textContent ?? ''));
  const waits: Promise<unknown>[] = [];
  for (const l of sheet(doc)) {
    const href = l.getAttribute('href')!;
    if (have.has(href)) continue;
    const n = document.createElement('link'); n.rel = 'stylesheet'; n.href = href;
    waits.push(new Promise((res) => { n.onload = n.onerror = res; }));
    document.head.appendChild(n);
  }
  for (const s of block(doc)) if (!haveCss.has(s.textContent ?? '')) { const n = document.createElement('style'); n.textContent = s.textContent; document.head.appendChild(n); }
  await Promise.race([Promise.all(waits), new Promise((res) => setTimeout(res, 3000))]);
  return () => {
    for (const l of sheet(document)) if (!want.has(l.getAttribute('href')!)) l.remove();
    for (const s of block(document)) if (!wantCss.has(s.textContent ?? '')) s.remove();
  };
}

/** The address a page script is loaded from this time: the plain file the first time, a fresh copy after that. */
const copy = (src: string) => { const p = S!.pathOf(new URL(src, location.href).href); if (!seenScripts.has(p)) { seenScripts.add(p); return p; } return p + '?v=' + (++visits); };

async function scripts(list: HTMLScriptElement[], urls: Map<HTMLScriptElement, string>): Promise<void> {
  for (const s of list) {
    const type = s.getAttribute('type') ?? '';
    try {
      if (s.src && (type === 'module' || type === '')) {
        if (type === 'module') await import(/* @vite-ignore */ urls.get(s)!);
        else await new Promise<void>((res) => { const n = document.createElement('script'); n.src = s.src; n.onload = n.onerror = () => res(); document.body.appendChild(n); n.remove(); });
      } else if (!s.src && type === 'module') {
        const b = URL.createObjectURL(new Blob([s.textContent ?? ''], { type: 'text/javascript' }));
        S!.pages!.push(b);
        await import(/* @vite-ignore */ b);
      } else if (!s.src && (type === '' || type === 'text/javascript')) {
        const n = document.createElement('script'); n.textContent = s.textContent; document.body.appendChild(n); n.remove();
      }
    } catch (err) { console.error(err); }
  }
}

/** The bars follow the page: where you are, Menu or Back, the title. Their own handlers stay as they are. */
function shell(doc: Document): void {
  const pair = (sel: string) => { const a = [...document.querySelectorAll(sel)], b = [...doc.querySelectorAll(sel)]; return a.length === b.length ? a.map((el, i) => [el, b[i]!] as const) : []; };
  for (const [a, b] of pair('[data-rail] a, .mdr__nav a')) { const c = b.getAttribute('aria-current'); if (c) a.setAttribute('aria-current', c); else a.removeAttribute('aria-current'); }
  for (const [a, b] of pair('[data-mtop] > [data-drawer-open], [data-mtop] > [data-mtop-back], [data-mtop] > .mtop__t')) {
    (a as HTMLElement).hidden = (b as HTMLElement).hidden;
    for (const n of ['href', 'data-label']) { const v = b.getAttribute(n); if (v !== null) a.setAttribute(n, v); }
    if (a.matches('[data-mtop-title]')) a.textContent = b.textContent;
  }
  // Ask Opus is drawn on some pages only.
  const had = document.querySelector<HTMLElement>('[data-oa-launch]');
  if (had) had.hidden = !doc.querySelector('[data-oa-launch]');
}

async function go(u: URL, how: 'push' | 'replace' | 'pop', y = 0): Promise<void> {
  const me = ++run, root = document.documentElement;
  root.classList.add('is-going');
  const got = await get(u);
  if (me !== run) return;
  if (!got) { if (how === 'pop') location.reload(); else if (how === 'replace') location.replace(u.href); else location.assign(u.href); return; }
  const { doc, url } = got;
  ready.delete(key(u));
  const done = await styles(doc);
  const list = S!.scan(doc), urls = new Map<HTMLScriptElement, string>(), warmed: HTMLLinkElement[] = [];
  for (const s of list) if (s.src && s.getAttribute('type') === 'module') {
    const href = copy(s.getAttribute('src')!); urls.set(s, href);
    const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = href; document.head.appendChild(l); warmed.push(l);
  }
  if (me !== run) return;
  const main = document.getElementById('main')!;
  const fresh = document.adoptNode(doc.getElementById('main')!);

  const swap = async () => {
    if (how === 'push') {
      try { history.replaceState({ ...(history.state ?? {}), softY: scrollY }, ''); } catch { /* keep going */ }
      history.pushState({ soft: 1 }, '', url.href);
    } else if (how === 'replace') history.replaceState({ soft: 1 }, '', url.href);
    dispatchEvent(new CustomEvent('opus:going')); // the shell puts away what a load would have closed (the More menu)
    S!.reset();
    S!.count++;
    S!.pages = [...urls.values()].map((h) => h.split('?')[0]!);
    (document.activeElement as HTMLElement | null)?.blur?.();
    main.replaceChildren(...fresh.childNodes);
    document.title = doc.title;
    shell(doc);
    done();
    shown = key(location);
    root.classList.remove('is-going', 'fl-away', 'kb-open');
    const target = url.hash.length > 1 ? document.getElementById(decodeURIComponent(url.hash.slice(1))) : null;
    const b = root.style.scrollBehavior; root.style.scrollBehavior = 'auto';
    // An address that points at a part of the page (the bell's "For you"): a step within the page, taken in place of this
    // entry, is what makes the browser treat that part as the target (:target) and bring it into view.
    if (target && how !== 'pop') { try { location.replace(url.hash); } catch { target.scrollIntoView(); } } else scrollTo(0, y);
    root.style.scrollBehavior = b;
    // The page's scripts, in the order the server wrote them. The picture of the new page waits for them, briefly.
    const ran = scripts(list, urls).then(() => {
      warmed.forEach((l) => l.remove());
      if (me !== run) return;
      if (how === 'pop' && y) scrollTo(0, y);
      noteRecent(); // a place worth coming back to is filed, as on a load
      dispatchEvent(new CustomEvent('opus:page', { detail: { path: location.pathname } }));
      dispatchEvent(new CustomEvent('opus:me-refresh')); // the counts on the bars, asked again as a load would
    });
    await Promise.race([ran, new Promise((res) => setTimeout(res, 400))]);
  };

  const vt = (document as Document & { startViewTransition?: (cb: () => Promise<void>) => { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> } }).startViewTransition;
  if (vt && root.dataset.motion !== 'off') {
    try {
      const t = vt.call(document, swap);
      t.ready.catch(() => {}); t.finished.catch(() => {});
      await t.updateCallbackDone;
    } catch (err) { console.error(err); if (shown !== key(url)) location.assign(url.href); }
  } else await swap();
}

export function initSoftNav(): void {
  if (!S?.on || !document.getElementById('shell-end') || !document.querySelector('[data-rail]')) return;
  S.scan().forEach((s) => { if (s.src) seenScripts.add(S.pathOf(s.src)); });

  const blocked = () => S.guarded || !!document.querySelector('dialog[open]') || document.documentElement.matches('.om-open, .is-uploading') || !!document.querySelector('[data-uploading]');
  const opusGo = (href: string, o: { replace?: boolean } = {}): boolean => {
    let u: URL | null = null;
    try { u = eligible(new URL(href, location.href)); } catch { /* not an address */ }
    if (!u || blocked()) return false;
    void go(u, o.replace ? 'replace' : 'push');
    return true;
  };
  (window as unknown as { opusGo: typeof opusGo }).opusGo = opusGo;

  // On window, after every handler on the page has had its say: a link another script already handled is left alone.
  addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || a.target || a.hasAttribute('download') || a.hasAttribute('data-hard') || a.getAttribute('href')!.startsWith('#')) return;
    const u = eligible(a);
    if (!u || blocked()) return;
    if (key(u) === key(location) && u.hash) return; // a place on this page
    e.preventDefault();
    void go(u, key(u) === key(location) ? 'replace' : 'push');
  });

  // The next place is asked for as soon as a finger or pointer shows intent.
  const warm = (e: Event) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || a.target) return;
    const u = eligible(a);
    if (u && key(u) !== key(location) && !blocked()) void get(u);
  };
  addEventListener('pointerdown', warm, { passive: true, capture: true });
  let hover = 0;
  addEventListener('mouseover', (e) => { clearTimeout(hover); hover = window.setTimeout(() => warm(e), 70); }, { passive: true });

  // Back and Forward. A step that only closed a sheet or the drawer keeps the same address and is not ours.
  addEventListener('popstate', (e) => {
    if (key(location) === shown) return;
    if (!softPlace(location.pathname)) { location.reload(); return; }
    void go(new URL(location.href), 'pop', Number((e.state as { softY?: number } | null)?.softY) || 0);
  });
}
