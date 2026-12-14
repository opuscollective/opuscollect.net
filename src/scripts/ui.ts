/**
 * Shared interface behaviour, loaded on every page (BaseLayout): toasts and sheets. Styles: system.css.
 *   window.opusToast('Saved')                      a short confirmation, read out politely
 *   window.opusToast('Could not save', { error })   the same, for a failure
 *   <dialog class="sheet" id="x">                  opened by [data-sheet-open="x"], closed by [data-sheet-close],
 *                                                   a tap outside, Escape, or a downward swipe on phones
 */
export interface ToastOptions { error?: boolean; ms?: number }

let stack: HTMLElement | null = null;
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
  const gone = () => { t.classList.add('is-out'); setTimeout(() => t.remove(), 180); };
  setTimeout(gone, o.ms ?? (o.error ? 5000 : 2600));
}

export function openSheet(d: HTMLDialogElement | null): void {
  if (!d || d.open) return;
  d.showModal();
  d.dispatchEvent(new CustomEvent('sheet:open'));
}
export function closeSheet(d: HTMLDialogElement | null): void { if (d?.open) d.close(); }

export function initUi(): void {
  (window as unknown as { opusToast: typeof toast }).opusToast = toast;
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
