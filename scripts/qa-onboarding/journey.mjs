// Walks the invitation journey in a real browser as brand-new people (desktop 1440 unless PHONE=1).
// 1) admin door -> account -> code -> /start -> live -> makes an invitation at /account/access
// 2) a new person: /invite/<code> -> sign-up -> code -> /start (photo, name, role, city, year) -> live -> app
// Usage: node scripts/qa-onboarding/journey.mjs   (needs wrangler dev on BASE with DEV_CODES=1, ADMIN_EMAILS=$ADMIN)
import fs from 'node:fs';
import { chromium, BASE, ADMIN, OUT, check, shot, watch, uniq, failures, newCtx, resetLimits, sqlLocal } from './lib.mjs';
resetLimits();
// The team door is walked fresh every run: the admin address (on ADMIN_EMAILS) is removed first (local database only).
sqlLocal(`DELETE FROM users WHERE email = '${ADMIN}'`);
const PHONE = process.env.PHONE === '1';
const PW = 'correct horse battery';
const PHOTO = process.env.PHOTO || '/tmp/qa-img/cover-01.jpg';
const b = await chromium.launch();

async function confirmCode(p) {
  await p.waitForSelector('[data-cc-msg]:has-text("Preview only")', { timeout: 10000 });
  const code = (await p.textContent('[data-cc-msg]')).match(/(\d{6})/)[1];
  await p.locator('.otp input').first().fill(code);
}
async function signUp(p, email) {
  await p.fill('[data-signup] input[name=email]', email);
  await p.fill('[data-signup] input[name=password]', PW);
  await p.check('[data-consent]');
  await p.click('[data-signup] button[type=submit]');
  await confirmCode(p);
}
async function setup(p, name, { photo = true, year = '2015' } = {}) {
  await p.waitForURL(/\/start/, { timeout: 15000 });
  await p.waitForSelector('[data-basics]');
  if (photo) await p.setInputFiles('[data-photo]', PHOTO);
  if (photo) await p.waitForSelector('[data-photo-status]:has-text("Looks good")', { timeout: 10000 });
  await p.fill('input[name=displayName]', name);
  await p.click('label.chip:has-text("Producer")');
  await p.fill('[data-cf-text]', 'Birmingham');
  await p.waitForSelector('[data-cf-list] li', { timeout: 10000 });
  await p.locator('[data-cf-list] li').first().click();
  if (year) await p.fill('[data-since-input]', year);
  await shot(p, 'start-filled');
  await p.click('[data-go]');
}

// 1. Admin door
const a = await newCtx(b, PHONE); const ap = await a.newPage(); const aerr = watch(ap, 'admin');
await ap.goto(BASE + '/sign-up?team=1');
const indiv = await ap.getAttribute('a.au__opt:has-text("Individual")', 'href');
check(/team=1/.test(indiv || ''), 'team door keeps team=1 through the choice', indiv);
await ap.goto(BASE + '/sign-up?setup=individual&team=1');
// ADMIN_EMAILS matches the exact address, so use it when the account doesn't exist yet
const r0 = await a.request.post(BASE + '/api/auth/login', { data: { email: ADMIN, password: PW }, headers: { origin: BASE } });
if (r0.ok()) { check(true, 'admin already exists, signed in'); }
else { await signUp(ap, ADMIN); await setup(ap, 'Admin QA'); await ap.waitForURL(/\/start$/, { timeout: 15000 }); }
await ap.goto(BASE + '/account/access'); await shot(ap, 'access');
await ap.fill('[data-make] input[name=note], [data-make] input', 'Friday staff').catch(() => {});
await ap.click('[data-make] button[type=submit]');
// Wait for the new link itself, not for a guessed time.
await ap.waitForFunction(() => /\/invite\/[\w-]+/.test(document.body.innerText) || document.querySelector('[data-copy]'), null, { timeout: 10000 }).catch(() => {});
const link = await ap.evaluate(() => document.body.innerText.match(/\/invite\/([\w-]+)/)?.[1] || [...document.querySelectorAll('[data-copy]')].map((x) => x.dataset.copy).pop()?.split('/invite/')[1]);
check(!!link, 'admin made an invitation', link);
fs.writeFileSync(OUT + '/invite.txt', link || '');

// 2. New person through the invitation
const c = await newCtx(b, PHONE); const p = await c.newPage(); const perr = watch(p, 'new');
await p.goto(BASE + '/invite/' + link); await shot(p, 'invite');
check(await p.isVisible('text=Accept invitation'), 'invite page offers Accept');
await p.click('text=Accept invitation');
await p.waitForSelector('[data-signup]'); await shot(p, 'signup-form');
// validation next to the field: empty submit
await p.click('[data-signup] button[type=submit]');
await p.waitForSelector('[data-signup] .field__error, [data-signup] [data-status]:not(:empty)', { timeout: 5000 }); await shot(p, 'signup-empty');
const emptyMsg = await p.locator('[data-signup]').innerText();
check(/email/i.test(emptyMsg), 'empty sign-up says what is missing', emptyMsg.replace(/\s+/g, ' ').slice(0, 160));
const email = uniq('new') + '@example.test';
await signUp(p, email);
await shot(p, 'code-box');
await setup(p, 'Nia Fresh');
await p.waitForURL(/\/start$/, { timeout: 20000 }); await p.waitForSelector('[data-live]', { timeout: 10000 });
await shot(p, 'live');
const handle = (await p.textContent('.st__live-u')).split('/').pop().trim();
check(!!handle, 'page is live', handle);
fs.writeFileSync(OUT + '/new.json', JSON.stringify({ email, password: PW, handle }));
await p.locator('[data-intent-pick]').first().click(); await p.waitForLoadState('load');
check(!/start|sign/.test(p.url()), 'lands in the app', p.url());
await p.goto(BASE + '/' + handle); await shot(p, 'profile');
const prof = await p.locator('main').innerText();
check(/Nia Fresh/.test(prof) && /Birmingham/.test(prof), 'profile shows name and city');
check(/2015/.test(prof), 'profile shows starting year');
console.log([...aerr, ...perr].join('\n'));
await b.close();
process.exit(failures() ? 1 : 0);
