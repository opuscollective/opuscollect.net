/** Behaviour of the phone Home playground (/lab/home): the header that steps aside, the kept feed, and the review sheet. */
import { initFeed } from '@/scripts/feed';
import { initOnline } from '@/scripts/online';
import { initLiveRow } from '@/scripts/live-row';
import { setBadge } from '@/lib/badge';
import { motion } from '@/lib/motion';

const root = document.documentElement, KEY = 'opus.lab.home.feed';
const all = <T extends HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const url = (to: Record<string, string>) => { const u = new URL(location.href); for (const k in to) u.searchParams.set(k, to[k]!); return u; };
const DEF: Record<string, Record<string, string>> = { a: { f: 'menu', p: '0', b: 'opus' }, b: { f: 'line', p: '1', b: 'opus' }, c: { f: 'menu', p: '0', b: 'oc' } };

export function initHomeLab(): void {
  if (innerWidth > 960) { wall(); return; }
  dispatchEvent(new CustomEvent('opus:me', { detail: { me: { name: 'Bogo', photo: '/images/bogo-lookaway.jpg', verified: true, handle: 'bogo' }, discord: 'bogo' } }));
  document.querySelector('#app-rail a[href="/account/world"]')?.setAttribute('aria-current', 'page');
  dispatchEvent(new Event('resize')); // the bar's own script places its mark
  if (document.querySelector('[data-hm]')?.getAttribute('data-amount') === 'full') { setBadge('[data-hdr-home]', 3); setBadge('[data-hdr-msg]', 1); } // otherwise asked for with a sign-in only
  initFeed(); initOnline(); initLiveRow(); bars(); feeds(); review();
  addEventListener('hm:top', () => scrollTo({ top: 0, behavior: motion() === 'fluid' ? 'smooth' : 'auto' }));
  // A caption cut at three lines opens where it stands.
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement, cut = t.closest<HTMLElement>('.fp__body');
    if (cut && !t.closest('a') && !cut.classList.contains('is-whole') && cut.scrollHeight > cut.clientHeight + 4) { cut.classList.add('is-whole'); e.stopImmediatePropagation(); return; }
    const ask = t.closest<HTMLButtonElement>('[data-hm-ask]');
    if (ask) { const on = ask.textContent === 'Connect'; ask.textContent = on ? 'Requested' : 'Connect'; }
  }, true);
}

/** Reading down puts the bars away, turning back brings them: transform only, nothing under them moves. */
export function bars() {
  let y = scrollY, from = y, down = false, asked = 0;
  const paint = () => {
    asked = 0;
    const now = Math.max(0, Math.min(scrollY, document.documentElement.scrollHeight - innerHeight)), going = now > y;
    if (going !== down) { down = going; from = y; }
    y = now;
    const foot = now >= document.documentElement.scrollHeight - innerHeight - 24;
    if (now < 72 || (!down && from - now > 10) || foot) root.classList.remove('hm-down');
    else if (down && now - from > 14 && !root.classList.contains('hm-open')) root.classList.add('hm-down');
  };
  addEventListener('scroll', () => { asked ||= requestAnimationFrame(paint); }, { passive: true });
  // Keyboard users never focus something that is out of sight.
  document.addEventListener('focusin', (e) => { if ((e.target as HTMLElement).closest('[data-hm-top], #app-rail, .pdock')) root.classList.remove('hm-down'); });
}

export function feeds() {
  const menu = document.querySelector<HTMLElement>('[data-hm-menu]')!, pick = document.querySelector<HTMLButtonElement>('[data-hm-pick]')!;
  const paint = () => { const f = root.dataset.hmFeed; all('[data-hm-set]').forEach((b) => b.setAttribute(b.role === 'tab' ? 'aria-selected' : 'aria-checked', String(b.dataset.hmSet === f))); };
  const open = (on: boolean) => {
    if (on === !menu.hidden) return;
    pick.setAttribute('aria-expanded', String(on)); root.classList.toggle('hm-open', on);
    if (on) { menu.hidden = false; menu.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true }); } else { menu.hidden = true; }
    if (on && motion() === 'fluid') menu.animate([{ opacity: 0, transform: 'translateX(-50%) scale(.9)' }, { opacity: 1, transform: 'translateX(-50%)' }], { duration: 180, easing: 'cubic-bezier(.2,.75,.25,1)' });
  };
  pick.addEventListener('click', () => { if (root.dataset.hmF === 'menu') open(menu.hidden); else scrollTo({ top: 0, behavior: 'smooth' }); });
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !(e.target as HTMLElement).closest('[data-hm-menu], [data-hm-pick]')) open(false); });
  document.addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    if (e.key === 'Escape') { open(false); pick.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const r = all('[data-hm-menu] button'); r[(r.indexOf(document.activeElement as HTMLElement) + 1) % r.length]?.focus(); }
  });
  all('[data-hm-set]').forEach((b) => b.addEventListener('click', () => {
    root.dataset.hmFeed = b.dataset.hmSet!; try { localStorage.setItem(KEY, b.dataset.hmSet!); } catch { /* private window */ }
    if (!menu.hidden) { open(false); pick.focus({ preventScroll: true }); }
    paint(); scrollTo({ top: 0 }); root.classList.remove('hm-down');
  }));
  paint();
}

function review() {
  const now = (k: string) => root.getAttribute('data-hm-' + k);
  const paint = () => { all('[data-hm-opt]').forEach((b) => { const [k, v] = b.dataset.hmOpt!.split(':'); b.setAttribute('aria-pressed', String(now(k!) === v)); }); const l = document.querySelector('[data-hm-letter]'); if (l) l.textContent = now('x')!.toUpperCase(); };
  all('[data-hm-opt]').forEach((b) => b.addEventListener('click', () => {
    const [k, v] = b.dataset.hmOpt!.split(':') as [string, string], to: Record<string, string> = { [k]: v, ...(k === 'x' ? DEF[v] : {}) };
    if (k === 'n') { location.replace(url(to)); return; }
    for (const s in to) root.setAttribute('data-hm-' + s, to[s]!);
    if (k === 't') { root.dataset.theme = v; root.dataset.themePref = v; }
    history.replaceState(history.state, '', url(to)); paint(); root.classList.remove('hm-down');
    requestAnimationFrame(() => dispatchEvent(new Event('resize')));
  }));
  paint();
}

/** A wide window: the three, side by side, each a real phone-sized page. */
function wall() {
  const box = document.querySelector<HTMLElement>('[data-hm-wall]')!; root.classList.add('hm-wide'); box.hidden = false;
  for (const [x, name] of [['a', 'Familiar Social'], ['b', 'Opus Native'], ['c', 'Content First']]) {
    const f = document.createElement('figure'), i = document.createElement('iframe'), c = document.createElement('figcaption');
    i.src = url({ x: x!, ...DEF[x!] }).href; i.title = name!; c.textContent = x!.toUpperCase() + '  ' + name; f.append(c, i); box.append(f);
  }
}
