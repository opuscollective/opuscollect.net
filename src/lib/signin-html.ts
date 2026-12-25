/**
 * The sign-in form's markup, built once: /sign-in sends it with the page, so nothing pops in after a script loads, and
 * the popup on visitor pages (scripts/signin.ts) draws the same string. Behaviour is `mountSignin`.
 * Email first: Continue sends a six-digit code. A password is one press away and keeps the address already typed.
 */
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.800 18.200 12 18.200 2.800 12 2.800 12Z"/><circle cx="12" cy="12" r="2.900"/><path class="pw-eye__off" d="m4.500 4.500 15 15"/></svg>';
/** Show / hide for a password field (wired by `bindPeek`). A button of its own: Enter in the field still submits. */
export const peekButton = `<button type="button" class="pw-eye" data-peek aria-pressed="false" aria-label="Show password">${EYE}</button>`;

/** Six drawn cells over one real input, so autofill, paste and the keyboard all work as they do anywhere else. */
export const otpMarkup = (id: string, describedby = '') => `<div class="otp" data-otp>${'<span class="otp__c" aria-hidden="true"></span>'.repeat(6)}<input id="${id}" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" aria-label="Six-digit code"${describedby ? ` aria-describedby="${describedby}"` : ''} required /></div>`;

/** The other way in with an email. It stands apart from the form, under Discord, because it is an alternative to all of it. */
export const switchButton = '<button type="button" class="au__link" data-si-switch>Use a password</button>';

/**
 * One question first: the email. The password field is in the form from the start but folded away (out of sight and out
 * of the tab order, never `hidden`), so a password manager still recognises the form; if one fills it, it opens.
 * `method="post"` matters: a form sent before the script is ready must never put a password in the address.
 */
export const signinHtml = (uid: string) => `
<form class="si__f" data-si-form method="post" action="/sign-in" novalidate>
  <p class="au__lead" data-si-lead>We’ll email you a code.</p>
  <div class="field"><label for="${uid}-email">Email</label><input class="input" id="${uid}-email" name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-describedby="${uid}-msg" required /></div>
  <div class="field sm__pw is-folded" data-si-pw aria-hidden="true"><label for="${uid}-pw">Password</label><span class="pw-box"><input class="input" id="${uid}-pw" name="password" type="password" autocomplete="current-password" enterkeyhint="go" aria-describedby="${uid}-msg" tabindex="-1" />${peekButton.replace('<button', '<button tabindex="-1"')}</span><a href="/forgot-password" tabindex="-1">Forgot password?</a></div>
  <p class="si__msg" id="${uid}-msg" data-si-msg role="alert"></p>
  <button class="btn-app btn-app--lg btn-app--block" type="submit" data-si-go>Continue</button>
</form>
<form class="si__f si__f--code" data-si-code method="post" action="/sign-in" novalidate hidden>
  <p class="au__lead">If you have an account, we sent a code to <span class="si__to"><b data-si-to></b> <button type="button" class="au__link" data-si-email>Change</button></span></p>
  <p class="sm__dev" data-si-dev hidden></p>
  ${otpMarkup(`${uid}-code`, `${uid}-msg2`)}
  <p class="si__msg" id="${uid}-msg2" data-si-msg role="alert"></p>
  <button class="btn-app btn-app--lg btn-app--block" type="submit">Continue</button>
  <p class="si__row"><button type="button" class="au__link" data-si-usepw>Use a password</button><button type="button" class="au__link" data-si-resend disabled>Send a new code</button></p>
</form>`;
