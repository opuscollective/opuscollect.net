/**
 * Shared interface behaviour, loaded on every page (BaseLayout): toasts and sheets. Styles: system.css.
 *   window.opusToast('Saved')                      a short confirmation, read out politely
 *   window.opusToast('Could not save', { error })   the same, for a failure
 *   window.opusToast('Archived', { action: { label: 'Undo', run } })   with one way back
 *   window.opusConfirm('Profile updated')           the centred glass confirmation, for a completion (motion language)
 *   <dialog class="sheet" id="x">                  opened by [data-sheet-open="x"], closed by [data-sheet-close],
 *                                                   a tap outside, Escape, or a downward swipe on phones
 * Every modal dialog on the site (however it is opened) is made to behave the same: the page behind does not scroll
 * and is where it was when the dialog closes, the browser's Back button closes it, and focus returns to the control
 * that opened it (`installModals`). The same scroll lock serves the navigation drawer (`lockScroll`).
 */
import { initTabLens } from './tab-lens';
import { confirm, confirmCarried } from '@/scripts/motion/confirm';
import { clearRecent, dropOldDrafts, noteRecent } from './recent';
import { dragSheet, initRubberRows } from './rubber';
import { flip } from './interact/leave';
import { initMenus } from './interact/menus';
import { initImages } from './interact/images';
import { initLink } from './interact/link';
import { growSheet, initGrow } from './interact/object';
import { initPerson } from './interact/person';
import { initProfilePlace } from './interact/profile-place';
/** `action` is one short way back ("Undo"), always also possible elsewhere. A toast with one stays long enough to reach. */
export interface ToastOptions { error?: boolean; ms?: number; action?: { label: string; run: () => void } }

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

/** The server’s refusals all begin this way (feed.ts, connections.ts, sessions, Sounds, Services). */
export const needsProfile = (text: string) => text.startsWith('Publish your profile');

export function toast(text: string, o: ToastOptions = {}): void {
  if (!text) return;
  // Refused for want of a published profile: the way to finish it stands beside the words, wherever that happened.
  if (o.error && !o.action && needsProfile(text)) o = { ...o, action: { label: 'Finish', run: () => location.assign('/start') } };
  if (!stack) { stack = document.createElement('div'); stack.className = 'toasts'; stack.setAttribute('role', 'status'); stack.setAttribute('aria-live', 'polite'); document.body.append(stack); }
  // An opened post covers the page (post-viewer.ts): what is said about it is said there.
  const over = document.querySelector('dialog.ps[open]') ?? document.querySelector('dialog.pov[open]') ?? document.body; if (stack.parentElement !== over) over.append(stack);
  const t = document.createElement('div');
  t.className = 'toast m-essential' + (o.error ? ' toast--error' : '');
  t.innerHTML = o.error ? '' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
  t.append(document.createTextNode(text));
  if (o.action) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast__do'; b.textContent = o.action.label;
    b.addEventListener('click', () => { gone(); o.action!.run(); });
    t.append(b);
  }
  // The same words twice (a handler bound twice, a retry) are one toast, not a stack of two (QA-16). At most three stand
  // at once: the oldest without an action gives way first.
  const all = () => (Array.from(stack!.children) as HTMLElement[]).filter((e) => !e.classList.contains('is-out'));
  flip(all, () => {
    for (const e of all()) if (e.textContent === t.textContent) e.remove();
    const old = all();
    if (old.length > 2) (old.find((e) => !e.querySelector('.toast__do')) ?? old[0]!).remove();
  }, { ms: 200 });
  const before = all().map((e) => [e, e.getBoundingClientRect().top] as const);
  stack.append(t);
  // Above a pinned bar (and the tab bar), plus the safe area when nothing is pinned.
  const lift = pinnedClearance();
  stack.style.bottom = lift > 0 ? lift + 16 + 'px' : '';
  // What was already there moves up to make room, from where it stood.
  if (document.documentElement.dataset.motion === 'fluid') for (const [e, y] of before) { const d = y - e.getBoundingClientRect().top; if (d) e.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }); }
  let timer = 0, left = o.ms ?? (o.action ? 7000 : o.error ? 5000 : 2600), at = 0;
  const gone = () => { clearTimeout(timer); if (t.classList.contains('is-out')) return; t.classList.add('is-out'); setTimeout(() => flip(all, () => t.remove(), { ms: 200 }), 180); };
  // Reading or reaching for it holds it.
  const go = () => { at = Date.now(); clearTimeout(timer); timer = window.setTimeout(gone, left); };
  const hold = () => { clearTimeout(timer); left = Math.max(1200, left - (Date.now() - at)); };
  t.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hold(); });
  t.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') go(); });
  t.addEventListener('focusin', hold); t.addEventListener('focusout', go);
  go();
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
/** A sheet is frosted once it has arrived (look-glass.css .is-rest); while it moves nothing behind it is worked out live. */
function rest(d: HTMLDialogElement): void {
  d.classList.remove('is-rest');
  void Promise.allSettled(d.getAnimations().map((a) => a.finished)).then(() => { if (d.open) d.classList.add('is-rest'); });
}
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
    if (this.classList.contains('sheet')) dragSheet(this); // phones: it follows the finger (rubber.ts)
    if (this.hasAttribute('data-grow')) growSheet(this); // wider screens: it grows out of what opened it (interact/object.ts)
    const depth = open.length + 1;
    open.push({ d: this, opener, depth });
    lockScroll();
    if (this.classList.contains('sheet')) rest(this);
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
  initTabLens();
  noteRecent(); dropOldDrafts();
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

  initRubberRows();
  initMenus(); initImages(); initLink(); initGrow(); initPerson(); initProfilePlace();
}
