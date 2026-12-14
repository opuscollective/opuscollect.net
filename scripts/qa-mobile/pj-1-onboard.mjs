// Phone journey, phase 1: invitation -> sign-up -> code -> setup (abandon, return) -> live. Usage: node pj-1-onboard.mjs <w> <h> <tag> [name]
import fs from 'node:fs';
import { chromium, BASE, PW, ctxFor, T, F, step, ok, body, rows, SHOTS, TL } from './pj-lib.mjs';
import { makeInvite, clearLimits } from '../qa-journeys/lib.mjs';
const [W, H, TAG, NAME = 'Ada ' + TAG] = [+process.argv[2] || 390, +process.argv[3] || 844, process.argv[4] || 'a', process.argv[5]];
const OUT = '/tmp/pj/'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
const link = await makeInvite(b, 3);
const email = `qa-pj-${TAG}-${Date.now().toString(36)}@test.local`;
const ctx = await ctxFor(b, W, H); const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await step(W, 'invite page', async () => { await p.goto(link); ok(await p.locator('text=Accept invitation').isVisible(), 'accept button'); return body(p, 160); }, p);
await step(W, 'accept -> sign-up', async () => { await T(p, 'text=Accept invitation'); await p.waitForURL(/sign-up/); }, p);
await step(W, 'sign-up form', async () => {
  await F(p, 'form[data-signup] input[name=email]', email); await F(p, 'form[data-signup] input[name=password]', PW);
  await T(p, '[data-consent]'); await T(p, 'form[data-signup] button[type=submit]');
  await p.waitForSelector('[data-cc-msg]:has-text("code is")');
}, p);
await step(W, 'enter code', async () => {
  const m = (await p.locator('[data-cc-msg]').first().innerText()).match(/code is (\d{6})/);
  await F(p, 'input[name=code]', m[1]);
  // does it auto-submit? otherwise tap Confirm
  await p.waitForTimeout(1500);
  if (!/\/start/.test(p.url())) { await T(p, 'button:has-text("Confirm")'); }
  await p.waitForURL(/\/start/); return 'landed ' + p.url().replace(BASE, '');
}, p);
await step(W, 'setup: partial (name only) then leave', async () => { await F(p, 'input[name=displayName]', NAME); await T(p, `label:has-text("Music Producer")`); await p.goto(BASE + '/account/world'); return 'went to ' + p.url().replace(BASE, '') + ' :: ' + await body(p, 200); }, p);
await step(W, 'return to setup (reload /start)', async () => { await p.goto(BASE + '/start'); const v = await p.inputValue('input[name=displayName]').catch(() => ''); return `name field after return: "${v}" (setup remembered? ${v === NAME})`; }, p);
await step(W, 'setup: photo upload', async () => { await p.setInputFiles('input[type=file]', '/tmp/qa-img/cover-03.jpg'); await p.waitForTimeout(1500); await p.screenshot({ path: OUT + `setup-photo-${W}.png` }); }, p);
await step(W, 'setup: name', async () => { await F(p, 'input[name=displayName]', NAME); }, p);
await step(W, 'setup: role', async () => { await T(p, `label:has-text("Music Producer")`); }, p);
await step(W, 'setup: city via type-to-search', async () => {
  await T(p, 'input[placeholder*="City"]'); await p.keyboard.type('Atlanta', { delay: 30 }); await p.waitForTimeout(1500);
  await p.screenshot({ path: OUT + `setup-city-${W}.png` });
  await T(p, 'text=Atlanta, GA');
});
await step(W, 'setup: start year', async () => { await F(p, 'input[name=since]', '2015').catch(async () => { await T(p, 'input[placeholder="2021"]'); await p.keyboard.type('2015'); }); }, p);
await step(W, 'setup: submit visible above fold-or-scroll, tap Go live', async () => {
  const btn = p.locator('button[type=submit]:visible').first(); await btn.scrollIntoViewIfNeeded();
  const lbl = (await btn.innerText()).trim(); await p.screenshot({ path: OUT + `setup-full-${W}.png` });
  await TL(btn); await p.waitForTimeout(3000);
  return `button "${lbl}"; now ${p.url().replace(BASE, '')} :: ` + await body(p, 500);
}, p);
const handle = (await p.locator('text=/opuscollect.net\\//').first().innerText()).split('/').pop().trim();
fs.writeFileSync(OUT + `state-${TAG}-${W}.json`, JSON.stringify({ email, name: NAME, handle }));
await ctx.storageState({ path: OUT + `state-${TAG}-${W}.json.ss` });
await p.screenshot({ path: OUT + `live-${W}.png` });
console.log('PAGEERRORS', errs);
fs.writeFileSync(OUT + `rows-1-${TAG}-${W}.json`, JSON.stringify(rows, null, 1));
await b.close();
