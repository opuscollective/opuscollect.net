/**
 * The universal confirmation, and its small sibling for routine actions.
 *
 *   confirm('Profile updated')            centred glass tile: the circle draws, the check lands, it leaves by itself
 *   inline(button, 'Saved')               the pressed button answers in place
 *
 * Call them only from the success branch of a request, never on the press. Neither takes a tap, holds focus or
 * delays anything: the tile ignores the pointer and sits in the top layer above an open sheet. The words are also
 * read out. An action gets one confirmation: use the tile for a completion that has no animation of its own.
 */
import { anim, clock, EASE, haptic, mode, say, settle } from './core';

export const CONFIRM_MS = { tileIn: 420, ring: 460, check: 240, hold: 1100, out: 300 };
export interface ConfirmOpts { sub?: string; tone?: 'ok' | 'silver'; hold?: number; quiet?: boolean }

let host: HTMLElement | null = null, timers: number[] = [];
function build(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'oc-confirm'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="oc-confirm__tile"><svg class="oc-confirm__mark" viewBox="0 0 56 56"><circle class="oc-confirm__fill" cx="28" cy="28" r="25"/><circle class="oc-confirm__ring" cx="28" cy="28" r="25" pathLength="1" transform="rotate(-90 28 28)"/><path class="oc-confirm__check" d="M17.6 28.9l7.1 7.1 13.9-14.6" pathLength="1"/></svg><p class="oc-confirm__text"></p><p class="oc-confirm__sub"></p></div>';
  // The top layer, so it shows above an open sheet; it never takes focus or taps.
  try { el.setAttribute('popover', 'manual'); } catch { /* older browsers: fixed is enough */ }
  document.body.append(el);
  return el;
}
function hide(): void {
  if (!host) return;
  host.removeAttribute('data-on');
  try { (host as HTMLElement & { hidePopover?: () => void }).hidePopover?.(); } catch { /* was not open */ }
}

export function confirm(text: string, o: ConfirmOpts = {}): void {
  host ??= build();
  timers.forEach(clearTimeout); timers = [];
  host.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  hide();
  const q = <T extends Element>(s: string) => host!.querySelector<T>(s)!;
  q('.oc-confirm__text').textContent = text;
  q('.oc-confirm__sub').textContent = o.sub ?? '';
  host.dataset.tone = o.tone ?? 'ok';
  host.setAttribute('data-on', '');
  try { (host as HTMLElement & { showPopover?: () => void }).showPopover?.(); } catch { /* already open or unsupported */ }
  say(o.sub ? text + '. ' + o.sub : text);

  const T = CONFIRM_MS, m = mode(), hold = (o.hold ?? T.hold) * (m === 'full' ? clock.slow : 1);
  const tile = q('.oc-confirm__tile'), ring = q('.oc-confirm__ring'), check = q('.oc-confirm__check'), fill = q('.oc-confirm__fill'), mark = q('.oc-confirm__mark');
  let shown = 0;
  if (m === 'full') {
    const landed = 80 + T.ring; // the circle has closed
    anim(tile, [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'scale(1)' }], T.tileIn, { ease: settle(0.25) });
    anim(ring, [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], T.ring, { delay: 80, ease: EASE.inOut });
    anim(check, [{ strokeDasharray: '1 1', strokeDashoffset: 1, opacity: 0 }, { opacity: 1, offset: 0.01 }, { strokeDasharray: '1 1', strokeDashoffset: 0, opacity: 1 }], T.check, { delay: landed - 40, ease: EASE.arrive });
    anim(fill, [{ opacity: 0 }, { opacity: 0.13 }], 300, { delay: landed - 40, ease: 'ease-out' });
    anim(mark, [{ transform: 'scale(1)' }, { transform: 'scale(1.09)', offset: 0.3 }, { transform: 'scale(1)' }], 520, { delay: landed, ease: 'ease-out' });
    anim(q('.oc-confirm__text'), [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], 300, { delay: 140 });
    anim(q('.oc-confirm__sub'), [{ opacity: 0 }, { opacity: 1 }], 300, { delay: 220 });
    if (!o.quiet) timers.push(window.setTimeout(() => haptic('success'), landed * clock.slow));
    shown = (landed + T.check) * clock.slow;
  } else {
    if (m === 'reduced') tile.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
    if (!o.quiet) haptic('success');
    shown = 180;
  }
  timers.push(window.setTimeout(() => {
    if (m === 'off') return hide();
    const out = tile.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: m === 'full' ? 'scale(0.97)' : 'scale(1)' }], { duration: (m === 'full' ? T.out * clock.slow : 160), easing: EASE.leave, fill: 'forwards' });
    out.onfinish = () => { out.cancel(); hide(); };
  }, shown + hold));
}

/** A confirmation for the next page ("Saved", then the page changes): shown once after it loads, never again on refresh. */
export function confirmNext(text: string): void { try { sessionStorage.setItem('opus.confirm', text); } catch { /* private mode */ } }
export function confirmCarried(): void {
  try { const t = sessionStorage.getItem('opus.confirm'); if (t) { sessionStorage.removeItem('opus.confirm'); setTimeout(() => confirm(t, { quiet: true }), 300); } } catch { /* nothing carried */ }
}

/** The button that was pressed says what happened, then goes back to itself. For routine actions. */
const restoring = new WeakMap<HTMLElement, { html: string; t: number; css: string }>();
export function inline(btn: HTMLElement | null, text = 'Saved', ms = 1500): void {
  if (!btn) return;
  const was = restoring.get(btn);
  if (was) clearTimeout(was.t);
  const html = was?.html ?? btn.innerHTML, css = was?.css ?? btn.style.cssText;
  const wide = btn.offsetWidth;
  btn.removeAttribute('data-busy');
  btn.setAttribute('data-said', '');
  btn.innerHTML = '<svg class="oc-tick" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.4l3.1 3.1 6.5-7" pathLength="1"/></svg><span></span>';
  btn.querySelector('span')!.textContent = text;
  // The button stays exactly as wide as it was: the words borrow its padding, and without room for both the tick steps aside.
  btn.style.width = btn.style.minWidth = wide + 'px'; btn.style.paddingInline = '4px';
  if (btn.scrollWidth > btn.clientWidth) btn.querySelector('svg')!.remove();
  say(text);
  anim(btn.querySelector('path'), [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], 220, { delay: 40 });
  anim(btn.querySelector('span'), [{ opacity: 0 }, { opacity: 1 }], 180);
  const t = window.setTimeout(() => { btn.innerHTML = html; btn.style.cssText = css; btn.removeAttribute('data-said'); restoring.delete(btn); }, ms);
  restoring.set(btn, { html, t, css });
}
