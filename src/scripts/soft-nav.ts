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
  pathOf(u: string): string; scan(d?: Document): HTMLScriptElement[]; reset(): void; leave(): void; stale(): boolean; exact: string[]; ever: Record<string, 1>;
  /** How the page that is showing was reached without a load: a new step, in place, or by Back / Forward. */
  arrived?: 'push' | 'replace' | 'pop';
}
const S = (window as unknown as { __soft?: Soft }).__soft;

const key = (u: URL | Location) => u.pathname + u.search;
// Every step of history belongs to the page that was showing when it was made: `softId` in its state. A page's own
// steps (a sheet, the drawer, World's Sessions and profile card) carry the same id, so Back within a page is the
// page's business and Back to another page is ours.
const DOC = Math.random().toString(36).slice(2, 8);
const idNow = () => DOC + ':' + (S?.count ?? 0);
const stamp = (st: unknown) => (st === null || st === undefined || (typeof st === 'object' && !Array.isArray(st)) ? { ...((st as object | null) ?? {}), softId: idNow() } : st);
let ours = false;
let shown = key(location);          // the address whose content is in <main>
let claimed = '';                   // the address being gone to: never given up as a guess
let run = 0;                        // the latest request wins
const ready = new Map<string, { at: number; stop: AbortController; got?: boolean; p: Promise<{ doc: Document; url: URL } | null> }>();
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
  const stop = new AbortController();
  const p = fetch(u.href, { signal: stop.signal, headers: { accept: 'text/html' }, credentials: 'same-origin' }).then(async (r) => {
    const url = new URL(r.url);
    if (!r.ok || url.origin !== location.origin || !softPlace(url.pathname) || !(r.headers.get('content-type') ?? '').includes('text/html')) return null;
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    if (!doc.getElementById('main') || !doc.getElementById('shell-end') || !doc.querySelector('#app-rail')) return null;
    url.hash = u.hash;
    return { doc, url };
  }).catch(() => null);
  const row: { at: number; stop: AbortController; got?: boolean; p: typeof p } = { at: Date.now(), stop, p };
  ready.set(k, row);
  void p.then(() => { row.got = true; });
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

async function scripts(list: HTMLScriptElement[], urls: Map<HTMLScriptElement, string>, live: () => boolean): Promise<void> {
  const here = (s: HTMLScriptElement) => s.ownerDocument === document && s.isConnected; // inside the new <main>, now in the page
  const kind = (s: HTMLScriptElement) => { const t = s.getAttribute('type') ?? ''; return t === 'module' ? 'module' : t === '' || t === 'text/javascript' ? 'classic' : 'data'; };
  // As on a load: the plain scripts written into the page run first, where they stand (some read their own place in
  // the page), then the modules in the order the server wrote them.
  for (const s of list) {
    if (kind(s) !== 'classic' || !live()) continue;
    try {
      const n = document.createElement('script');
      for (const a of s.attributes) n.setAttribute(a.name, a.value);
      if (s.src) { n.async = false; await new Promise<void>((res) => { n.onload = n.onerror = () => res(); if (here(s)) s.replaceWith(n); else document.body.appendChild(n); }); }
      else { n.textContent = s.textContent; if (here(s)) s.replaceWith(n); else { document.body.appendChild(n); n.remove(); } }
    } catch (err) { console.error(err); }
  }
  for (const s of list) {
    if (kind(s) !== 'module' || !live()) continue; // the member has already moved on: this page's scripts are not started
    try {
      if (s.src) await import(/* @vite-ignore */ urls.get(s)!);
      else {
        const b = URL.createObjectURL(new Blob([s.textContent ?? ''], { type: 'text/javascript' }));
        S!.pages!.push(b);
        await import(/* @vite-ignore */ b);
      }
    } catch (err) { console.error(err); }
  }
}

/** The bars follow the page: where you are, Menu or Back, the title. Their own handlers stay as they are. */
function shell(doc: Document, url: URL): void {
  const pair = (sel: string) => { const a = [...document.querySelectorAll(sel)], b = [...doc.querySelectorAll(sel)]; return a.length === b.length ? a.map((el, i) => [el, b[i]!] as const) : []; };
  dispatchEvent(new CustomEvent('opus:rail', { detail: url.pathname })); // narrow in Messages and World, the member's own choice elsewhere
  for (const [a, b] of pair('#app-rail a')) { const c = b.getAttribute('aria-current'); if (c) a.setAttribute('aria-current', c); else a.removeAttribute('aria-current'); }
  // Sessions is World's page with ?show=sessions, a static file that always says World: the bar is told here, before anything is drawn.
  if (url.searchParams.get('show') === 'sessions' && document.querySelector('#app-rail a[href="/world"][aria-current]')) {
    document.querySelector('#app-rail a[href="/world"]')!.removeAttribute('aria-current');
    document.querySelector('#app-rail [data-rail-sessions]')?.setAttribute('aria-current', 'page');
  }
  for (const [a, b] of pair('[data-mtop] [data-mtop-back], [data-mtop] [data-mtop-me], [data-mtop] .mtop__t')) {
    (a as HTMLElement).hidden = (b as HTMLElement).hidden;
    for (const n of ['href', 'data-label']) { const v = b.getAttribute(n); if (v !== null) a.setAttribute(n, v); }
    if (a.matches('[data-mtop-title]')) a.textContent = b.textContent;
  }
  // Ask Opus is drawn on some pages only.
  const had = document.querySelector<HTMLElement>('[data-oa-launch]');
  if (had) had.hidden = !doc.querySelector('[data-oa-launch]');
}

// Where the member is among the places of the navigation, top to bottom (left to right on phones): the side a page arrives from.
const railAt = (): number => [...document.querySelectorAll('#app-rail a.rail__i[href]:not(.rail__brand)')].findIndex((a) => a.hasAttribute('aria-current'));
let at = -1, inT = 0;
// Where each tab was left, for this visit only (never stored).
const tabY = new Map<string, number>();

async function go(u: URL, how: 'push' | 'replace' | 'pop', y = 0): Promise<void> {
  const me = ++run, root = document.documentElement;
  root.classList.add('is-going');
  claimed = key(u);
  // The press is seen before the work starts: a page already fetched would otherwise be put in within the same task as the
  // click, and the mark of where you are would wait for all of it. One frame, and never more than 50 ms (a hidden tab draws none).
  const seen = how === 'pop' ? null : new Promise<void>((res) => { requestAnimationFrame(() => setTimeout(res)); setTimeout(res, 50); });
  const got = await get(u);
  await seen;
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
  if (me !== run) { warmed.forEach((l) => l.remove()); return; }
  const main = document.getElementById('main')!;
  const fresh = document.adoptNode(doc.getElementById('main')!);

  const swap = async () => {
    const y0 = scrollY;
    dispatchEvent(new CustomEvent('opus:going')); // the shell puts away what a load would have closed (the More menu)
    S!.leave(); // what the page does as it is left (World remembers its camera and lists)
    S!.reset();
    S!.count++;
    ours = true;
    try {
      const id = idNow();
      if (how === 'push') { history.replaceState({ ...(history.state ?? {}), softY: y0 }, ''); history.pushState({ soft: 1, softId: id }, '', url.pathname + url.search); }
      else if (how === 'replace') history.replaceState({ soft: 1, softId: id }, '', url.pathname + url.search);
      else history.replaceState({ ...(history.state ?? {}), softId: id }, '');
    } finally { ours = false; }
    S!.arrived = how;
    S!.pages = [...urls.values()].map((h) => h.split('?')[0]!);
    S!.exact = [...urls.values()];
    for (const p of S!.pages) S!.ever[p] = 1;
    (document.activeElement as HTMLElement | null)?.blur?.();
    main.replaceChildren(...fresh.childNodes);
    document.title = doc.title;
    shell(doc, url);
    done();
    // The page is in place and not yet scrolled: a list that had loaded more puts it back now, so Back lands where it was (feed.ts).
    dispatchEvent(new CustomEvent('opus:put', { detail: { how } }));
    // The arrival starts in the same frame the new page is put in, so it is never seen standing still first.
    const to = railAt();
    main.style.setProperty('--dir', to >= 0 && at >= 0 && to < at ? '-1' : '1');
    if (to >= 0) at = to;
    main.classList.remove('is-in'); void main.offsetWidth; main.classList.add('is-in');
    clearTimeout(inT); inT = window.setTimeout(() => main.classList.remove('is-in'), 900);
    shown = key(location);
    root.classList.remove('is-going', 'fl-away', 'kb-open');
    const target = url.hash.length > 1 ? document.getElementById(decodeURIComponent(url.hash.slice(1))) : null;
    const b = root.style.scrollBehavior; root.style.scrollBehavior = 'auto';
    // An address that points at a part of the page (the bell's "For you"): a step within the page, taken in place of this
    // entry, is what makes the browser treat that part as the target (:target) and bring it into view.
    if (target && how !== 'pop') { try { location.replace(url.hash); history.replaceState({ soft: 1, softId: idNow() }, ''); } catch { target.scrollIntoView(); } } else scrollTo(0, y);
    root.style.scrollBehavior = b;
    // The page's scripts, in the order the server wrote them. The picture of the new page waits for them, briefly.
    const ran = scripts(list, urls, () => me === run).then(() => {
      warmed.forEach((l) => l.remove());
      if (me !== run) return;
      if (how === 'pop' && y) scrollTo(0, y);
      noteRecent(); // a place worth coming back to is filed, as on a load
      dispatchEvent(new CustomEvent('opus:page', { detail: { path: location.pathname } }));
      dispatchEvent(new CustomEvent('opus:me-refresh')); // the counts on the bars, asked again as a load would
    });
    await Promise.race([ran, new Promise((res) => setTimeout(res, 400))]);
  };

  // No picture of the old page is cross-faded (Bogo 2026-12-17: it felt sloppy between tabs). The new page is simply
  // there and arrives like a screen of the materials playground: it comes in from the side you moved towards and its
  // parts rise one after another (global.css, `#main.is-in`). The bars never move.
  try { await swap(); } catch (err) { console.error(err); if (shown !== key(url)) location.assign(url.href); return; }
}

export function initSoftNav(): void {
  if (!S?.on || !document.getElementById('shell-end') || !document.querySelector('#app-rail')) return;
  S.scan().forEach((s) => { if (s.src) seenScripts.add(S.pathOf(s.src)); });
  at = railAt();

  const blocked = () => S.guarded || !!document.querySelector('dialog[open]') || document.documentElement.matches('.is-uploading') || !!document.querySelector('[data-uploading]');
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
    // The tabs behave as an app's do (Bogo 2026-12-18: "Preserve scroll position and state independently across tabs"):
    // each tab is returned to where it was left, and a tap on the tab you are in goes back to its top.
    if (a.closest('#app-rail') && a.classList.contains('rail__i')) {
      if (key(u) === key(location)) { scrollTo({ top: 0, behavior: document.documentElement.dataset.motion === 'fluid' ? 'smooth' : 'auto' }); return; }
      tabY.set(key(location), scrollY);
      void go(u, 'push', tabY.get(key(u)) ?? 0);
      return;
    }
    void go(u, key(u) === key(location) ? 'replace' : 'push');
  });

  // The next place is asked for as soon as a finger, a resting pointer or the keyboard shows intent: one place at a
  // time. A place passed over is given up, and nothing is fetched ahead for someone saving data or on a very slow line.
  // Opening a conversation marks it read, so a conversation is only ever fetched by really going there.
  const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const READS = /^\/messages\/(g\/)?[\w-]+$/;
  let guess = '';
  const drop = () => { const r = guess ? ready.get(guess) : null; if (r && !r.got && guess !== claimed) { r.stop.abort(); ready.delete(guess); } guess = ''; };
  const warm = (e: Event, sure: boolean) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || a.target || a.closest('[data-ms]') || net?.saveData || /2g/.test(net?.effectiveType ?? '')) return; // Messages moves between its own conversations itself
    const u = eligible(a);
    if (!u || key(u) === key(location) || READS.test(u.pathname) || blocked()) return;
    if (guess !== key(u)) drop();
    guess = sure ? '' : key(u);
    void get(u);
  };
  addEventListener('pointerdown', (e) => warm(e, true), { passive: true, capture: true });
  let hover = 0;
  const soon = (e: Event, ms: number) => { clearTimeout(hover); hover = window.setTimeout(() => warm(e, false), ms); };
  addEventListener('mouseover', (e) => soon(e, 80), { passive: true });
  addEventListener('focusin', (e) => { if ((e.target as Element).matches?.('a[href]:focus-visible')) soon(e, 180); });
  // The browser's own fetching ahead of the navigation (BaseLayout) would ask for the same places a second time.
  document.querySelectorAll('script[type="speculationrules"]').forEach((x) => x.remove());

  // A page's own steps of history are stamped with the page they belong to (see softId above).
  const H = history, push = H.pushState.bind(H), rep = H.replaceState.bind(H);
  // A page that has been left cannot move the address any more (World writes its filters into it a moment after a change).
  H.pushState = (st: unknown, t: string, u?: string | URL | null) => { if (!ours && S.stale()) return; push(ours ? st : stamp(st), t, u); shown = key(location); };
  H.replaceState = (st: unknown, t: string, u?: string | URL | null) => { if (!ours && S.stale()) return; rep(ours ? st : stamp(st), t, u); shown = key(location); };
  try { rep(stamp(H.state), ''); } catch { /* keep going */ }

  // Back and Forward. A step made by the page that is showing (a sheet, the drawer, a tab inside World) is not ours.
  addEventListener('popstate', (e) => {
    const st = e.state as { softId?: string; softY?: number } | null;
    if (st?.softId === idNow()) { shown = key(location); return; }
    if (!st?.softId && key(location) === shown) return;
    if (!softPlace(location.pathname)) { location.reload(); return; }
    void go(new URL(location.href), 'pop', Number(st?.softY) || 0);
  });
}
