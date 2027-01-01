/**
 * Progressive JSON form helper for account pages.
 * Collects named fields, posts JSON, shows field errors inline and a status message.
 * The button keeps its size through all of it: a ring while the server works, `done` once it has said yes, "Try again" when
 * it could not be reached. It is never disabled meanwhile, so the keyboard keeps its place.
 */
import { inline } from '@/scripts/motion/confirm';
import { say } from '@/scripts/motion/core';

export interface FormOptions {
  url: string;
  /** Turn form values into the request body. Defaults to name/value pairs (checkboxes as booleans). */
  body?: (form: HTMLFormElement) => unknown;
  onSuccess: (data: Record<string, unknown>) => void | Promise<void>;
  /** Said to a screen reader while the server works. */
  busyLabel?: string;
  /** "Saved": the button itself says so. For a page that stays; use it instead of a toast, never as well. */
  done?: string;
  /** Called after an error response has been shown. */
  onError?: (data: Record<string, unknown>, status: number) => void;
}

export function values(form: HTMLFormElement) {
  const out: Record<string, unknown> = {};
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else out[el.name] = el.value;
  }
  return out;
}

export function status(form: HTMLFormElement, msg: string, kind: 'ok' | 'error' | 'warn' = 'error') {
  const box = form.querySelector<HTMLElement>('[data-status]');
  if (!box) return;
  box.className = `form-status notice notice--${kind}`;
  box.textContent = msg;
  if (kind === 'error' && msg.startsWith('Publish your profile')) {
    const a = document.createElement('a');
    a.className = 'link'; a.href = '/start'; a.textContent = 'Finish your profile';
    box.append(' ', a);
  }
  box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
}

export function bindForm(form: HTMLFormElement, opts: FormOptions) {
  if (form.dataset.wired !== undefined) return; // a page script that runs twice must not send twice
  form.dataset.wired = '';
  const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const label = btn?.textContent ?? '';
  let busy = false;
  // An answer about a field is about what was in it: once it changes, the words go.
  form.addEventListener('input', (e) => {
    const f = (e.target as HTMLElement).closest('.field.has-error');
    f?.classList.remove('has-error'); f?.querySelectorAll('.field__error').forEach((p) => p.remove());
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    let ok = false, going = false;
    // The answer led somewhere else: the button stays busy until this page is gone.
    const nav = (window as { navigation?: EventTarget }).navigation, leaving = () => { going = true; };
    form.querySelectorAll('.field.has-error').forEach((f) => f.classList.remove('has-error'));
    form.querySelectorAll('.field__error').forEach((f) => f.remove());
    const box = form.querySelector<HTMLElement>('[data-status]');
    if (box) { box.textContent = ''; box.className = 'form-status'; }
    if (btn) { if (btn.hasAttribute('data-failed')) { btn.textContent = label; btn.removeAttribute('data-failed'); } btn.dataset.busy = ''; btn.setAttribute('aria-busy', 'true'); say((opts.busyLabel ?? 'Working…').replace('…', '')); }
    try {
      const res = await fetch(opts.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(opts.body ? opts.body(form) : values(form)),
        credentials: 'same-origin',
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        const msg = String(data.error ?? 'Something went wrong. Please try again.');
        const field = data.field ? form.querySelector<HTMLElement>(`[name="${String(data.field)}"]`)?.closest('.field') : null;
        if (field) {
          field.classList.add('has-error');
          const p = document.createElement('p');
          p.className = 'field__error'; p.textContent = msg; p.setAttribute('role', 'alert');
          field.append(p);
          field.querySelector<HTMLElement>('input, select, textarea')?.focus();
        } else status(form, msg, 'error');
        opts.onError?.(data, res.status);
        return;
      }
      nav?.addEventListener('navigate', leaving);
      await opts.onSuccess(data);
      ok = true;
    } catch {
      status(form, 'Couldn’t reach Opus. Check your connection.', 'error');
      if (btn) { btn.style.minWidth = btn.offsetWidth + 'px'; btn.textContent = 'Try again'; btn.setAttribute('data-failed', ''); }
    } finally {
      nav?.removeEventListener('navigate', leaving);
      if (!going) { busy = false; btn?.removeAttribute('data-busy'); btn?.removeAttribute('aria-busy'); if (ok && opts.done) inline(btn, opts.done); }
    }
  });
  if (form.dataset.early !== undefined) { delete form.dataset.early; form.requestSubmit(); } // sent before this was here (AuthFrame.astro)
}
