/**
 * Home's behaviour. Jump back in is a tab row: tap, swipe or arrow through the tiles; the chosen one grows, its panel
 * opens beneath with what can be done there, and its picture becomes the page's light (two layers cross-fading; opacity
 * only, nothing blurred while it moves). Places opened on this device (src/scripts/recent.ts) join the row after the
 * member's own. Times are drawn in the viewer's clock. Everything follows the Motion setting through the `--m-*` tokens.
 */
import { initPlayers, pauseAll } from './demo-player';
import { readRecent, forgetRecent, type Recent } from './recent';
import { glide } from '@/lib/motion';

const root = document.querySelector<HTMLElement>('[data-home]');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const cssUrl = (u: string) => u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16));

function jump(sec: HTMLElement) {
  const strip = sec.querySelector<HTMLElement>('[data-strip]')!, panels = sec.querySelector<HTMLElement>('[data-panels]')!;
  const amb = root?.querySelector<HTMLElement>('[data-amb]');
  const layers = amb ? Array.from(amb.querySelectorAll<HTMLElement>('i')) : [];
  let layer = 0, cur = 0;
  const tiles = () => Array.from(strip.querySelectorAll<HTMLElement>('[data-tile]'));
  const light = (img: string) => {
    if (!layers.length) return;
    const next = layers[(layer = 1 - layer)]!, prev = layers[1 - layer]!;
    next.style.backgroundImage = img ? 'url("' + cssUrl(img) + '")' : 'none';
    next.classList.toggle('is-on', !!img); prev.classList.remove('is-on');
  };
  const select = (i: number, focus = false) => {
    const all = tiles(); if (!all[i]) return;
    if (i !== cur) pauseAll();
    cur = i;
    all.forEach((t, n) => { const on = n === i; t.classList.toggle('is-on', on); t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    Array.from(panels.children).forEach((p, n) => { (p as HTMLElement).hidden = n !== i; });
    const t = all[i]!;
    // Keep the chosen tile in view without moving the page: scroll the row only.
    const left = t.offsetLeft - strip.offsetLeft - 16, right = left + t.offsetWidth + 64;
    if (left < strip.scrollLeft) strip.scrollTo({ left, behavior: glide() });
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollTo({ left: right - strip.clientWidth, behavior: glide() });
    light(t.dataset.img || '');
    if (focus) t.focus({ preventScroll: true });
  };
  strip.addEventListener('click', (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tile]'); if (t) select(tiles().indexOf(t)); });
  strip.addEventListener('keydown', (e) => {
    const n = tiles().length, k = e.key;
    const to = k === 'ArrowRight' ? Math.min(n - 1, cur + 1) : k === 'ArrowLeft' ? Math.max(0, cur - 1) : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
    if (to >= 0) { e.preventDefault(); select(to, true); }
  });

  // Places opened on this device, after the member's own. Each is a link the member already followed; nothing is fetched.
  const uid = root?.dataset.uid || '';
  const have = new Set(Array.from(panels.querySelectorAll<HTMLAnchorElement>('a[href]')).map((a) => a.getAttribute('href')!.split('?')[0]));
  const room = Math.max(0, 10 - tiles().length);
  const KIND: Record<Recent['kind'], string> = { profile: 'Profile', studio: 'Studio', demo: 'Sound', session: 'Session' };
  const acts = (r: Recent) => {
    const a = (label: string, href: string, ghost = true) => '<a class="btn-app' + (ghost ? ' btn-app--ghost' : '') + '" href="' + esc(href) + '">' + label + '</a>';
    if (r.kind === 'profile') return a('View profile', r.href, false) + (r.handle ? '<button class="btn-app btn-app--ghost" type="button" data-message-handle="' + esc(r.handle) + '">Message</button>' : '');
    if (r.kind === 'studio') return a('View studio', r.href, false) + (r.id ? a('Open a session here', '/sessions/new?kind=place&studio=' + encodeURIComponent(r.id)) : '');
    if (r.kind === 'demo') return a('Listen', r.href, false);
    return a('Open session', r.href, false);
  };
  readRecent(uid).filter((r) => !have.has(r.href.split('?')[0]!)).slice(0, room).forEach((r) => {
    const i = tiles().length;
    const t = document.createElement('button');
    t.type = 'button'; t.className = 'hj-t' + (r.kind === 'profile' ? ' hj-t--round' : ''); t.id = 'hj-t' + i;
    t.setAttribute('role', 'tab'); t.setAttribute('aria-selected', 'false'); t.setAttribute('aria-controls', 'hj-p' + i); t.tabIndex = -1;
    t.dataset.tile = ''; t.dataset.img = r.img || '';
    t.innerHTML = '<span class="hj-t__pic' + (r.img ? '' : ' hj-t__pic--none') + '"' + (r.img ? ' style="background-image:url(&quot;' + esc(cssUrl(r.img)) + '&quot;)"' : '') + '>' + (r.img ? '' : '<span class="person__pic st-blank"></span>') + '</span><span class="hj-t__t">' + esc(r.title) + '</span><span class="hj-t__d">' + KIND[r.kind] + '</span>';
    const p = document.createElement('article');
    p.className = 'hj-p'; p.id = 'hj-p' + i; p.hidden = true; p.dataset.panel = ''; p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', t.id);
    p.innerHTML = '<h3 class="hj-p__t">' + esc(r.title) + '</h3><p class="hj-p__d">' + esc([KIND[r.kind], r.sub].filter(Boolean).join(' · ')) + '</p><div class="hj-p__acts">' + acts(r)
      + '<button class="hj-p__x" type="button" data-forget>Remove from this row</button></div>';
    p.querySelector('[data-forget]')!.addEventListener('click', () => { forgetRecent(uid, r.href); const at = tiles().indexOf(t); t.remove(); p.remove(); select(Math.max(0, at - 1), true); });
    strip.append(t); panels.append(p);
  });

  const first = tiles()[0];
  if (first) light(first.dataset.img || '');
}

if (root) {
  const sec = root.querySelector<HTMLElement>('[data-jump]');
  if (sec) jump(sec);
  if (root.querySelector('[data-player]')) initPlayers();

  // Requests | Sessions: one at a time on phones, side by side from tablets up (CSS decides; this only flips the phone view).
  const agenda = root.querySelector<HTMLElement>('[data-agenda]');
  agenda?.querySelectorAll<HTMLButtonElement>('[data-seg]').forEach((b) => b.addEventListener('click', () => {
    agenda.dataset.show = b.dataset.seg!;
    agenda.querySelectorAll<HTMLButtonElement>('[data-seg]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  }));

  // Times in the viewer's own clock; the Line's cities in theirs.
  const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  root.querySelectorAll<HTMLElement>('time[data-at]').forEach((el) => { const at = Number(el.dataset.at); if (at) { el.textContent = day.format(at); el.setAttribute('datetime', new Date(at).toISOString()); } });
  const clocks = Array.from(root.querySelectorAll<HTMLElement>('time[data-tz]'));
  const tick = () => clocks.forEach((el) => { try { el.textContent = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: el.dataset.tz }).format(Date.now()); } catch { el.textContent = ''; } });
  if (clocks.length) { tick(); setInterval(() => { if (!document.hidden) tick(); }, 30_000); }

  // Opening Home is reading it: everything except what still waits for an answer is marked read after a moment.
  // Home is the landing now, so "seen" waits until the list itself has been on screen for a moment.
  const list = root.querySelector<HTMLElement>('[data-notes]');
  if (list && 'IntersectionObserver' in window) {
    let timer = 0;
    const io = new IntersectionObserver(([en]) => {
      clearTimeout(timer);
      if (en?.isIntersecting) timer = window.setTimeout(() => { io.disconnect(); fetch('/api/notifications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'seen' }) }).catch(() => {}); }, 1500);
    }, { threshold: 0.5 });
    io.observe(list);
  }
  root.querySelectorAll<HTMLAnchorElement>('[data-note]').forEach((a) => a.addEventListener('click', () => {
    fetch('/api/notifications', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'read', id: a.dataset.note }) }).catch(() => {});
  }));
  // The bell on phones lands on #for-you: show Requests when it is the hidden half.
  const showReq = () => { if (agenda?.querySelector('[data-col="req"]')) { agenda.dataset.show = 'req'; agenda.querySelectorAll<HTMLButtonElement>('[data-seg]').forEach((o) => o.setAttribute('aria-pressed', String(o.dataset.seg === 'req'))); } };
  if (location.hash === '#for-you') showReq();
  // Capture, so Requests is the visible half before the top bar's own handler scrolls to it.
  document.addEventListener('click', (e) => { if ((e.target as HTMLElement | null)?.closest?.('[data-mtop-bell]')) showReq(); }, true);
}
export {};
