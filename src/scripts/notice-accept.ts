// Accept a connection request right where it is listed ("For you" on Discover and Home): one tap, the existing
// connections API, and the row leaves once it has worked. A failure keeps the row and says so (QA D16).
declare global { interface Window { opusToast?: (m: string, o?: { error?: boolean }) => void } }
document.querySelectorAll<HTMLButtonElement>('[data-accept-conn]').forEach((b) => b.addEventListener('click', async () => {
  if (b.dataset.busy !== undefined) return;
  b.dataset.busy = ''; b.disabled = true;
  try {
    const r = await fetch(`/api/connections/${b.dataset.acceptConn}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'accept' }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Could not accept.');
    const row = b.closest('li'), list = row?.parentElement, sec = list?.closest('section');
    row?.remove();
    if (list && !list.children.length) sec?.remove();
    window.opusToast?.('Connected');
  } catch (e) {
    delete b.dataset.busy; b.disabled = false;
    window.opusToast?.(e instanceof Error ? e.message : 'Could not accept.', { error: true });
  }
}));
export {};
