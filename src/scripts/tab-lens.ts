import { edges } from '@/lib/stretch';

/**
 * The surface behind what is chosen, one per row of choices: tabs, filters, segments. It stretches to whichever one is
 * chosen next (src/lib/stretch.ts; system.css "Tabs"). It follows the markup: a row says which is chosen with
 * aria-selected, aria-checked, aria-current or `.is-on`, however that came to be, and the words never move. Decoration
 * only; without this script each chosen item draws its own surface.
 *
 * A row sets how it looks with --tab-on, --tab-shadow, --tab-h (never taller than the item) and --tab-r. Any new row
 * joins by carrying `data-seg`.
 */
const ROWS = '.tabs, .fd-tabs:not(.fd-tabs--one), .ms-tabs, .ins-nav, .ins-seg, .theme--seg, .ptabs__in, .wp__kinds, [data-seg]';
const ON = ':is([aria-selected="true"], [aria-checked="true"], [aria-current]:not([aria-current="false"]), .is-on)';

const px = (n: number) => Math.round(n * 2) / 2 + 'px';
function place(row: HTMLElement): void {
  let lens = row.querySelector<HTMLElement>(':scope > .tab-lens');
  const on = [...row.querySelectorAll<HTMLElement>(ON)].find((x) => x.offsetWidth);
  if (!on) { lens?.remove(); delete row.dataset.lens; return; }
  const first = !lens;
  if (!lens) {
    lens = document.createElement('i');
    lens.className = 'tab-lens';
    lens.setAttribute('aria-hidden', 'true');
    row.append(lens);
  }
  const a = on.getBoundingClientRect(), b = row.getBoundingClientRect();
  const x = a.left - b.left - row.clientLeft + row.scrollLeft, tall = Math.min(a.height, parseFloat(getComputedStyle(row).getPropertyValue('--tab-h')) || a.height);
  const l = px(x), r = px(row.clientWidth - x - a.width);
  if (!first && (lens.style.left !== l || lens.style.right !== r)) {
    const e = edges(x - parseFloat(lens.style.left));
    lens.style.setProperty('--lens-l', e.start + 'ms'); lens.style.setProperty('--lens-r', e.end + 'ms');
  }
  lens.style.left = l; lens.style.right = r; lens.style.height = px(tall);
  lens.style.top = px(a.top - b.top - row.clientTop + row.scrollTop + (a.height - tall) / 2);
  row.dataset.lens = '';
  if (first) requestAnimationFrame(() => lens.classList.add('is-ready')); // it is simply there first, and travels after
}

let wired = false, frame = 0;
const seen = new WeakSet<Element>();
export function initTabLens(): void {
  // A row that changes size (a window, a font, a panel opening) is measured again, without travelling.
  const sized = new ResizeObserver((list) => { for (const { target: row } of list) { const lens = row.querySelector<HTMLElement>(':scope > .tab-lens'); lens?.classList.remove('is-ready'); place(row as HTMLElement); if (lens) { void lens.offsetWidth; lens.classList.add('is-ready'); } } });
  const all = () => { frame = 0; document.querySelectorAll<HTMLElement>(ROWS).forEach((row) => { place(row); if (!seen.has(row)) { seen.add(row); sized.observe(row); } }); };
  const soon = () => { frame ||= requestAnimationFrame(all); };
  if (wired) { all(); return; }
  wired = true;
  all();
  new MutationObserver((list) => {
    // A row that is drawn again loses its surface with its old tabs, so a change of children counts too, but not our own.
    if (list.some((m) => (m.target as Element).closest?.(ROWS) && (m.type === 'attributes' || [...m.addedNodes].some((n) => !(n as Element).classList?.contains('tab-lens'))))) soon();
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'aria-checked', 'aria-current', 'hidden'] });
  addEventListener('opus:page', soon);
  document.fonts?.ready.then(soon).catch(() => {});
}
