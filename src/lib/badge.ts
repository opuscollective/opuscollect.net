/**
 * The one unread badge (Bogo 2026-12-25): a small red number, or a dot where a number says nothing. Every count on the
 * shell is written here, so nothing shows at zero, 99+ is the same everywhere, a screen reader hears it with the name of
 * the place, and a new one arrives once and then holds still.
 */
export const badgeText = (n: number) => (n > 99 ? '99+' : String(Math.max(0, Math.floor(n))));
/** What the place is called with something waiting in it: "Messages, 3 unread". */
export const badgeLabel = (name: string, n: number) => (n > 0 ? name + ', ' + (n > 99 ? 'more than 99' : Math.floor(n)) + ' unread' : name);

const names = new WeakMap<Element, string>(), counts = new WeakMap<Element, number>();
export function setBadge(selector: string, n: number): void {
  document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    const was = counts.get(el), host = el.closest('a[aria-label], button[aria-label]');
    counts.set(el, n);
    el.hidden = n <= 0; el.textContent = badgeText(n);
    if (host) { if (!names.has(host)) names.set(host, host.getAttribute('aria-label')!); host.setAttribute('aria-label', badgeLabel(names.get(host)!, n)); }
    // Only something new moves, and only once: not the first count of a page, and never while Motion is reduced or off.
    if (was === undefined || n <= was || document.documentElement.dataset.motion !== 'fluid' || !el.offsetParent) return;
    el.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.22,1,.36,1)' });
  });
}
