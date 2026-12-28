/**
 * Moving between a profile's four tabs: a press, the arrow keys, or a finger that carries the next one in. Each tab keeps
 * its own place, and coming Back to a profile returns to the exact tab, tiles and row that were left (in this page's
 * memory only, for ten minutes). The finger owns the pane: it follows 1:1 and lets go into a short, settled glide.
 */
import { landing, settle, tabOf, PROFILE_TABS, type ProfileTab } from '@/lib/profile-tabs';
import { arrived, markTab as mark, onLeave, panesOf as panes, profilePage as page } from '@/scripts/interact/profile-place';
import { dur, motion } from '@/lib/motion';

export function initTabs(): void {
  const op = page(), bar = op?.querySelector<HTMLElement>('[data-pft]'); if (!op || !bar) return;
  const nav = bar.closest<HTMLElement>('.pft')!, host = op.querySelector<HTMLElement>('[data-panes]')!, pans = panes(op);
  const line = bar.querySelector<HTMLElement>('.pft__on')!, btns = [...bar.querySelectorAll<HTMLButtonElement>('[data-tab]')];
  const ids = PROFILE_TABS.map((t) => t.id);
  const y: Record<string, number> = arrived();
  let now: ProfileTab = 'posts';
  const stick = () => parseFloat(getComputedStyle(nav).top) || 0;
  /** The scroll at which the tab bar reaches the top and stays there. */
  const barAt = () => Math.round(op.getBoundingClientRect().top + scrollY + nav.offsetTop - stick());
  const write = (id: ProfileTab) => { const url = location.pathname + location.search + (id === 'posts' ? '' : '#' + id); if (url !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', url); };
  const jump = (to: number) => window.scrollTo({ top: to, behavior: 'instant' as ScrollBehavior });
  onLeave(op.dataset.who ?? '', () => {
    if (!op.isConnected) return null;
    const g = op.querySelector<HTMLElement>('[data-grid]'), f = op.querySelector<HTMLElement>('[data-pfeed] [data-feed-list]');
    return { at: Date.now(), tab: now, y: { ...y, [now]: scrollY }, grid: g?.innerHTML ?? '', next: g?.dataset.next ?? '', top: scrollY, view: op.dataset.pv ?? '', feed: f?.dataset.read !== undefined ? f.innerHTML : '', feedNext: f?.dataset.next ?? '' };
  });

  const show = (id: ProfileTab, how: 'init' | 'tap' | 'pop') => {
    if (id === now && how !== 'init') return;
    const from = ids.indexOf(now), to = ids.indexOf(id), at = scrollY, edge = barAt();
    if (how !== 'init') y[now] = at;
    now = id; mark(op, id);
    if (how === 'init') return;
    jump(landing(at, edge, y[id]));
    if (how === 'tap') write(id);
    if (motion() === 'fluid') pans.get(id)?.animate([{ opacity: 0, transform: `translateX(${to > from ? 18 : -18}px)` }, { opacity: 1, transform: 'none' }], { duration: dur(210), easing: 'cubic-bezier(.2,.75,.25,1)' });
  };
  bar.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-tab]'); if (!b) return;
    // The tab you are in, pressed again, goes to its top, as the app's own tabs do.
    if (b.dataset.tab === now) { const t = barAt(); if (scrollY > t) window.scrollTo({ top: t, behavior: motion() === 'fluid' ? 'smooth' : 'auto' }); return; }
    show(b.dataset.tab as ProfileTab, 'tap');
  });
  bar.addEventListener('keydown', (e) => {
    const i = btns.indexOf(document.activeElement as HTMLButtonElement); if (i < 0) return;
    const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? btns.length - 1 : -2;
    if (j === -2) return;
    e.preventDefault(); const t = btns[(j + btns.length) % btns.length]!; show(t.dataset.tab as ProfileTab, 'tap'); t.focus({ preventScroll: true });
  });
  op.addEventListener('click', (e) => {
    const g = (e.target as Element).closest<HTMLElement>('[data-goto]'); if (!g) return;
    const t = tabOf(g.dataset.goto!); if (!t) return;
    show(t, 'tap'); window.scrollTo({ top: barAt(), behavior: motion() === 'fluid' ? 'smooth' : 'auto' });
  });
  addEventListener('hashchange', () => { if (op.isConnected) { const t = tabOf(location.hash); if (t || !location.hash) show(t ?? 'posts', 'pop'); } });
  show(tabOf(location.hash) ?? 'posts', 'init');
  // The bar takes the page's ground only while it holds the top.
  let f = 0; const stuck = () => { f = 0; if (op.isConnected) nav.classList.toggle('is-stuck', scrollY > 0 && scrollY >= barAt() - 0.5); };
  addEventListener('scroll', () => { if (!f) f = requestAnimationFrame(stuck); }, { passive: true }); stuck();

  // ----- a finger carries the next tab in -----
  let id = -1, x0 = 0, y0 = 0, dx = 0, vx = 0, tx = 0, lt = 0, locked = false, wide = 1, side: -1 | 1 | 0 = 0, peek: HTMLElement | null = null, land = 0, busy = false, dragged = 0;
  const put = (el: HTMLElement, v: number) => { el.style.transform = v ? `translate3d(${v}px,0,0)` : ''; };
  const follow = () => {
    const cur = pans.get(now)!, i = ids.indexOf(now), s = dx < 0 ? 1 : dx > 0 ? -1 : 0;
    if (s !== side) {
      if (peek) { peek.hidden = true; peek.classList.remove('is-peek'); peek.removeAttribute('style'); peek = null; }
      side = s as -1 | 0 | 1; const n = side ? pans.get(ids[i + side] as ProfileTab) : undefined;
      if (n) { peek = n; land = landing(scrollY, barAt(), y[ids[i + side]!]); n.classList.add('is-peek'); n.style.top = scrollY - land + 'px'; n.hidden = false; }
    }
    // Past the first and the last there is nothing to come: the pane gives a little and holds.
    const d = peek ? dx : dx * 0.22;
    put(cur, d); if (peek) put(peek, d + side * wide);
    line.style.setProperty('--d', String(peek ? -d / wide : -d / wide / 3));
  };
  const end = (cancel: boolean) => {
    const cur = pans.get(now)!, go = !cancel && peek ? settle(dx, vx, wide) : 0, i = ids.indexOf(now), p = peek, s = side, to = go === s && p ? -s * wide : 0;
    locked = false; id = -1; busy = true; dragged = Date.now();
    const at = peek ? dx : dx * 0.22, ms = motion() === 'fluid' ? Math.max(120, Math.min(260, (Math.abs(to - at) / wide) * 320)) : 0;
    const ease = 'cubic-bezier(.22,.8,.3,1)';
    line.classList.add('is-settling'); line.style.setProperty('--ms', ms + 'ms'); line.style.setProperty('--d', String(to ? s : 0));
    const a = cur.animate([{ transform: `translate3d(${at}px,0,0)` }, { transform: `translate3d(${to}px,0,0)` }], { duration: ms, easing: ease, fill: 'forwards' });
    const b = p?.animate([{ transform: `translate3d(${at + s * wide}px,0,0)` }, { transform: `translate3d(${to ? 0 : s * wide}px,0,0)` }], { duration: ms, easing: ease, fill: 'forwards' });
    let over = false;
    const done = () => {
      if (over) return; over = true; busy = false; side = 0; peek = null;
      if (p) { p.classList.remove('is-peek'); p.removeAttribute('style'); }
      cur.removeAttribute('style');
      if (to) { y[now] = scrollY; now = ids[i + s] as ProfileTab; mark(op, now); jump(land); write(now); } else mark(op, now);
      a.cancel(); b?.cancel();
      line.classList.remove('is-settling'); line.style.removeProperty('--d');
      near();
    };
    a.finished.then(done, done); setTimeout(done, ms + 200);
  };
  host.addEventListener('pointerdown', (e) => {
    // The screen's own edges belong to the system's Back gesture; a slider keeps its own drag.
    if (e.pointerType !== 'touch' || !e.isPrimary || busy || e.clientX < 22 || e.clientX > innerWidth - 22) return;
    if ((e.target as Element).closest('[role="slider"], input, .pn-flt, [data-car-row]')) return;
    id = e.pointerId; x0 = tx = e.clientX; y0 = e.clientY; lt = e.timeStamp; dx = vx = 0; locked = false; wide = host.clientWidth || 1;
  });
  host.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!locked) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { id = -1; return; }
      if (Math.abs(mx) < 10 || Math.abs(mx) < Math.abs(my) * 1.3) return;
      locked = true; x0 = e.clientX; host.setPointerCapture(id);
    }
    const dt = Math.max(1, e.timeStamp - lt); vx = vx * 0.4 + ((e.clientX - tx) / dt) * 0.6; tx = e.clientX; lt = e.timeStamp;
    dx = Math.max(-wide, Math.min(wide, e.clientX - x0)); follow();
  });
  const up = (cancel: boolean) => (e: PointerEvent) => { if (e.pointerId !== id) return; if (locked) { if (e.timeStamp - lt > 90) vx = 0; end(cancel); } id = -1; };
  host.addEventListener('pointerup', up(false)); host.addEventListener('pointercancel', up(true));
  // The finger that carried a tab in never also opens what it lifted from.
  host.addEventListener('click', (e) => { if (Date.now() - dragged < 350) { e.preventDefault(); e.stopPropagation(); } }, true);

  // ----- more posts as the end nears -----
  const grid = op.querySelector<HTMLElement>('[data-grid]'), more = op.querySelector<HTMLElement>('[data-grid-more]');
  let reading = false, failed = false;
  const say = (html: string) => { if (more) { more.innerHTML = html; more.hidden = !html; } };
  const load = async () => {
    if (!grid?.dataset.next || reading || failed) return;
    reading = true; say('<i class="skel"></i><i class="skel"></i><i class="skel"></i>');
    try {
      const r = await fetch(grid.dataset.src + '&cursor=' + encodeURIComponent(grid.dataset.next), { credentials: 'same-origin' });
      if (!r.ok) throw new Error();
      const j = (await r.json()) as { html: string; next: string | null };
      const t = document.createElement('template'); t.innerHTML = j.html;
      const has = new Set([...grid.children].map((c) => (c as HTMLElement).dataset.key));
      [...t.content.children].forEach((c) => { if (!has.has((c as HTMLElement).dataset.key)) grid.append(c); });
      if (j.next) grid.dataset.next = j.next; else delete grid.dataset.next;
      say('');
    } catch {
      failed = true; say('<p>More posts didn’t load. <button type="button" class="btn-app btn-app--soft btn-app--sm">Try again</button></p>');
      more?.querySelector('button')?.addEventListener('click', () => { failed = false; void load(); });
    }
    reading = false; near();
  };
  const near = () => { if (op.isConnected && now === 'posts' && !grid?.hidden && grid?.dataset.next && !reading && !failed && grid.getBoundingClientRect().bottom < innerHeight + 900) void load(); };
  addEventListener('scroll', near, { passive: true }); near();
}
