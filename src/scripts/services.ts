/** Small helpers shared by the Services screens: post an action, and buttons that do one thing and reload. */
export async function svPost(action: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const r = await fetch('/api/services/' + action, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
    return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  } catch { return { ok: false, data: { error: 'We couldn’t reach Opus. Check your connection and try again.' } }; }
}

/** A message shown once on the next page (ui.ts reads it), for actions that end in a navigation. */
export function sayNext(text: string) { try { sessionStorage.setItem('opus.toast', text); } catch { /* private mode */ } }

/** One confirmation sheet (the shared dialog.sheet: centred on desktop, from the bottom on phones). Resolves true on the action. */
export function svConfirm(title: string, text: string, okLabel: string, danger = false): Promise<boolean> {
  return new Promise((done) => {
    const d = document.createElement('dialog');
    d.className = 'sheet';
    const head = document.createElement('div'); head.className = 'sheet__head';
    const h = document.createElement('h2'); h.textContent = title; head.append(h);
    const body = document.createElement('div'); body.className = 'sheet__body';
    const para = document.createElement('p'); para.textContent = text; body.append(para);
    const foot = document.createElement('div'); foot.className = 'sheet__foot';
    const no = document.createElement('button'); no.type = 'button'; no.className = 'btn-app btn-app--ghost'; no.textContent = 'Not now';
    const yes = document.createElement('button'); yes.type = 'button'; yes.className = 'btn-app' + (danger ? ' btn-app--danger' : ''); yes.textContent = okLabel;
    foot.append(no, yes); d.append(head, body, foot); document.body.append(d);
    let answer = false;
    no.addEventListener('click', () => d.close());
    yes.addEventListener('click', () => { answer = true; d.close(); });
    d.addEventListener('close', () => { d.remove(); done(answer); });
    d.showModal();
  });
}

/**
 * <button data-sv-act="act" data-body='{"id":"…"}' data-confirm="What happens, in a sentence" data-done="Removed" data-go="/url">
 * A button with data-confirm asks once in a sheet. Success is said on the next page; errors show in the nearest [data-sv-status].
 */
export function bindActions(root: ParentNode = document) {
  root.querySelectorAll<HTMLButtonElement>('[data-sv-act]').forEach((b) => {
    const label = (b.textContent ?? '').trim();
    b.addEventListener('click', async () => {
      if (b.dataset.confirm && !(await svConfirm(label + '?', b.dataset.confirm, label, b.hasAttribute('data-danger')))) return;
      b.disabled = true; b.dataset.busy = '';
      const { ok, data } = await svPost(b.dataset.svAct!, JSON.parse(b.dataset.body || '{}'));
      if (ok) { if (b.dataset.done) sayNext(b.dataset.done); const url = typeof data.url === 'string' ? data.url : b.dataset.go; if (url) location.assign(url); else location.reload(); return; }
      b.disabled = false; delete b.dataset.busy;
      const msg = String(data.error ?? 'That didn’t work. Try again.');
      const box = b.closest('[data-sv-scope]')?.querySelector<HTMLElement>('[data-sv-status]') ?? document.querySelector<HTMLElement>('[data-sv-status]');
      if (box) { box.className = 'form-status notice notice--error'; box.setAttribute('role', 'alert'); box.textContent = msg; }
      else (window as unknown as { opusToast?: (t: string, o?: { error?: boolean }) => void }).opusToast?.(msg, { error: true });
    });
  });
}
