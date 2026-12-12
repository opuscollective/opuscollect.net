/** Small helpers shared by the Services screens: post an action, and buttons that do one thing and reload. */
export async function svPost(action: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const r = await fetch('/api/services/' + action, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
    return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  } catch { return { ok: false, data: { error: 'We couldn’t reach Opus. Check your connection and try again.' } }; }
}

/**
 * <button data-sv-act="act" data-body='{"id":"…","action":"deliver"}' data-confirm="Tap again to confirm" data-go="/url">
 * A button with data-confirm needs a second tap within four seconds. Errors show in the nearest [data-sv-status].
 */
export function bindActions(root: ParentNode = document) {
  root.querySelectorAll<HTMLButtonElement>('[data-sv-act]').forEach((b) => {
    const label = b.textContent ?? '';
    let armed = 0;
    b.addEventListener('click', async () => {
      if (b.dataset.confirm && Date.now() - armed > 4000) { armed = Date.now(); b.textContent = b.dataset.confirm; setTimeout(() => { if (!b.disabled) b.textContent = label; }, 4000); return; }
      b.disabled = true; b.textContent = 'Working…';
      const { ok, data } = await svPost(b.dataset.svAct!, JSON.parse(b.dataset.body || '{}'));
      if (ok) { const url = typeof data.url === 'string' ? data.url : b.dataset.go; if (url) location.assign(url); else location.reload(); return; }
      b.disabled = false; b.textContent = label;
      const box = b.closest('[data-sv-scope]')?.querySelector<HTMLElement>('[data-sv-status]') ?? document.querySelector<HTMLElement>('[data-sv-status]');
      if (box) { box.className = 'form-status notice notice--error'; box.setAttribute('role', 'alert'); box.textContent = String(data.error ?? 'That didn’t work. Try again.'); }
    });
  });
}
