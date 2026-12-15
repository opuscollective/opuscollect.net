/**
 * Sign in by emailed code, as a popup. Any click on a link to /sign-in opens it (see BaseLayout); /sign-in itself
 * mounts the same flow inline. Step 1: email. Step 2: the 6-digit code. Nothing here trusts the browser:
 * the Worker checks the code (/api/auth/login-verify).
 */
import '@/styles/signin.css';
import { sayOff } from '@/lib/auth-preview';
import { EMAIL_SENDING } from '@/lib/features';

/** How this person signed in last time on this device, so the form opens on it. Never the email or anything secret. */
const METHOD_KEY = 'opus.signin.method';
type Method = 'code' | 'password';
const savedMethod = (): Method => {
  try { const m = localStorage.getItem(METHOD_KEY); if (m === 'code' || m === 'password') return m; } catch { /* default below */ }
  // Nothing remembered: emailed codes when email works, the password form while it doesn't (see features.ts).
  return EMAIL_SENDING ? 'code' : 'password';
};
const remember = (m: Method) => { try { localStorage.setItem(METHOD_KEY, m); } catch { /* fine */ } };

interface Opts { page?: boolean; next?: string; invite?: string; onDone?: (d: { joined?: { href?: string } | null }) => void; signUpHref?: string }

const post = async (action: string, body: unknown) => {
  const r = await fetch(`/api/auth/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d as { error?: string }).error || 'Something went wrong. Try again.');
  return d as Record<string, unknown>;
};

/** Markup for the six-digit cells over one real input. Pair with bindOtp. */
export const otpMarkup = (id: string) => `<div class="otp" data-otp>${'<span class="otp__c" aria-hidden="true"></span>'.repeat(6)}<input id="${id}" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" aria-label="Six-digit code" required /></div>`;

/** Fills the cells as digits arrive (typed, pasted or offered by the phone's keyboard); onFull runs at six digits. */
export function bindOtp(box: HTMLElement, onFull: () => void) {
  const input = box.querySelector<HTMLInputElement>('input')!;
  const cells = Array.from(box.querySelectorAll<HTMLElement>('.otp__c'));
  const paint = () => {
    const v = input.value;
    cells.forEach((c, i) => { c.textContent = v[i] ?? ''; c.classList.toggle('is-on', i === Math.min(v.length, 5)); });
  };
  input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); box.classList.remove('is-bad'); paint(); if (input.value.length === 6) onFull(); });
  input.addEventListener('focus', () => { box.classList.add('is-focus'); paint(); });
  input.addEventListener('blur', () => box.classList.remove('is-focus'));
  input.addEventListener('paste', () => setTimeout(() => input.dispatchEvent(new Event('input')), 0));
  return { input, paint, bad: (on = true) => box.classList.toggle('is-bad', on), clear: () => { input.value = ''; box.classList.remove('is-bad'); paint(); } };
}

export function mountSignin(root: HTMLElement, opts: Opts = {}) {
  const H = opts.page ? 'h1' : 'h2';
  const title = opts.page && sayOff() ? 'Sign in to Opus' : 'Sign in';
  const pwId = 'sm-pw-' + Math.random().toString(36).slice(2, 7);
  root.innerHTML = `
    <form class="sm__step" data-s1 novalidate>
      <${H} class="sm__title">${title}</${H}>
      <p class="sm__lead">We’ll email you a code. No password needed.</p>
      <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" required /></label>
      <p class="sm__msg" data-msg role="alert" hidden></p>
      <button class="btn-app btn-app--lg btn-app--block" type="submit">Email me a code</button>
      <p class="sm__alt sm__alt--switch"><button type="button" class="sm__link" data-topw>Use a password instead</button></p>
      <p class="sm__alt">New to Opus? <a href="${opts.signUpHref ?? '/sign-up'}">Create an account</a></p>
    </form>
    <form class="sm__step" data-s3 novalidate hidden>
      <${H} class="sm__title">${title}</${H}>
      <p class="sm__lead">Welcome back.</p>
      <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" required /></label>
      <div class="field sm__pw" data-pwf><label for="${pwId}">Password</label><input class="input" id="${pwId}" name="password" type="password" autocomplete="current-password" required /><a href="/forgot-password">Forgot your password?</a></div>
      <p class="sm__msg" data-msg3 role="alert" hidden></p>
      <button class="btn-app btn-app--lg btn-app--block" type="submit">Sign in</button>
      <p class="sm__alt sm__alt--switch"><button type="button" class="sm__link" data-tocode>Email me a code instead</button></p>
    </form>
    <form class="sm__step" data-s2 novalidate hidden>
      <${H} class="sm__title">Check your email</${H}>
      <p class="sm__lead">We sent a six-digit code to <b data-to></b>.</p>
      <p class="sm__dev" data-dev hidden></p>
      ${otpMarkup('sm-code-' + Math.random().toString(36).slice(2, 7))}
      <p class="sm__msg" data-msg2 role="alert" hidden></p>
      <button class="btn-app btn-app--lg btn-app--block" type="submit">Sign in</button>
      <p class="sm__alt"><button type="button" class="sm__link" data-resend>Send a new code</button> · <button type="button" class="sm__link" data-back>Use a different email</button></p>
    </form>`;
  const s1 = root.querySelector<HTMLFormElement>('[data-s1]')!;
  const s2 = root.querySelector<HTMLFormElement>('[data-s2]')!;
  const s3 = root.querySelector<HTMLFormElement>('[data-s3]')!;
  const msg3 = s3.querySelector<HTMLElement>('[data-msg3]')!;
  const msg1 = s1.querySelector<HTMLElement>('[data-msg]')!;
  const msg2 = s2.querySelector<HTMLElement>('[data-msg2]')!;
  const dev = s2.querySelector<HTMLElement>('[data-dev]')!;
  const email = s1.elements.namedItem('email') as HTMLInputElement;
  const otp = bindOtp(s2.querySelector<HTMLElement>('[data-otp]')!, () => void verify());
  const code = otp.input;
  const show = (el: HTMLElement, text: string, ok = false) => { el.textContent = text; el.hidden = !text; el.classList.toggle('is-ok', ok); };
  const busy = (f: HTMLFormElement, on: boolean) => { f.querySelectorAll('button, input').forEach((x) => ((x as HTMLButtonElement).disabled = on)); f.querySelector('.btn-app')?.toggleAttribute('data-busy', on); };

  async function send(): Promise<boolean> {
    show(msg1, ''); busy(s1, true);
    try {
      const d = await post('login-code', { email: email.value });
      s2.querySelector('[data-to]')!.textContent = email.value.trim();
      // Previews without an email provider return the code so the flow can be tested. Production never does.
      show(dev, typeof d.devCode === 'string' ? `Preview only: email isn’t set up here yet. Your code is ${d.devCode}.` : '');
      return true;
    } catch (e) { show(msg1, (e as Error).message); return false; }
    finally { busy(s1, false); }
  }
  s1.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!(await send())) return;
    s1.hidden = true; s2.hidden = false; otp.clear(); code.focus();
  });
  async function verify() {
    show(msg2, ''); busy(s2, true);
    try {
      const d = await post('login-verify', { email: email.value, code: code.value, ...(opts.invite ? { invite: opts.invite, join: true } : {}) });
      remember('code');
      opts.onDone?.(d as { joined?: { href?: string } | null });
    } catch (e) { show(msg2, (e as Error).message); busy(s2, false); otp.bad(); code.select(); code.focus(); }
  }
  s2.addEventListener('submit', (e) => { e.preventDefault(); if (code.value.length === 6) void verify(); else { show(msg2, 'Enter the six digits from the email.'); otp.bad(); } });
  const resend = s2.querySelector<HTMLButtonElement>('[data-resend]')!;
  resend.addEventListener('click', async () => {
    if (await send()) { show(msg2, 'A new code is on its way.', true); otp.clear(); code.focus(); } else show(msg2, msg1.textContent || '');
    let n = 30; resend.disabled = true;
    const t = setInterval(() => { n -= 1; if (n <= 0) { clearInterval(t); resend.disabled = false; resend.textContent = 'Send a new code'; } else resend.textContent = `Send a new code in ${n}s`; }, 1000);
  });
  s2.querySelector('[data-back]')!.addEventListener('click', () => { s2.hidden = true; s1.hidden = false; email.focus(); });
  // Password option: same account, same session, no code.
  const email3 = s3.elements.namedItem('email') as HTMLInputElement;
  const pw = s3.elements.namedItem('password') as HTMLInputElement;
  const pwf = s3.querySelector<HTMLElement>('[data-pwf]')!;
  s1.querySelector('[data-topw]')!.addEventListener('click', () => { email3.value = email.value; s1.hidden = true; s3.hidden = false; (email3.value ? pw : email3).focus(); });
  s3.querySelector('[data-tocode]')!.addEventListener('click', () => { email.value = email3.value; s3.hidden = true; s1.hidden = false; email.focus(); });
  pw.addEventListener('input', () => pwf.classList.remove('has-error'));
  s3.addEventListener('submit', async (e) => {
    e.preventDefault(); show(msg3, ''); pwf.classList.remove('has-error');
    if (!email3.value.trim() || !pw.value) { show(msg3, !email3.value.trim() ? 'Enter your email address.' : 'Enter your password.'); return; }
    busy(s3, true);
    try {
      const d = await post('login', { email: email3.value, password: pw.value, ...(opts.invite ? { invite: opts.invite, join: true } : {}) });
      remember('password');
      opts.onDone?.(d as { joined?: { href?: string } | null });
    } catch (err) { show(msg3, (err as Error).message); pwf.classList.add('has-error'); busy(s3, false); pw.select(); pw.focus(); }
  });
  if (savedMethod() === 'password') { s1.hidden = true; s3.hidden = false; email3.focus(); }
  else email.focus();
}

let dlg: HTMLDialogElement | null = null;
/** Opens the sign-in popup. `next` is where to go afterwards; without it the current page reloads, signed in. */
export function openSignin(next?: string) {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'sm';
    dlg.setAttribute('aria-label', 'Sign in');
    dlg.innerHTML = '<button type="button" class="sm__x" aria-label="Close">×</button><div data-mount></div>';
    document.body.append(dlg);
    dlg.querySelector('.sm__x')!.addEventListener('click', () => dlg!.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg!.close(); });
  }
  mountSignin(dlg.querySelector<HTMLElement>('[data-mount]')!, {
    signUpHref: next ? `/sign-up?next=${encodeURIComponent(next)}` : '/sign-up',
    onDone: (d) => { if (d.joined?.href) location.href = d.joined.href; else if (next) location.href = next; else location.reload(); },
  });
  dlg.showModal();
}
