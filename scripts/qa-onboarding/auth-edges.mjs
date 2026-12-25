// The edges of joining and signing in: bad codes, missing ticks, double submit, sign out / in (password and code),
// forgot / reset, deep links back after sign-in, open redirects, abandoned setup, derived addresses.
// Needs journey.mjs to have run first (reads OUT/invite.txt for a live invitation and OUT/new.json).
import fs from 'node:fs';
import { chromium, BASE, ADMIN, check, shot, watch, uniq, failures, newCtx, resetLimits, until, resetLinkFor } from './lib.mjs';
resetLimits();
const PW = 'correct horse battery';
const b = await chromium.launch();
const api = async (ctx, path, data) => { const r = await ctx.request.post(BASE + path, { data, headers: { origin: BASE } }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status(), ...j }; };

// A fresh invitation from the admin for each person here
const adm = await b.newContext();
check((await api(adm, '/api/auth/login', { email: ADMIN, password: PW })).status === 200, 'admin signs in by API');
const inv = async (uses = 1) => (await api(adm, '/api/access', { action: 'create', note: 'qa', uses, days: 7 })).code;

// 1. Code box: a wrong code, then a good one
{
  const c = await newCtx(b); const p = await c.newPage(); watch(p, 'code');
  await p.goto(BASE + '/sign-up');
  await p.fill('[data-code] input[name=code]', 'nope1234'); await p.click('[data-code] button[type=submit]');
  await p.waitForFunction(() => document.querySelector('[data-code] [data-status]')?.textContent?.trim() || document.querySelector('[data-code] .field__error')); await shot(p, 'code-wrong');
  const t = await p.locator('[data-code]').innerText();
  check(/invitation|code/i.test(t) && !/error|undefined|null/i.test(t.replace(/Invitation code/, '')), 'wrong invitation code is said plainly', t.replace(/\s+/g, ' '));
  const code = await inv();
  await p.fill('[data-code] input[name=code]', code.toUpperCase()); await p.click('[data-code] button[type=submit]');
  await p.waitForURL(/setup=individual/, { timeout: 8000 }).catch(() => {});
  check(await p.isVisible('[data-signup]'), 'a good code (typed in capitals) opens the form');
  // missing ticks
  await p.fill('[data-signup] input[name=email]', uniq('tick') + '@example.test');
  await p.fill('[data-signup] input[name=password]', PW);
  await p.click('[data-signup] button[type=submit]'); await p.waitForSelector('.su__consent .field__error'); await shot(p, 'no-ticks');
  const t2 = await p.locator('[data-signup]').innerText();
  check(/agree|terms/i.test(t2) && /18/i.test(t2), 'no ticks: says what to tick', t2.replace(/\s+/g, ' ').slice(0, 300));
  // short password
  await p.check('[data-consent]');
  await p.fill('[data-signup] input[name=password]', 'short');
  await p.click('[data-signup] button[type=submit]');
  await p.waitForFunction(() => /10 characters/.test(document.querySelector('[data-signup] .field__error, [data-signup] [data-status]')?.textContent || '') || [...document.querySelectorAll('[data-signup] .field__error')].some((e) => /10/.test(e.textContent || '')));
  const t3 = await p.locator('[data-signup]').innerText();
  check(/10 characters/i.test(t3), 'short password is said next to the field');
  // double submit: two fast clicks make one account and one code box
  await p.fill('[data-signup] input[name=password]', PW);
  const reqs = []; p.on('request', (r) => { if (r.url().includes('/api/auth/register')) reqs.push(r); });
  await p.locator('[data-signup] button[type=submit]').dblclick();
  await p.waitForSelector('[data-cc-msg]:has-text("Preview only")', { timeout: 10000 }).catch(() => {});
  check(reqs.length === 1, 'double click sends one registration', String(reqs.length));
  check(await p.isVisible('[data-su-code]'), 'code box shows after double click', (await p.locator('[data-signup] [data-status]').innerText().catch(() => '')));
  if (!(await p.isVisible('[data-su-code]'))) { await shot(p, 'dbl-fail'); process.exit(1); }
  // wrong code then right code
  await p.locator('.otp input').first().fill('000000'); await p.waitForSelector('[data-cc-msg].is-bad');
  check(/didn|wrong|match|expired|check/i.test(await p.textContent('[data-cc-msg]')), 'wrong confirmation code is said plainly', await p.textContent('[data-cc-msg]'));
  await shot(p, 'code-wrong-otp');
  await c.close();
}

// 2. Used invitation and registering twice with one single-use code
{
  const code = await inv(1);
  const c1 = await b.newContext();
  const r1 = await api(c1, '/api/auth/register', { email: uniq('u1') + '@example.test', password: PW, agree: true, adult: true, access: code });
  const r2 = await api(await b.newContext(), '/api/auth/register', { email: uniq('u2') + '@example.test', password: PW, agree: true, adult: true, access: code });
  check(r1.status === 200 && r2.status >= 400, 'single-use invitation works once', r1.status + '/' + r2.status + ' ' + (r2.error || ''));
  const c = await newCtx(b); const p = await c.newPage();
  await p.goto(BASE + '/invite/' + code); await shot(p, 'invite-used');
  check(/used/i.test(await p.locator('main, body').first().innerText()), 'used invitation says so');
  // existing email
  const r3 = await api(await b.newContext(), '/api/auth/register', { email: ADMIN, password: PW, agree: true, adult: true, access: await inv() });
  check(r3.status === 409, 'existing email is refused with a sign-in hint', r3.error);
}

// 3. Abandon setup midway, come back; then sign out / in
const person = { email: uniq('half') + '@example.test' };
{
  const c = await newCtx(b); const p = await c.newPage(); watch(p, 'half');
  const code = await inv();
  const r = await api(c, '/api/auth/register', { email: person.email, password: PW, agree: true, adult: true, access: code });
  check(r.status === 200, 'register by API', r.error);
  // leave without confirming: /start shows the form; fill the name only and save as a draft
  await p.goto(BASE + '/start'); await shot(p, 'start-unconfirmed');
  check(await p.isVisible('[data-basics]'), '/start before confirming shows the form');
  await p.goto(BASE + '/world'); // walk away
  await p.goto(BASE + '/start');
  check(await p.isVisible('[data-basics]'), 'coming back to /start resumes on the form');
  // confirm now
  const rr = await api(c, '/api/auth/resend-verification', {});
  const ok = await api(c, '/api/auth/confirm-code', { code: rr.devCode });
  check(ok.status === 200, 'confirm-code by API', ok.error);
  // name, role, city, no photo -> saves as draft, then return
  await p.goto(BASE + '/start');
  await p.fill('input[name=displayName]', 'Settings');   // a reserved word as a name
  await p.click('label.chip:has-text("Vocalist")');
  await p.fill('[data-cf-text]', 'Atlanta'); await p.waitForSelector('[data-cf-list] li'); await p.locator('[data-cf-list] li').first().click();
  check(/Save for now/.test(await p.textContent('[data-go]')), 'no photo: button says Save for now');
  // No photo and confirmed: the draft is saved and the member goes on to Edit profile (or an error appears beside a field).
  await Promise.all([p.waitForURL(/\/account\/profile/, { timeout: 10000 }).catch(() => {}), p.click('[data-go]')]);
  await shot(p, 'after-draft');
  const err = await p.locator('[data-basics] .form-status, .field__error').allInnerTexts().catch(() => []);
  check(!/reserved/i.test(err.join(' ')), 'a reserved word as a name still saves', err.join(' | ') + ' @ ' + p.url());
  await p.goto(BASE + '/start'); await p.waitForLoadState('load');
  person.resumeUrl = p.url();
  await shot(p, 'start-return-draft');
  check(!/sign-in/.test(p.url()), 'returning to /start with a draft goes somewhere useful', p.url());
  // sign out
  await p.goto(BASE + '/account');
  await api(c, '/api/auth/logout', {});
  // deep link while signed out
  await p.goto(BASE + '/works/mine'); await shot(p, 'deep-signed-out');
  check(/sign-in\?next=%2Fworks%2Fmine|sign-in\?next=\/works\/mine/.test(p.url()), 'deep link goes to sign-in with next', p.url());
  await p.click('[data-topw]').catch(() => {});
  await p.fill('[data-si-form] input[name=email]', person.email); await p.fill('[data-si-form] input[name=password]', 'wrong password!!');
  await p.click('[data-si-form] [data-si-go]'); await p.waitForFunction(() => document.querySelector('[data-si-form] [data-si-msg]')?.textContent?.trim());
  check(/match|wrong|incorrect/i.test(await p.locator('[data-si-form] [data-si-msg]').innerText()), 'wrong password said plainly', await p.locator('[data-si-form] [data-si-msg]').innerText());
  await p.fill('[data-si-form] input[name=password]', PW); await p.click('[data-si-form] [data-si-go]');
  await p.waitForURL(/works\/mine/, { timeout: 10000 }).catch(() => {});
  check(/\/works\/mine/.test(p.url()), 'after sign-in returns to the deep link', p.url());
  await api(c, '/api/auth/logout', {});
  // open redirects
  for (const evil of ['//evil.example/x', '/\\evil.example', 'https://evil.example', '/%2F%2Fevil.example', '/\t/evil.example']) {
    await p.goto(BASE + '/sign-in?next=' + encodeURIComponent(evil));
    const next = await p.getAttribute('[data-signin-mount]', 'data-next');
    check(new URL(next || '/', BASE).origin === new URL(BASE).origin, 'open redirect refused: ' + JSON.stringify(evil), next);
  }
  // emailed-code sign-in path
  await p.goto(BASE + '/sign-in'); await p.waitForSelector('[data-signin-mount] form:not([hidden])');
  if (await p.isVisible('[data-si-pw]')) await p.click('[data-si-switch]');
  await p.fill('[data-si-form] input[name=email]', person.email); await p.click('[data-si-form] [data-si-go]');
  await p.waitForSelector('[data-si-dev]:not([hidden])', { timeout: 8000 }).catch(() => {});
  const dev = (await p.textContent('[data-si-dev]').catch(() => '')) || '';
  const code6 = dev.match(/\d{6}/)?.[0];
  check(!!code6, 'emailed-code sign-in shows the preview code', dev);
  if (code6) { await p.locator('[data-si-code] .otp input').fill(code6); await p.waitForURL((u) => !/sign-in/.test(u.pathname), { timeout: 10000 }).catch(() => {}); }
  check(!/sign-in/.test(p.url()), 'code sign-in lands in the app', p.url());
  await api(c, '/api/auth/logout', {});
  // forgot / reset
  await p.goto(BASE + '/forgot-password'); await p.fill('[data-forgot] input[name=email]', person.email);
  await p.click('[data-forgot] button[type=submit]'); await p.waitForFunction(() => /on its way/i.test(document.querySelector('[data-forgot]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
  check(/on its way/i.test(await p.locator('[data-forgot]').innerText()), 'forgot says a link is on its way');
  const tok = await resetLinkFor(person.email);
  check(!!tok, 'reset link found in the dev log');
  if (tok) {
    await p.goto(BASE + '/reset-password?token=' + tok); await shot(p, 'reset');
    await p.fill('[data-reset] input[name=password]', PW + ' 2'); await p.click('[data-reset] button[type=submit]');
    await p.waitForURL((u) => !/reset-password|sign-in/.test(u.pathname), { timeout: 10000 }).catch(() => {});
    check(!/reset-password|sign-in/.test(p.url()), 'reset signs in', p.url());
    await api(c, '/api/auth/logout', {});
    const again = await api(await b.newContext(), '/api/auth/login', { email: person.email, password: PW + ' 2' });
    check(again.status === 200, 'new password works');
    await p.goto(BASE + '/reset-password?token=' + tok);
    await p.fill('[data-reset] input[name=password]', PW + ' 3'); await p.click('[data-reset] button[type=submit]');
    await p.waitForFunction(() => /expired|used|invalid|no longer|new one/i.test(document.querySelector('[data-reset]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    check(/expired|used|invalid|no longer|new one/i.test(await p.locator('[data-reset]').innerText()), 'used reset link is refused plainly', (await p.locator('[data-reset]').innerText()).replace(/\s+/g, ' '));
  }
}
await b.close();
process.exit(failures() ? 1 : 0);
