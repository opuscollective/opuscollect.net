/**
 * Shared interface behaviour, loaded on every page (BaseLayout): toasts and sheets. Styles: system.css.
 *   window.opusToast('Saved')                      a short confirmation, read out politely
 *   window.opusToast('Could not save', { error })   the same, for a failure
 *   window.opusConfirm('Profile updated')           the centred glass confirmation, for a completion (motion language)
 *   <dialog class="sheet" id="x">                  opened by [data-sheet-open="x"], closed by [data-sheet-close],
 *                                                   a tap outside, Escape, or a downward swipe on phones
 * Every modal dialog on the site (however it is opened) is made to behave the same: the page behind does not scroll
 * and is where it was when the dialog closes, the browser's Back button closes it, and focus returns to the control
 * that opened it (`installModals`). The same scroll lock serves the navigation drawer (`lockScroll`).
 */
import { confirm, confirmCarried } from '@/scripts/motion/confirm';
import { clearRecent, noteRecent } from './recent';
export interface ToastOptions { error?: boolean; ms?: number }

let stack: HTMLElement | null = null;
/**
 * How far from the bottom of the screen a toast must stand to clear whatever is pinned there: the tab bar and a page's own
 * pinned Save bar. Measured when the toast is shown, never a guessed number.
 */
const PINNED = '.rail, .pe-actions, .mb-actions, .hw__actions, .st-actions, [data-pinned-bar]';
export function pinnedClearance(): number {
  const vh = window.innerHeight, vw = window.innerWidth;
  let top = vh;
  document.querySelectorAll<HTMLElement>(PINNED).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height < 4 || r.width < vw * 0.5 || r.top < vh * 0.4 || r.top >= vh) return; // not a bar along the bottom (it may stand on the keyboard)
    if (getComputedStyle(el).visibility === 'hidden') return;
    top = Math.min(top, r.top);
  });
  return vh - top;
}

export function toast(text: string, o: ToastOptions = {}): void {
  if (!text) return;
  if (!stack) { stack = document.createElement('div'); stack.className = 'toasts'; stack.setAttribute('role', 'status'); stack.setAttribute('aria-live', 'polite'); document.body.append(stack); }
  const t = document.createElement('div');
  t.className = 'toast m-essential' + (o.error ? ' toast--error' : '');
  t.innerHTML = o.error ? '' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
  t.append(document.createTextNode(text));
  // The same words twice (a handler bound twice, a retry) are one toast, not a stack of two (QA-16).
  for (const e of Array.from(stack.children)) if (e.textContent === text) e.remove();
  while (stack.children.length > 1) stack.firstElementChild?.remove();
  stack.append(t);
  // Above a pinned bar (and the tab bar), plus the safe area when nothing is pinned.
  const lift = pinnedClearance();
  stack.style.bottom = lift > 0 ? lift + 16 + 'px' : '';
  const gone = () => { t.classList.add('is-out'); setTimeout(() => t.remove(), 180); };
  setTimeout(gone, o.ms ?? (o.error ? 5000 : 2600));
}

// ---- One scroll lock for everything that takes the screen (sheets, the drawer). The page keeps its place.
let locks = 0, lockY = 0;
export function lockScroll(): void {
  if (locks++) return;
  lockY = window.scrollY;
  const root = document.documentElement;
  // A classic scrollbar takes width: keep its space while locked, so the page and the side bar do not jump sideways.
  root.classList.toggle('scroll-locked--gutter', window.innerWidth - root.clientWidth > 0);
  root.classList.add('scroll-locked');
}
export function unlockScroll(): void {
  if (!locks || --locks) return;
  const root = document.documentElement;
  root.classList.remove('scroll-locked', 'scroll-locked--gutter');
  if (Math.abs(window.scrollY - lockY) > 1) { const b = root.style.scrollBehavior; root.style.scrollBehavior = 'auto'; window.scrollTo(0, lockY); root.style.scrollBehavior = b; }
}

// ---- Every modal dialog: scroll lock, Back closes it, focus returns. Wraps showModal once, for every caller.
interface Open { d: HTMLDialogElement; opener: HTMLElement | null; depth: number }
const open: Open[] = [];
let leaving = false;
const byBack = new WeakSet<HTMLDialogElement>(), wired = new WeakSet<HTMLDialogElement>();
function installModals(): void {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & { __opus?: boolean };
  if (proto.__opus) return;
  proto.__opus = true;
  // Reloaded with a dialog open: this step still says so, though nothing is open, and Back would then not close the next one.
  try { if (history.state?.sheet) { const { sheet: _, ...rest } = history.state; history.replaceState(rest, ''); } } catch { /* sandboxed frame */ }
  const native = proto.showModal;
  addEventListener('beforeunload', () => { leaving = true; });
  addEventListener('pageshow', () => { leaving = false; });
  const nativeClose = proto.close;
  const closing = new WeakMap<HTMLDialogElement, () => void>();
  // Closing plays the opening back (system.css .is-closing) when Motion is Fluid; the dialog really closes when it ends.
  proto.close = function (this: HTMLDialogElement, rv?: string) {
    if (!this.open || closing.has(this)) return;
    if (!this.classList.contains('sheet') || document.documentElement.dataset.motion !== 'fluid' || this.style.transform) return nativeClose.call(this, rv);
    this.classList.add('is-closing');
    let t = 0;
    const fin = () => { clearTimeout(t); this.removeEventListener('animationend', onEnd); closing.delete(this); this.classList.remove('is-closing'); nativeClose.call(this, rv); };
    const onEnd = (e: AnimationEvent) => { if (e.target === this && !e.pseudoElement) fin(); };
    this.addEventListener('animationend', onEnd);
    t = window.setTimeout(fin, 360); // when no animation runs (hidden tab)
    closing.set(this, () => { clearTimeout(t); this.removeEventListener('animationend', onEnd); this.classList.remove('is-closing'); closing.delete(this); });
  };
  let byKeys = false; // the last thing the person used was the keyboard
  addEventListener('keydown', () => { byKeys = true; }, true);
  addEventListener('pointerdown', () => { byKeys = false; }, true);
  proto.showModal = function (this: HTMLDialogElement) {
    if (closing.has(this)) { closing.get(this)!(); return; } // opened again while it was leaving: it stays
    if (this.open) return native.call(this);
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    native.call(this);
    // Opened by touch or mouse, the browser's first focus lands on Close and rings it: hold the focus on the dialog instead.
    if (document.activeElement instanceof HTMLElement && document.activeElement.matches('[data-sheet-close]') && this.contains(document.activeElement) && !byKeys) { this.tabIndex = -1; this.focus({ preventScroll: true }); }
    const depth = open.length + 1;
    open.push({ d: this, opener, depth });
    lockScroll();
    try { history.pushState({ ...(history.state ?? {}), sheet: depth }, ''); } catch { /* sandboxed frame */ }
    // Escape closes it the same animated way as the buttons.
    if (!wired.has(this)) { wired.add(this); this.addEventListener('cancel', (e) => { if (document.documentElement.dataset.motion === 'fluid' && this.classList.contains('sheet')) { e.preventDefault(); this.close(); } }); }
    this.addEventListener('close', () => {
      const i = open.findIndex((o) => o.d === this);
      if (i < 0) return;
      const [rec] = open.splice(i, 1);
      unlockScroll();
      // Closed by a button, Escape or a swipe (not by Back): take its history entry away again, unless we are already leaving.
      if (!byBack.has(this) && !leaving && history.state?.sheet === rec!.depth) history.back();
      byBack.delete(this);
      const back = rec!.opener;
      if (back && back.isConnected && (document.activeElement === document.body || !document.activeElement)) back.focus({ preventScroll: true });
    }, { once: true });
  };
  // The browser's Back button (or a swipe back) closes the top-most dialog first.
  addEventListener('popstate', () => {
    const top = open[open.length - 1];
    if (!top) return;
    if ((history.state?.sheet ?? 0) >= top.depth) return;
    byBack.add(top.d); top.d.close();
  });
}

export function openSheet(d: HTMLDialogElement | null): void {
  if (!d || d.open) return;
  d.showModal();
  d.dispatchEvent(new CustomEvent('sheet:open'));
}
export function closeSheet(d: HTMLDialogElement | null): void { if (d?.open) d.close(); }

export function initUi(): void {
  installModals();
  noteRecent();
  // Signing out (any Sign out control) clears Home's "Jump back in" places kept on this device. Capture: before the sign-out handler navigates.
  document.addEventListener('click', (e) => { if ((e.target as HTMLElement | null)?.closest?.('[data-logout]')) clearRecent(); }, true);
  (window as unknown as { opusToast: typeof toast }).opusToast = toast;
  (window as unknown as { opusConfirm: typeof confirm }).opusConfirm = confirm;
  // A confirmation carried across a navigation (confirmNext): shown once on the next page, never on a refresh.
  confirmCarried();
  // A message carried across a navigation: sessionStorage 'opus.toast' is shown once on the next page.
  try { const m = sessionStorage.getItem('opus.toast'); if (m) { sessionStorage.removeItem('opus.toast'); setTimeout(() => toast(m), 350); } } catch { /* private mode */ }

  document.addEventListener('click', (e) => {
    const el = e.target as Element | null;
    const opener = el?.closest?.('[data-sheet-open]');
    if (opener) { e.preventDefault(); openSheet(document.getElementById(opener.getAttribute('data-sheet-open') || '') as HTMLDialogElement | null); return; }
    if (el?.closest?.('[data-sheet-close]')) { closeSheet(el.closest('dialog')); return; }
    // A tap on the scrim (the dialog element itself, outside its content box) closes it.
    if (el instanceof HTMLDialogElement && el.classList.contains('sheet') && !el.hasAttribute('data-sheet-stay')) {
      const r = el.getBoundingClientRect();
      const me = e as MouseEvent;
      if (me.clientX < r.left || me.clientX > r.right || me.clientY < r.top || me.clientY > r.bottom) el.close();
    }
  });

  // Phones: pull a sheet down by its top to put it away.
  let drag: { d: HTMLDialogElement; y: number; dy: number } | null = null;
  const phone = matchMedia('(max-width: 640px)');
  document.addEventListener('touchstart', (e) => {
    if (!phone.matches) return;
    const d = (e.target as Element | null)?.closest?.('dialog.sheet[open]') as HTMLDialogElement | null;
    if (!d || d.hasAttribute('data-sheet-stay')) return;
    const y = e.touches[0].clientY;
    const body = d.querySelector('.sheet__body');
    // Start only from the handle and header, or from the body when it is scrolled to its top.
    if (y - d.getBoundingClientRect().top > 72 && !(body && body.contains(e.target as Node) && body.scrollTop <= 0)) return;
    drag = { d, y, dy: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!drag) return;
    drag.dy = Math.max(0, e.touches[0].clientY - drag.y);
    if (drag.dy > 6) { drag.d.style.transition = 'none'; drag.d.style.transform = 'translateY(' + drag.dy + 'px)'; }
  }, { passive: true });
  const end = () => {
    if (!drag) return;
    const { d, dy } = drag; drag = null;
    d.style.transition = 'transform 200ms cubic-bezier(0.25,0.8,0.25,1)';
    if (dy > 90) { d.style.transform = 'translateY(100%)'; setTimeout(() => { d.close(); d.style.transform = ''; d.style.transition = ''; }, 180); }
    else { d.style.transform = ''; setTimeout(() => { d.style.transition = ''; }, 220); }
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', end, { passive: true });
}
