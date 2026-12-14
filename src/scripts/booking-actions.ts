import { askSheet } from './confirm-sheet';

type Toast = (t: string, o?: { error?: boolean }) => void;
const toast = (t: string, error = false) => (window as unknown as { opusToast?: Toast }).opusToast?.(t, { error });

/** Accept / decline / cancel buttons on business booking lists. Cancelling asks for a reason, which the customer sees. */
export function bindBookingActions() {
  document.querySelectorAll<HTMLButtonElement>('[data-booking] [data-act]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.closest<HTMLElement>('[data-booking]')!.dataset.booking;
    const action = b.dataset.act!;
    let note = '';
    if (action === 'decline') {
      const n = await askSheet({ title: 'Decline this request?', label: 'Note to the customer (optional)', placeholder: 'For example, a time that works instead', yes: 'Decline', maxLength: 500 });
      if (n === null) return;
      note = n;
    }
    if (action === 'cancel') {
      const n = await askSheet({ title: 'Cancel this booking?', text: 'The customer will see your reason.', label: 'Reason', yes: 'Cancel booking', no: 'Keep it', maxLength: 500, required: true });
      if (n === null) return;
      note = n;
    }
    b.disabled = true; b.dataset.busy = '';
    const r = await fetch(`/api/bookings/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, note }) });
    if (r.ok) {
      // The new state shows after the reload; ui.ts shows this one line once (QA-13).
      try { sessionStorage.setItem('opus.toast', action === 'accept' ? 'Booking accepted' : action === 'decline' ? 'Request declined' : 'Booking canceled'); } catch { /* private mode */ }
      location.reload();
    } else { b.disabled = false; delete b.dataset.busy; toast((await r.json().catch(() => ({}))).error ?? 'Something went wrong.', true); }
  }));
}
