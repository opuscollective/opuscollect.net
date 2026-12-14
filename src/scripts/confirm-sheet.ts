/** A confirmation as the one dialog (a bottom sheet on phones): resolves true when the person confirms. Replaces confirm(). */
export function confirmSheet(opts: { title: string; text: string; yes: string; no?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'sheet';
    d.innerHTML = '<div class="sheet__head"><h2></h2></div><div class="sheet__body"><p></p></div><div class="sheet__foot"><button type="button" class="btn-app btn-app--ghost" data-no></button><button type="button" class="btn-app" data-yes></button></div>';
    d.querySelector('h2')!.textContent = opts.title;
    d.querySelector('p')!.textContent = opts.text;
    const no = d.querySelector<HTMLButtonElement>('[data-no]')!;
    const yes = d.querySelector<HTMLButtonElement>('[data-yes]')!;
    no.textContent = opts.no ?? 'Keep it';
    yes.textContent = opts.yes;
    if (opts.danger !== false) yes.classList.add('btn-app--danger');
    let answer = false;
    yes.addEventListener('click', () => { answer = true; d.close(); });
    no.addEventListener('click', () => d.close());
    d.addEventListener('close', () => { d.remove(); resolve(answer); });
    document.body.append(d);
    d.showModal();
  });
}

/**
 * The same sheet with one text field: resolves the text, or null when dismissed. Replaces prompt(). With `readonly`
 * the field is selected for copying and the only button is Done (the fallback when the clipboard is blocked).
 */
export function askSheet(opts: { title: string; text?: string; label: string; yes: string; no?: string; value?: string; placeholder?: string; maxLength?: number; readonly?: boolean; required?: boolean }): Promise<string | null> {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'sheet';
    d.innerHTML = '<form method="dialog" style="display:contents"><div class="sheet__head"><h2></h2></div><div class="sheet__body"><p data-t></p><label class="field"><span data-l></span><input class="input" data-v /></label></div><div class="sheet__foot"><button type="button" class="btn-app btn-app--ghost" data-no></button><button type="submit" class="btn-app" data-yes></button></div></form>';
    d.querySelector('h2')!.textContent = opts.title;
    const t = d.querySelector<HTMLElement>('[data-t]')!;
    if (opts.text) t.textContent = opts.text; else t.remove();
    d.querySelector('[data-l]')!.textContent = opts.label;
    const v = d.querySelector<HTMLInputElement>('[data-v]')!;
    v.value = opts.value ?? '';
    if (opts.placeholder) v.placeholder = opts.placeholder;
    v.maxLength = opts.maxLength ?? 300;
    v.readOnly = !!opts.readonly;
    const no = d.querySelector<HTMLButtonElement>('[data-no]')!;
    const yes = d.querySelector<HTMLButtonElement>('[data-yes]')!;
    yes.textContent = opts.yes;
    if (opts.readonly) no.remove(); else no.textContent = opts.no ?? 'Not now';
    let answer: string | null = null;
    d.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      if (opts.required && !v.value.trim()) { v.focus(); return; }
      answer = v.value.trim(); d.close();
    });
    no.addEventListener('click', () => d.close());
    d.addEventListener('close', () => { d.remove(); resolve(answer); });
    document.body.append(d);
    d.showModal();
    v.focus(); if (opts.readonly) v.select();
  });
}
