/**
 * Moving between the sign-in family's own pages without leaving the place. The next page is fetched exactly as a link would
 * (same address, same server rules, same markup), its form takes the old one's place as one step (auth-motion.ts) and the
 * planet never stops turning. Anything unexpected (a redirect elsewhere, an error, a page with a bot check) is an ordinary
 * load. Nothing here decides who may see what: the server has already answered.
 */
import { step } from '@/scripts/auth-motion';

const FAMILY = /^\/(sign-in|sign-up|forgot-password)\/?$/;
type Main = HTMLElement & { /** Addresses this screen already shows by itself (request-access.ts). */ places?: Set<string> };
const here = () => document.querySelector<Main>('.au--world .au__main');
const text = (u: string) => fetch(u, { credentials: 'same-origin', headers: { accept: 'text/html' } }).then(async (r) => (r.ok && new URL(r.url).origin === location.origin && FAMILY.test(new URL(r.url).pathname) ? { url: r.url, html: await r.text() } : null)).catch(() => null);
let ahead: { u: string; at: number; p: ReturnType<typeof text> } | null = null, turn = 0, n = 0;
/** The address of the screen that is showing, without its hash: a hash change is not a move. */
const place = (u: string | Location = location) => String(u).split('#')[0];
let shown = '';
const base = (src: string) => new URL(src, location.href).pathname;

async function styles(doc: Document) {
  const have = new Set([...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].map((l) => l.href)), said = new Set([...document.querySelectorAll('style')].map((s) => s.textContent));
  const waits: Promise<unknown>[] = [];
  doc.querySelectorAll<HTMLElement>('link[rel=stylesheet], head style').forEach((e) => {
    if (e.tagName === 'STYLE') { if (!said.has(e.textContent)) document.head.append(document.importNode(e, true)); return; }
    const href = new URL(e.getAttribute('href')!, location.href).href;
    if (have.has(href)) return;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href;
    waits.push(new Promise((ok, no) => { l.onload = ok; l.onerror = () => { l.remove(); no(new Error('style')); }; })); document.head.append(l);
  });
  await Promise.all(waits);
}

/** Go to a page of the family. `push: false` is for Back and Forward, whose address has already changed. */
export async function authGo(href: string, push = true) {
  const u = new URL(href, location.href), main = here(), mine = ++turn;
  const leave = () => { if (mine !== turn) return; if (push) location.href = u.href; else location.reload(); };
  if (!main || u.origin !== location.origin || !FAMILY.test(u.pathname)) return leave();
  const got = await (ahead?.u === u.href && Date.now() - ahead.at < 5000 ? ahead.p : text(u.href)); ahead = null;
  if (mine !== turn) return;
  const doc = got && new DOMParser().parseFromString(got.html, 'text/html'), next = doc?.querySelector<HTMLElement>('.au--world .au__main');
  if (!got || !doc || !next || next.querySelector('.cf-turnstile')) return leave();
  try { await styles(doc); } catch { return leave(); } // never a form without its looks (a release going out this very second)
  if (mine !== turn) return;

  const typed = [...main.querySelectorAll<HTMLInputElement>('[name=email]')].find((e) => e.getClientRects().length)?.value.trim();
  if (push) history.pushState({ au: 1 }, '', got.url);
  shown = place(); document.title = doc.title;
  next.querySelector('.au__brand')?.remove();
  const parts = [...next.childNodes].map((c) => document.importNode(c, true));
  step(main, () => {
    [...main.childNodes].forEach((c) => { if (!(c instanceof Element && c.matches('.au__brand'))) c.remove(); });
    main.removeAttribute('data-code'); main.removeAttribute('data-asking'); main.places = undefined;
    main.append(...parts);
    // What a page says to itself before its first paint (sign-in opens on the way last used).
    main.querySelectorAll('script:not([type], [src])').forEach((s) => { const c = document.createElement('script'); c.textContent = s.textContent; s.replaceWith(c); });
  });
  if (document.documentElement.dataset.motion === 'fluid') main.querySelectorAll('.au__stack, .au__opts, .au__acts').forEach((e) => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease', fill: 'backwards' }));
  const email = main.querySelector<HTMLInputElement>('[name=email]');
  if (typed && email && !email.value) email.value = typed;
  scrollTo({ top: 0 });
  // The page's own scripts, again for the new form. Shared code is the same copy; what it wires once stays wired once.
  const seen = new Set([...document.querySelectorAll<HTMLScriptElement>('script[type=module][src]')].map((s) => base(s.src)));
  const own = [...doc.querySelectorAll<HTMLScriptElement>('main script[type=module][src], #shell-end ~ script[type=module][src]')].map((s) => base(s.getAttribute('src')!));
  await Promise.all([...new Set(own)].map((p) => new Promise((ok) => { const s = document.createElement('script'); s.type = 'module'; s.src = seen.has(p) || n ? `${p}?v=${++n}` : p; s.onload = ok; s.onerror = () => { if (mine === turn) location.reload(); }; document.body.append(s); s.addEventListener('load', () => s.remove()); })));
  if (mine !== turn || (document.activeElement && document.activeElement !== document.body && main.contains(document.activeElement))) return;
  const h = main.querySelector<HTMLElement>('h1'), to = matchMedia('(hover: hover)').matches ? [...main.querySelectorAll<HTMLElement>('input:not([type=hidden], [type=checkbox], [tabindex="-1"])')].find((e) => e.getClientRects().length) : null;
  if (!to && h) h.tabIndex = -1;
  (to ?? h)?.focus({ preventScroll: true });
}

export function mountAuthSoft() {
  const root = document.documentElement;
  if (root.dataset.auSoft !== undefined || !here()) return;
  root.dataset.auSoft = '';
  const link = (e: Event) => { const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('.au--world .au__main a[href]'); return a && !a.target && a.origin === location.origin && FAMILY.test(a.pathname) ? a : null; };
  document.addEventListener('pointerdown', (e) => { const a = link(e); if (a && e.button === 0 && !a.hasAttribute('data-ask-open') && ahead?.u !== a.href) ahead = { u: a.href, at: Date.now(), p: text(a.href) }; });
  document.addEventListener('click', (e) => {
    const a = link(e);
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (here()?.querySelector('[data-signup] [data-busy]')) return; // the account is being made: its code comes next, here
    void authGo(a.href);
  });
  shown = place();
  addEventListener('popstate', () => { const to = place(); if (here()?.places?.has(to)) { shown = to; return; } if (to !== shown) void authGo(location.href, false); });
}
