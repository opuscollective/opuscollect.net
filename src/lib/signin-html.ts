/**
 * The sign-in form's markup, built once: /sign-in sends it with the page, so nothing pops in after a script loads, and
 * the popup on visitor pages (scripts/signin.ts) draws the same string. Behaviour is `mountSignin`.
 * Email first: the arrow sends a six-digit code. A password is one press away and keeps the address already typed.
 */
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.800 18.200 12 18.200 2.800 12 2.800 12Z"/><circle cx="12" cy="12" r="2.900"/><path class="pw-eye__off" d="m4.500 4.500 15 15"/></svg>';
/** Show / hide for a password field (wired by `bindPeek`). A button of its own: Enter in the field still submits. */
export const peekButton = `<button type="button" class="pw-eye" data-peek aria-pressed="false" aria-label="Show password">${EYE}</button>`;

/** Six drawn cells over one real input, so autofill, paste and the keyboard all work as they do anywhere else. */
export const otpMarkup = (id: string, describedby = '') => `<div class="otp" data-otp>${'<span class="otp__c" aria-hidden="true"></span>'.repeat(6)}<input id="${id}" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" aria-label="Six-digit code"${describedby ? ` aria-describedby="${describedby}"` : ''} required /></div>`;

/** The other way in with an email. It stands apart from the form, under Discord, because it is an alternative to all of it. */
export const switchButton = '<button type="button" class="au__link" data-si-switch>Use a password</button>';

/** The arrow inside the line (styles/auth.css draws it). Its words are read out, never drawn. */
export const goButton = (label: string, attrs = '') => `<button class="btn-app btn-app--lg btn-app--block au__go" type="submit" ${attrs}>${label}</button>`;

/**
 * One line, one question: the email. The password field is in the form from the start but folded away (out of sight and
 * out of the tab order, never `hidden`), so a password manager still recognises the form; if one fills it, it opens. The
 * code takes the same line at the same height, so the arrow never moves.
 * `method="post"` matters: a form sent before the script is ready must never put a password in the address.
 */
export const signinHtml = (uid: string, lead = 'Sign in with your email.') => `
<form class="si__f" data-si-form method="post" action="/sign-in" novalidate>
  <p class="au__lead" data-si-lead>${lead}</p>
  <div class="au__line">
    <div class="field"><label for="${uid}-email">Email address</label><input class="input" id="${uid}-email" name="email" type="email" placeholder="Email address" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-describedby="${uid}-msg" required /></div>
    <div class="field sm__pw is-folded" data-si-pw aria-hidden="true"><label for="${uid}-pw">Password</label><span class="pw-box"><input class="input" id="${uid}-pw" name="password" type="password" placeholder="Password" autocomplete="current-password" enterkeyhint="go" aria-describedby="${uid}-msg" tabindex="-1" />${peekButton.replace('<button', '<button tabindex="-1"')}</span><a href="/forgot-password" tabindex="-1">Forgot password?</a></div>
    ${goButton('Continue', 'data-si-go')}
  </div>
  <div class="si__under"><p class="si__msg" id="${uid}-msg" data-si-msg role="alert"></p></div>
</form>
<form class="si__f si__f--code" data-si-code method="post" action="/sign-in" novalidate hidden>
  <p class="au__lead au__sent"><b data-si-to></b><button type="button" class="au__link" data-si-email>Change</button></p>
  <div class="au__line">${otpMarkup(`${uid}-code`, `${uid}-msg2`)}${goButton('Continue')}</div>
  <div class="si__under"><p class="si__msg" id="${uid}-msg2" data-si-msg role="alert"></p><p class="si__hint" data-si-hint>A code is on its way if this email has an account.</p><p class="sm__dev" data-si-dev hidden></p></div>
  <button type="button" class="btn-app btn-app--soft btn-app--lg btn-app--block" data-si-resend disabled>Send a new code</button>
</form>`;
