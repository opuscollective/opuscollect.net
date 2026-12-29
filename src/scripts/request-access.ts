/** Request access: the form itself, and on /sign-in the step to it and back without leaving the page. */
import { bindForm, values } from '@/scripts/form';
import { step } from '@/scripts/auth-motion';

export function bindAsk(view: HTMLElement) {
  const form = view.querySelector<HTMLFormElement>('[data-ask]')!, title = view.querySelector<HTMLElement>('[data-ask-title]')!;
  bindForm(form, {
    url: '/api/waitlist', body: (f) => ({ ...values(f), source: 'early-access' }), busyLabel: 'Sending…',
    onSuccess: () => {
      step(view, () => { title.textContent = 'You’re on the list'; form.hidden = true; view.querySelector<HTMLElement>('[data-su-other]')!.hidden = true; });
      title.focus({ preventScroll: true });
    },
  });
}

/** /sign-in only: "Request access" opens in place, Back closes it. The address is the request's own, so a reload or a shared link lands on the same thing. */
export function bindAskInPlace(main: HTMLElement) {
  const ask = main.querySelector<HTMLElement>('[data-ask-view]'), signin = main.querySelector<HTMLElement>('[data-signin-view]'), open = main.querySelector<HTMLAnchorElement>('[data-ask-open]'), close = main.querySelector<HTMLAnchorElement>('[data-ask-close]');
  if (!ask || !signin || !open || !close || open.dataset.wired !== undefined) return;
  open.dataset.wired = '';
  const field = (v: HTMLElement) => v.querySelector<HTMLInputElement>('[name=email]')!;
  const home = location.href, name = document.title;
  const show = (on: boolean) => {
    if (ask.hidden === !on) return;
    const from = field(on ? signin : ask), to = field(on ? ask : signin);
    if (from.value.trim()) to.value = from.value;
    step(main, () => { ask.hidden = !on; signin.hidden = on; main.toggleAttribute('data-asking', on); });
    document.title = on ? name.replace(/^[^·|–-]+?(?=\s[·|–-]|$)/, 'Request access') : name;
    const code = !on && signin.querySelector<HTMLInputElement>('[data-si-code]:not([hidden]) .otp input');
    (code || to).focus({ preventScroll: true });
  };
  const plain = (e: MouseEvent) => !(e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button);
  open.addEventListener('click', (e) => { if (!plain(e)) return; e.preventDefault(); history.pushState({ ask: 1 }, '', open.href); show(true); });
  close.addEventListener('click', (e) => { if (!plain(e)) return; e.preventDefault(); if (history.state?.ask) history.back(); else show(false); });
  // Both addresses are this one screen's; Back between them is ours, anywhere else is auth-soft.ts's.
  (main as HTMLElement & { places?: Set<string> }).places = new Set([home.split('#')[0], open.href]);
  addEventListener('popstate', () => { if (!ask.isConnected) return; if (location.pathname === new URL(home).pathname || location.href === open.href) show(location.href === open.href); });
}
