/**
 * The soft surface behind the current tab, one per row of tabs, gliding to whichever tab is chosen (system.css
 * "Tabs"). It follows the markup: a row says which tab is current with aria-selected, aria-current or `.is-on`, however
 * that came to be. Decoration only; without this script each current tab draws its own surface.
 */
const ROWS = '.tabs, .fd-tabs:not(.fd-tabs--one)';
const ON = ':is([aria-selected="true"], [aria-current], .is-on)';

function place(row: HTMLElement): void {
  let lens = row.querySelector<HTMLElement>(':scope > .tab-lens');
  const on = row.querySelector<HTMLElement>(ON);
  if (!on || !on.offsetWidth) { lens?.remove(); delete row.dataset.lens; return; }
  const first = !lens;
  if (!lens) {
    lens = document.createElement('i');
    lens.className = 'tab-lens';
    lens.setAttribute('aria-hidden', 'true');
    row.append(lens);
  }
  const a = on.getBoundingClientRect(), b = row.getBoundingClientRect();
  lens.style.width = a.width + 'px';
  lens.style.transform = 'translateX(' + (a.left - b.left - row.clientLeft + row.scrollLeft) + 'px)';
  row.dataset.lens = '';
  if (first) requestAnimationFrame(() => lens.classList.add('is-ready')); // it is simply there first, and travels after
}

let wired = false, frame = 0;
export function initTabLens(): void {
  const all = () => { frame = 0; document.querySelectorAll<HTMLElement>(ROWS).forEach(place); };
  const soon = () => { frame ||= requestAnimationFrame(all); };
  all();
  if (wired) return;
  wired = true;
  new MutationObserver((list) => {
    // A row that is drawn again loses its surface with its old tabs, so a change of children counts too, but not our own.
    if (list.some((m) => (m.target as Element).closest?.(ROWS) && (m.type === 'attributes' || [...m.addedNodes].some((n) => !(n as Element).classList?.contains('tab-lens'))))) soon();
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'aria-current', 'hidden'] });
  addEventListener('opus:page', soon);
  addEventListener('resize', soon, { passive: true });
  document.fonts?.ready.then(soon).catch(() => {});
}
