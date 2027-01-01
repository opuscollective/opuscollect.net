/**
 * The side bar's icons on a look (docs/visual-identity.md): the chosen family and how it carries colour. Loaded by the shell
 * where a look is worn. Create is not here: it is one menu for every screen (src/scripts/create-menu.ts).
 */
import { BOX, FAMILIES, FIT, type Family, type IconKey } from '@/data/lab/nav-icons';
import { TILE_ART } from '@/data/lab/tile-art';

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

if (rail) {
  icons();
  new MutationObserver(icons).observe(root, { attributes: true, attributeFilter: ['data-lk-bar', 'data-lk-icon', 'data-lk-hue', 'data-lk-art'] });
}
