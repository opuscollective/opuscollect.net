/**
 * The side bar being refined on a look (/lab/sidebar): the chosen icon family and how it carries colour, and Create, which
 * opens out of its own circle into a menu and folds back into it (or, for comparison, a plain menu or a fan). Loaded by
 * the shell only where a look is worn, which happens on preview and local builds alone; the product's own bar and its
 * Create menu are untouched underneath and come back with "As it was".
 *
 * Create here is a second drawing of the existing menu (`#rail-create`): its rows are read from it each time it opens, and
 * pressing one presses the original, so what can be made is decided in one place.
 */
import { BOX, FAMILIES, FIT, type Family, type IconKey } from '@/data/lab/nav-icons';
import { TILE_ART } from '@/data/lab/tile-art';
import { arc } from '@/lib/fan';
import { gridStep } from '@/lib/quick-actions-html';

const root = document.documentElement, rail = document.querySelector<HTMLElement>('#app-rail');
const on = () => root.dataset.lkBar === 'b';
const family = (): Family => { const f = root.dataset.lkIcon as Family; return f in FAMILIES ? f : 'opus'; };

// ---------- icons ----------
function draw(svg: SVGElement, key: IconKey, which: 0 | 1) {
  const f = family(), hue = root.dataset.lkHue, own = (hue === 'tile' || (hue === 'opus' && which)) && root.dataset.lkArt === 'own' && svg.closest('[data-go]') ? TILE_ART[key] : undefined;
  const box = own ? 24 : BOX[f], [s, x, y] = own ? [1, 0, 0] : (FIT[f][key] ?? [1, 0, 0]);
  svg.innerHTML = own ?? FAMILIES[f][key][which];
  svg.setAttribute('viewBox', `0 0 ${box} ${box}`);
  svg.classList.add('nv');
  svg.style.cssText = `--nb:${box};--ns:${s};--nx:${(x / 24) * 100}%;--ny:${(y / 24) * 100}%`;
}
const icon = (key: IconKey) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('aria-hidden', 'true'); draw(s, key, 0); return s; };
const was = new Map<SVGElement, [string, string]>();
function icons() {
  if (!rail) return;
  const all: [SVGElement | null, IconKey, 0 | 1][] = [];
  for (const k of ['home', 'search', 'world', 'sounds', 'sessions', 'messages', 'bell'] as IconKey[]) { all.push([rail.querySelector('.ri--o.ri--' + k), k, 0], [rail.querySelector('.ri--f.ri--' + k), k, 1]); }
  all.push([rail.querySelector('.rail__create svg'), 'plus', 0], [rail.querySelector('.rail__tog svg'), 'pane', 0], [rail.querySelector('.rail__more svg.ri'), 'more', 0]);
  // The phone's top bar carries two of the same places.
  all.push([document.querySelector('.mtop [data-mtop-bell] svg'), 'bell', 0], [document.querySelector('.mtop a[href="/messages"] svg'), 'messages', 0]);
  for (const [svg, key, which] of all) {
    if (!svg) continue;
    if (on()) { if (!was.has(svg)) was.set(svg, [svg.innerHTML, svg.getAttribute('viewBox')!]); draw(svg, key, which); }
    else if (was.has(svg)) { const [html, box] = was.get(svg)!; svg.innerHTML = html; svg.setAttribute('viewBox', box); svg.classList.remove('nv'); svg.style.cssText = ''; }
  }
}

// ---------- Create ----------
const btn = rail?.querySelector<HTMLButtonElement>('[data-rail-create]') ?? null;
const source = document.querySelector<HTMLElement>('#rail-create');
const keyOf = (el: Element): IconKey => { const h = el.getAttribute('href') ?? ''; return el.matches('[data-create-post]') ? 'post' : /^\/(sounds|demos)/.test(h) ? 'sounds' : h.startsWith('/works') ? 'work' : h.startsWith('/sessions') ? 'sessions' : 'opp'; };
/** A row that is a Quick Action carries its own icon (src/lib/quick-actions.ts, the same family); it is copied, not redrawn. */
const own = (el: Element) => { const svg = el.querySelector<SVGElement>('svg.qa-ic')?.cloneNode(true) as SVGElement | undefined; if (svg) { svg.setAttribute('class', 'nv'); svg.style.cssText = '--nb:256;--ns:1;--nx:0%;--ny:0%'; } return svg ?? icon(keyOf(el)); };
const EDGE = 12;
let box: HTMLElement | null = null, openedAt = 0;
const num = (v: string, d: number) => { const n = parseFloat(getComputedStyle(root).getPropertyValue(v)); return Number.isFinite(n) ? n : d; };
const moves = () => root.dataset.motion !== 'off' && root.dataset.motion !== 'reduced' && !matchMedia('(prefers-reduced-motion: reduce)').matches;

const items = () => (box ? [...box.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')] : []);
/** The circle opening: every part of it is one set of animations, so a press midway turns it round from where it is. */
let grown: { m: HTMLElement; anims: Animation[] } | null = null;
const say = (is: boolean) => { btn?.setAttribute('aria-expanded', String(is)); btn?.setAttribute('aria-controls', is ? 'nv-create' : 'rail-create'); };
function open(focusIn: boolean) {
  if (!btn || !source || !rail) return;
  if (grown && !box) { // on its way back: it opens again from there
    box = grown.m; box.classList.remove('is-closing'); box.removeAttribute('aria-hidden'); say(true); openedAt = performance.now();
    grown.anims.forEach((a) => { a.updatePlaybackRate(1); a.play(); });
    if (focusIn) items()[0]?.focus({ preventScroll: true });
    return;
  }
  close(false, true); document.querySelectorAll('.nvm').forEach((x) => x.remove()); // one on its way out would show twice
  const rows = [...source.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((el) => ({ el, name: el.querySelector('span')!.textContent! })).filter((x) => !x.el.hidden);
  // The plus is what everything opens from, wherever it stands in the button.
  const p = btn.querySelector('svg')!.getBoundingClientRect(), b = btn.getBoundingClientRect(), R = rail.getBoundingClientRect();
  const cx = p.left + p.width / 2, cy = b.top + b.height / 2, narrow = R.width < 120, want = root.dataset.lkOpen;
  if (want === 'grow') { grow(rows, b, R, narrow, cx, cy); if (focusIn) items()[0]?.focus({ preventScroll: true }); return; }
  const fan = want === 'fan' || (want !== 'menu' && narrow) ? arc(rows.length, num('--lk-bR', 124), R.right - cx, cy - EDGE, innerHeight - cy - EDGE, innerWidth - cx - EDGE) : null;
  const m = (box = document.createElement('div'));
  m.className = 'nvm nvm--' + (fan ? 'fan' : 'menu'); m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'Create'); m.id = 'nv-create';
  if (fan) { const shade = document.createElement('i'); shade.className = 'nvm__shade'; m.append(shade); }
  for (const { el, name } of rows) {
    const it = document.createElement('button'), disc = document.createElement('span'), label = document.createElement('span');
    it.type = 'button'; it.setAttribute('role', 'menuitem'); it.tabIndex = -1; disc.append(own(el)); label.textContent = name; it.append(disc, label);
    it.addEventListener('click', () => { close(false); el.click(); });
    m.append(it);
  }
  document.body.append(m);
  const T = Math.max(0, num('--lk-bMs', 240)), ease = 'cubic-bezier(.2,.8,.2,1)', move = moves();
  if (fan) {
    m.style.left = cx + 'px'; m.style.top = cy + 'px';
    const tall = Math.max(...fan.at.map(([, y]) => Math.abs(y - fan.dy)));
    m.style.setProperty('--edge', R.right - cx + 'px'); m.style.setProperty('--rx', Math.max(...items().map((it, i) => fan.at[i]![0] + it.offsetWidth)) + 100 + 'px'); m.style.setProperty('--ry', tall + 140 + 'px'); m.style.setProperty('--dy', fan.dy + 'px');
    items().forEach((it, i) => {
      const [x, y] = fan.at[i]!; it.style.setProperty('--tx', x + 'px'); it.style.setProperty('--ty', y + 'px');
      if (!T) return;
      // They open from the middle outward, the last at the full time.
      const from = Math.abs(i - (rows.length - 1) / 2), late = 12, dur = Math.max(80, T - (late * (rows.length - 1)) / 2);
      if (!move) { it.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }); return; }
      it.animate([{ translate: '0 0', scale: 0.6 }, { translate: `${x}px ${y}px`, scale: 1 }], { duration: dur, delay: late * from, easing: ease, fill: 'backwards' });
      it.animate([{ opacity: 0 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }], { duration: dur, delay: late * from, fill: 'backwards' });
      it.lastElementChild!.animate([{ opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 1 }], { duration: dur, delay: late * from, fill: 'backwards' });
    });
    if (T) m.firstElementChild!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: move ? T * 0.7 : 120, easing: 'ease-out' });
  } else {
    // Under the button when that leaves the member's row clear, so the places above stay readable; else over it; beside a narrow bar.
    const foot = rail.querySelector('.rail__acct')!.getBoundingClientRect().top, h = m.offsetHeight;
    let left = b.left, top = b.bottom + 6, from = '50% 0';
    if (narrow) { left = R.right + 8; top = Math.max(EDGE, Math.min(innerHeight - h - EDGE, cy - 26)); from = '0 26px'; m.style.minWidth = '208px'; }
    else { m.style.width = Math.round(b.width) + 'px'; if (top + h > foot - 6) { top = b.top - h - 6; from = '50% 100%'; } if (top < EDGE) top = Math.max(EDGE, innerHeight - h - EDGE); }
    m.style.left = Math.round(left) + 'px'; m.style.top = Math.round(top) + 'px'; m.style.transformOrigin = from;
    if (move && T) m.animate([{ opacity: 0, transform: `translateY(${from.endsWith('100%') ? 6 : -6}px) scale(.97)` }, { opacity: 1, transform: 'none' }], { duration: Math.min(T, 200), easing: ease });
    else if (T) m.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 });
  }
  say(true); openedAt = performance.now();
  if (focusIn) items()[0]?.focus({ preventScroll: true });
}
/**
 * Create, opening out of its own circle. The panel stands at its final size and place from the start and is uncovered from
 * the circle outward, so nothing is laid out while it moves and the button never leaves where it was pressed: it is the
 * same circle, now a close control, at the foot of the menu. Up from the button, inside the window.
 */
function grow(rows: { el: HTMLElement; name: string }[], b: DOMRect, R: DOMRect, narrow: boolean, cx: number, cy: number) {
  const PAD = 6, D = b.height, r = D / 2;
  const m = (box = document.createElement('div')), skin = document.createElement('div'), lift = document.createElement('i'), list = document.createElement('div'), x = document.createElement('button');
  m.className = 'nvm nvm--grow'; skin.className = 'nvg'; lift.className = 'nvg__lift'; list.className = 'nvg__list'; x.className = 'nvg__x';
  list.setAttribute('role', 'menu'); list.setAttribute('aria-label', 'Create'); list.id = 'nv-create';
  for (const { el, name } of rows) {
    const it = document.createElement('button'), pic = document.createElement('span'), label = document.createElement('span');
    it.type = 'button'; it.setAttribute('role', 'menuitem'); it.tabIndex = -1; pic.append(own(el)); label.textContent = name; it.append(pic, label);
    it.addEventListener('click', () => { close(false); el.click(); });
    list.append(it);
  }
  x.type = 'button'; x.tabIndex = -1; x.setAttribute('aria-label', 'Close'); x.append(icon('plus'));
  x.addEventListener('click', () => { if (performance.now() - openedAt > 260) close(true); });
  skin.append(list, x); m.append(lift, skin); document.body.append(m);
  const W = 396, left = narrow ? Math.round(cx - r - PAD) : Math.round(R.left + 8), foot = Math.round(cy + r + PAD);
  m.style.width = W + 'px'; m.style.left = left + 'px'; list.style.maxHeight = foot - EDGE - D - 3 * PAD + 'px'; x.style.width = x.style.height = D + 'px'; x.style.marginLeft = cx - r - left + 'px';
  const H = m.offsetHeight; m.style.top = foot - H + 'px';
  const T = num('--lk-bMs', 240), anims: Animation[] = [], opt = (o: KeyframeAnimationOptions): KeyframeAnimationOptions => ({ duration: T, fill: 'both', ...o });
  say(true); openedAt = performance.now();
  grown = { m, anims };
  if (!T) return;
  if (!moves()) { anims.push(m.animate([{ opacity: 0 }, { opacity: 1 }], opt({ duration: 120 }))); return; }
  const travel = 'cubic-bezier(.32,.72,0,1)', side = cx - r - left; // var(--m-spatial): for what changes size
  anims.push(
    skin.animate([{ clipPath: `inset(${H - D - PAD}px ${W - side - D}px ${PAD}px ${side}px round ${r}px)`, backgroundColor: getComputedStyle(btn!).backgroundColor }, { clipPath: 'inset(0px 0px 0px 0px round 20px)', backgroundColor: getComputedStyle(skin).backgroundColor }], opt({ easing: travel })),
    lift.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], opt({})),
    x.firstElementChild!.animate([{ rotate: '0deg' }, { rotate: '45deg' }], opt({ easing: travel })),
    // The nearest to the plus first; all of them are in place before the edge stops.
    ...items().map((it, i) => it.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], opt({ delay: T * 0.26 + (rows.length - 1 - i) * 12, duration: T * 0.55, easing: 'cubic-bezier(.22,1,.36,1)' }))),
  );
}
function close(focus: boolean, now = false) {
  const m = box; if (!m) { if (now && grown) { grown.m.remove(); grown = null; } return; }
  const its = items(); box = null;
  say(false);
  if (focus) btn?.focus({ preventScroll: true });
  if (grown?.m === m && !now && grown.anims.length) {
    const g = grown; m.classList.add('is-closing'); m.setAttribute('aria-hidden', 'true');
    g.anims.forEach((a) => { a.updatePlaybackRate(-1.2); a.play(); });
    void Promise.all(g.anims.map((a) => a.finished)).then(() => { if (box !== m) { m.remove(); if (grown === g) grown = null; } }).catch(() => {});
    return;
  }
  if (grown?.m === m) grown = null;
  const T = num('--lk-bMs', 240) * 0.6;
  if (now || !T) { m.remove(); return; }
  m.classList.add('is-closing'); m.setAttribute('aria-hidden', 'true');
  if (m.matches('.nvm--fan') && moves()) {
    // Part of the way back and gone, quicker than they came, so they never bunch at the bar's edge; the words go first.
    its.forEach((it) => { it.lastElementChild!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T * 0.4, fill: 'forwards' }); const [x, y] = [it.style.getPropertyValue('--tx'), it.style.getPropertyValue('--ty')].map(parseFloat); it.animate([{}, { translate: `${x! * 0.55}px ${y! * 0.55}px`, scale: 0.8, opacity: 0 }], { duration: T, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }); });
    m.firstElementChild!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T, fill: 'forwards' });
  } else m.animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.min(T, 110), fill: 'forwards' });
  setTimeout(() => m.remove(), T + 10);
}

if (rail && btn && source) {
  icons();
  new MutationObserver(() => { icons(); close(false, true); }).observe(root, { attributes: true, attributeFilter: ['data-lk-bar', 'data-lk-icon', 'data-lk-hue', 'data-lk-art', 'data-lk-open', 'data-lk-make', 'data-theme', 'data-rail'] });
  // Before the bar's own handler, which would open the menu this stands in for.
  btn.addEventListener('click', (e) => {
    if (!on()) return;
    e.stopImmediatePropagation(); e.stopPropagation();
    if (!box) open(e.detail === 0);
    else if (performance.now() - openedAt > 260) close(false); // the second half of a double click changes nothing
  }, true);
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Node; if (!box || box.contains(t) || btn.contains(t)) return;
    // The fan stands over the page, so the press that puts it away does nothing else there. The bar's own places stay live.
    if (box.matches('.nvm--fan') && !rail.contains(t)) {
      const eat = (ev: Event) => { ev.preventDefault(); ev.stopImmediatePropagation(); };
      document.addEventListener('click', eat, { capture: true, once: true });
      addEventListener('pointerup', () => setTimeout(() => document.removeEventListener('click', eat, true), 50), { once: true, capture: true });
    }
    close(false);
  }, true);
  addEventListener('wheel', (e) => { if (box?.matches('.nvm--fan') && !rail.contains(e.target as Node)) close(false); }, { passive: true, capture: true });
  addEventListener('keydown', (e) => {
    if (!box) { if (on() && e.key === 'ArrowDown' && document.activeElement === btn) { e.preventDefault(); e.stopImmediatePropagation(); open(true); } return; }
    const list = items(), i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(true); return; }
    if (e.key === 'Tab') { close(true); return; } // focus is back on Create, and Tab goes on from there
    const n = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey ? list.findIndex((x) => x.textContent!.toLowerCase().startsWith(e.key.toLowerCase())) : gridStep(e.key, i, list.length);
    if (n < 0) return;
    e.preventDefault(); e.stopImmediatePropagation(); list[n]!.focus();
  }, true);
  addEventListener('resize', () => close(false, true));
  addEventListener('blur', () => close(false));
  addEventListener('opus:going', () => close(false, true));
}
