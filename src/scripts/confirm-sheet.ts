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
