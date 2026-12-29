/**
 * Signing in with an email: a password, or a six-digit code we send. /sign-in arrives with the form already in the
 * page (src/lib/signin-html.ts) and this brings it to life; any other visitor page opens the same form as a popup
 * (see BaseLayout). Nothing here trusts the browser: the Worker checks everything (/api/auth/login, login-verify).
 */
import '@/styles/signin.css';
import '@/styles/auth.css';
import { EMAIL_SENDING, PRIVATE_EARLY_ACCESS } from '@/lib/features';
import { entryFor } from '@/lib/auth-entry';
import { signinHtml, switchButton } from '@/lib/signin-html';
import { enter } from '@/scripts/auth-enter';
import { step as move } from '@/scripts/auth-motion';

/**
 * The form opens on the emailed code. Someone who last signed in here with a password finds the password field open:
 * only that one word is kept on the device, never the email. The page reads it before the first paint (sign-in.astro).
 */
const WAY_KEY = 'opus.signin.way';
type Method = 'code' | 'password';
const usualWay = (fallback: Method): Method => { try { if (localStorage.getItem(WAY_KEY) === 'password') return 'password'; } catch { /* fine */ } return fallback; };
const remember = (m: Method) => { try { if (m === 'password') localStorage.setItem(WAY_KEY, m); else localStorage.removeItem(WAY_KEY); } catch { /* fine */ } };
/** The Worker's own limit for a sign-in code (CODE_TTL_S in server/auth.ts). Here it only words the message. */
const CODE_LASTS = 600_000;
const RESEND_AFTER = 30;

type Done = { joined?: { href?: string } | null };
interface Opts { invite?: string; /** The heading that follows the step (outside the form on /sign-in). */ title?: HTMLElement | null; /** Where the "Use a password" button is looked for: it stands outside the form. */ scope?: ParentNode; /** Which way opens first: codes, unless this Worker can't send email. */ first?: Method; onDone?: (d: Done) => void }

const post = async (action: string, body: unknown) => {
  let r: Response;
  try { r = await fetch(`/api/auth/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Error('Couldn’t reach Opus. Check your connection.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d as { error?: string }).error || 'Something went wrong. Try again.');
  return d as Record<string, unknown>;
};

/** Fills the cells as digits arrive (typed, pasted or offered by the phone's keyboard); onFull runs at six digits. */
export function bindOtp(box: HTMLElement, onFull: () => void) {
  const input = box.querySelector<HTMLInputElement>('input')!;
  const cells = Array.from(box.querySelectorAll<HTMLElement>('.otp__c'));
  const paint = () => {
    const v = input.value;
    cells.forEach((c, i) => { c.textContent = v[i] ?? ''; c.classList.toggle('is-on', i === Math.min(v.length, 5)); });
  };
  input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); box.classList.remove('is-bad'); paint(); if (input.value.length === 6) onFull(); });
  // A code copied as "123 456" or with words around it: the field's own six-character limit would cut it, so take the digits first.
  input.addEventListener('paste', (e) => {
    const digits = (e.clipboardData?.getData('text') ?? '').replace(/\D/g, '');
    if (!digits) return;
    e.preventDefault(); input.value = digits.slice(0, 6); input.dispatchEvent(new Event('input'));
  });
  input.addEventListener('focus', () => { box.classList.add('is-focus'); paint(); });
  input.addEventListener('blur', () => box.classList.remove('is-focus'));
  return { input, paint, bad: (on = true) => box.classList.toggle('is-bad', on), clear: () => { input.value = ''; box.classList.remove('is-bad'); paint(); } };
}

/** The eye beside a password. The field keeps its place, its value and the cursor; it hides again when the form is sent. */
export function bindPeek(root: ParentNode) {
  root.querySelectorAll<HTMLButtonElement>('[data-peek]:not([data-wired])').forEach((b) => {
    b.dataset.wired = '';
    const input = b.parentElement!.querySelector<HTMLInputElement>('input')!;
    const set = (on: boolean) => { input.type = on ? 'text' : 'password'; b.setAttribute('aria-pressed', String(on)); };
    // Keep the keyboard up on phones: pressing the eye never takes focus from the field.
    b.addEventListener('pointerdown', (e) => { if (document.activeElement === input) e.preventDefault(); });
    b.addEventListener('click', () => {
      const a = input.selectionStart, z = input.selectionEnd;
      set(input.type === 'password');
      if (document.activeElement === input && a !== null) input.setSelectionRange(a, z);
    });
    input.form?.addEventListener('submit', () => set(false), true);
  });
}

/** "Send a new code", held for half a minute after each send so a double tap doesn't send two. */
export function cooldown(btn: HTMLButtonElement, label = 'Send a new code') {
  let t = 0;
  return () => {
    const until = Date.now() + RESEND_AFTER * 1000;
    const tick = () => {
      const n = Math.ceil((until - Date.now()) / 1000);
      btn.disabled = n > 0; btn.textContent = n > 0 ? `New code in ${n}s` : label;
      if (n <= 0) clearInterval(t);
    };
    clearInterval(t); t = window.setInterval(tick, 500); tick();
  };
}

export function mountSignin(root: HTMLElement, opts: Opts = {}) {
  const $ = <T extends HTMLElement>(s: string, from: ParentNode = root) => from.querySelector<T>(s)!;
  const form = $<HTMLFormElement>('[data-si-form]'), codeForm = $<HTMLFormElement>('[data-si-code]');
  const titleEl = opts.title ?? root.querySelector<HTMLElement>('[data-si-title]'), startTitle = titleEl?.textContent ?? '';
  if (form.dataset.wired !== undefined) return; // a page script that runs twice must not send twice
  form.dataset.wired = ''; codeForm.dataset.wired = '';
  const email = form.elements.namedItem('email') as HTMLInputElement, pw = form.elements.namedItem('password') as HTMLInputElement;
  const pwField = $('[data-si-pw]'), go = $<HTMLButtonElement>('[data-si-go]'), swap = $<HTMLButtonElement>('[data-si-switch]', opts.scope ?? root), lead = $('[data-si-lead]');
  const msg = $('[data-si-msg]', form), msg2 = $('[data-si-msg]', codeForm), dev = $('[data-si-dev]'), hint = $('[data-si-hint]'), startLead = lead.dataset.first ?? lead.textContent ?? '';
  const otp = bindOtp($('[data-otp]', codeForm), () => void verify());
  const hold = cooldown($<HTMLButtonElement>('[data-si-resend]'));
  bindPeek(root);

  let method: Method = 'code', busy = false, sentAt = 0;
  const say = (el: HTMLElement, text: string, ok = false) => { el.textContent = text; el.classList.toggle('is-ok', ok); };
  const bad = (input: HTMLInputElement, on = true) => { input.closest('.field')?.classList.toggle('has-error', on); if (on) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
  const quiet = () => { say(msg, ''); bad(email, false); bad(pw, false); };
  const setBusy = (f: HTMLFormElement, on: boolean) => {
    busy = on;
    // The fields stay enabled (a disabled field drops the phone's keyboard); `busy` stops a second send.
    f.setAttribute('aria-busy', String(on));
    f.querySelector('[type=submit]')!.toggleAttribute('data-busy', on);
  };
  const setMethod = (m: Method) => {
    method = m; quiet();
    const open = m === 'password';
    pwField.classList.toggle('is-folded', !open);
    if (open) pwField.removeAttribute('aria-hidden'); else pwField.setAttribute('aria-hidden', 'true');
    pwField.querySelectorAll('input, button, a').forEach((el) => { if (open) el.removeAttribute('tabindex'); else el.setAttribute('tabindex', '-1'); });
    lead.textContent = open ? startLead.replace('email', 'password') : startLead;
    go.textContent = open ? 'Sign in' : 'Continue';
    swap.textContent = open ? 'Use an email code' : 'Use a password';
  };
  const emailOk = () => {
    if (email.value.trim() && email.checkValidity()) return true;
    say(msg, email.value.trim() ? 'That email doesn’t look right.' : 'Enter your email address.'); bad(email); email.focus();
    return false;
  };
  const step = (code: boolean) => {
    form.hidden = code; codeForm.hidden = !code;
    (root.closest('.au__main') ?? root).toggleAttribute('data-code', code);
    if (titleEl) titleEl.textContent = code ? 'Check your email' : startTitle;
  };
  /** From one state to another as one movement (auth-motion.ts). */
  const morph = (change: () => void) => move(root, change);

  async function send(f: HTMLFormElement, into: HTMLElement): Promise<boolean> {
    if (busy) return false;
    say(into, ''); setBusy(f, true);
    try {
      const d = await post('login-code', { email: email.value.trim() });
      $('[data-si-to]').textContent = email.value.trim();
      // Previews without an email provider return the code so the flow can be tested. Production never does.
      dev.hidden = typeof d.devCode !== 'string'; hint.hidden = !dev.hidden;
      dev.textContent = dev.hidden ? '' : `Preview only, no email is sent. Your code is ${d.devCode}.`;
      sentAt = Date.now(); hold();
      return true;
    } catch (e) { say(into, (e as Error).message); return false; }
    finally { setBusy(f, false); }
  }
  async function toCode() {
    if (!emailOk() || !(await send(form, msg))) return;
    morph(() => { step(true); otp.clear(); say(msg2, ''); }); otp.input.focus({ preventScroll: true });
  }
  async function finish(action: 'login' | 'login-verify', body: object) {
    const d = await post(action, { email: email.value.trim(), ...body, ...(opts.invite ? { invite: opts.invite, join: true } : {}) });
    remember(action === 'login' ? 'password' : 'code');
    // Left busy on purpose: the page is on its way out.
    enter(root);
    opts.onDone?.(d as Done);
  }
  async function verify() {
    if (busy) return;
    if (otp.input.value.length < 6) { say(msg2, 'Enter the six digits from the email.'); otp.bad(); otp.input.focus(); return; }
    say(msg2, ''); setBusy(codeForm, true);
    try { await finish('login-verify', { code: otp.input.value }); }
    catch (e) {
      setBusy(codeForm, false);
      say(msg2, sentAt && Date.now() - sentAt > CODE_LASTS ? 'That code has expired. Send a new one.' : (e as Error).message);
      otp.bad(); otp.input.select(); otp.input.focus();
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    quiet();
    if (method === 'code') return void toCode();
    if (!emailOk()) return;
    if (!pw.value) { say(msg, 'Enter your password.'); bad(pw); pw.focus(); return; }
    setBusy(form, true);
    try { await finish('login', { password: pw.value }); }
    catch (err) { setBusy(form, false); say(msg, (err as Error).message); bad(pw); pw.select(); pw.focus(); }
  });
  form.addEventListener('input', () => { if (msg.textContent) quiet(); });
  // A password manager filled both halves: open the field it filled, so what will be sent is what is seen.
  // Someone who has just chosen codes meant it: a manager filling again doesn't turn the form back.
  let choseCode = false;
  const filled = () => { if (choseCode) return; if (method === 'code' && pw.value) morph(() => setMethod('password')); };
  pw.addEventListener('input', filled); pw.addEventListener('change', filled);
  // Either way the address already typed stays, and nothing is sent until Continue is pressed.
  swap.addEventListener('click', () => {
    if (busy) return;
    if (method === 'code') { choseCode = false; morph(() => { step(false); setMethod('password'); }); (email.value.trim() ? pw : email).focus({ preventScroll: true }); return; }
    pw.value = ''; choseCode = true; morph(() => setMethod('code')); (email.value.trim() ? go : email).focus({ preventScroll: true });
  });
  codeForm.addEventListener('submit', (e) => { e.preventDefault(); void verify(); });
  $('[data-si-resend]').addEventListener('click', async () => { otp.input.readOnly = true; const sent = await send(codeForm, msg2); otp.input.readOnly = false; if (sent) { say(msg2, 'A new code is on its way.', true); otp.clear(); } otp.input.focus(); });
  $('[data-si-email]').addEventListener('click', () => { if (busy) return; morph(() => { step(false); setMethod('code'); }); email.focus({ preventScroll: true }); email.select(); });
  // Back from the next page (Safari keeps pages whole): the form is ready again, not stuck on its spinner.
  addEventListener('pageshow', (e) => { if (e.persisted) { pw.value = ''; otp.clear(); setBusy(form, false); setBusy(codeForm, false); } });

  setMethod(usualWay(opts.first ?? 'code')); filled();
  form.dataset.ready = '';
  if (form.dataset.early !== undefined) { delete form.dataset.early; form.requestSubmit(); } // sent before the script was here
  else if (matchMedia('(hover: hover)').matches && (document.activeElement === document.body || root.closest('dialog'))) email.focus({ preventScroll: true });
}

let dlg: HTMLDialogElement | null = null;
/** Opens the sign-in popup. `next` is where to go afterwards; without it the current page reloads, signed in. */
export function openSignin(next?: string) {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'sm auk';
    dlg.setAttribute('aria-label', 'Sign in');
    dlg.innerHTML = '<button type="button" class="sm__x" aria-label="Close">×</button><div class="si" data-mount></div>';
    document.body.append(dlg);
    dlg.querySelector('.sm__x')!.addEventListener('click', () => dlg!.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg!.close(); });
  }
  const box = dlg.querySelector<HTMLElement>('[data-mount]')!;
  const way = entryFor({ gated: PRIVATE_EARLY_ACCESS, next });
  box.removeAttribute('data-code');
  box.innerHTML = `<h2 class="au__t" data-si-title>Enter Opus</h2>${signinHtml('sm')}<div class="au__foot">${switchButton}<p><span class="au__new">${way.lead} </span><a href="${way.href}">${way.label}</a></p></div>`;
  dlg.showModal();
  mountSignin(box, { first: EMAIL_SENDING ? 'code' : 'password', onDone: (d) => { if (d.joined?.href) location.href = d.joined.href; else if (next) location.href = next; else location.reload(); } });
}
