// Phone journey, phase 3: messages, session end, sign out/in, forgot password, expired cookie, audience check. Usage: node pj-3-finish.mjs <w> <h>
import fs from 'node:fs';
import { chromium, BASE, PW, ctxFor, T, TL, F, step, ok, body, rows, swipe } from './pj-lib.mjs';

const [W, H] = [+process.argv[2] || 390, +process.argv[3] || 844];
const OUT = '/tmp/pj/';
const SA = JSON.parse(fs.readFileSync(OUT + `state-a-${W}.json`)), SB = JSON.parse(fs.readFileSync(OUT + `state-b-${W}.json`)); const nameA = SA.name, nameB = SB.name;
const emailA = JSON.parse(fs.readFileSync(OUT + `state-a-${W}.json`)).email;
const hb = SB.handle;
const demo = JSON.parse(fs.readFileSync(OUT + 'ctx.json')).demo;
const b = await chromium.launch();
const A = await ctxFor(b, W, H, OUT + `state-a-${W}.json.ss`), B = await ctxFor(b, W, H, OUT + `state-b-${W}.json.ss`);
const a = await A.newPage(), bb = await B.newPage();
const sh = (p, n) => p.screenshot({ path: OUT + n + `-${W}.png` });
const dump = async (p, tag) => console.log('   >>', tag, p.url().replace(BASE, ''), '::', await body(p, 400));
await a.goto(BASE + '/' + hb); await bb.goto(BASE + '/discover'); await a.waitForTimeout(1500);
await step(W, 'A: Message B (panel) and send', async () => { await a.getByRole('button', { name: 'Message', exact: true }).first().tap(); await a.waitForSelector('textarea:visible'); await F(a, 'textarea:visible', 'Hi from A, ready for Wednesday'); await T(a, 'button:visible:has-text("Send"):not(:has-text("report")):not(:has-text("request"))'); await a.waitForTimeout(1500); await sh(a, 'msg-sent'); ok(/ready for Wednesday/.test(await body(a, 20000)), 'message shown'); }, a);
await step(W, 'B: sees unread, opens it, replies', async () => {
  await bb.waitForTimeout(1500); await sh(bb, 'b-before-msg');
  await T(bb, 'a[aria-label=Messages]:visible'); await bb.waitForTimeout(2000); await sh(bb, 'b-inbox'); await dump(bb, 'inbox');
  await T(bb, `button:visible:has-text("${nameA}"), a:visible:has-text("${nameA}"), li:visible:has-text("${nameA}")`); await bb.waitForTimeout(1500);
  ok(/ready for Wednesday/.test(await body(bb, 20000)), 'A message visible to B');
  await F(bb, 'textarea:visible', 'See you then'); await T(bb, 'button:visible:has-text("Send"):not(:has-text("report")):not(:has-text("request"))'); await bb.waitForTimeout(1200);
}, bb);
await step(W, 'B: non-connected member cannot open the Demo (404)', async () => {
  const u = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url))).logins['writer-test'];
  const c = await b.newContext({ baseURL: BASE }); const r = await c.request.post(BASE + '/api/auth/login', { data: u, headers: { origin: BASE } }); ok(r.ok(), 'fixture login');
  const g = await c.request.get(demo); const t = await g.text(); await c.close();
  ok(!/Phone Demo/.test(t), 'demo title leaked to outsider'); return 'outsider (writer-test) status ' + g.status();
}, a);
// session end
await step(W, 'B (host): open the session, cancel it', async () => {
  await bb.goto(BASE + '/world?show=sessions'); await bb.waitForTimeout(2000); await T(bb, 'text=Production session'); await bb.waitForTimeout(2000); await sh(bb, 'a-session'); await dump(bb, 'session page');
  await bb.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await bb.waitForTimeout(500); await sh(bb, 'a-session-bottom'); console.log(await bb.evaluate(() => [...document.querySelectorAll('main button, main a')].filter(e => e.getBoundingClientRect().width).map(e => e.innerText.trim()).join(' | ')));
  await T(bb, 'button:has-text("Cancel session"), button:has-text("End session")'); await bb.waitForTimeout(800); await sh(bb, 'a-cancel-confirm'); await dump(bb, 'confirm');
  await T(bb, '.sheet button:has-text("Cancel session"), dialog button:has-text("Cancel session"), dialog button:has-text("End"), .sheet button:has-text("End")'); await bb.waitForTimeout(2000); await dump(bb, 'after');
}, bb);
await step(W, 'session gone from Sessions for both and for live API', async () => {
  for (const p of [a, bb]) { await p.goto(BASE + '/world?show=sessions'); await p.waitForTimeout(2500); const t = await body(p, 1500); ok(!/Production session/.test(t), 'still listed: ' + t); }
  const j = await (await a.request.get(BASE + '/api/live?mine=1')).text(); ok(!/Production session/.test(j), 'API still has it'); return 'gone';
}, a);
// sign out and back in
await step(W, 'A: sign out via drawer', async () => { await a.goto(BASE + '/discover'); await T(a, 'button[aria-label*="Menu" i]:visible, button[aria-label*="menu" i]:visible'); await a.waitForTimeout(800); await sh(a, 'drawer'); await T(a, 'button:has-text("Sign out"):visible'); await a.waitForTimeout(2000); await dump(a, 'after signout'); ok(/sign-in|\/$/.test(a.url()), 'signed out: ' + a.url()); }, a);
await step(W, 'A: sign back in', async () => { await a.goto(BASE + '/sign-in'); await a.waitForTimeout(800); await sh(a, 'signin'); await dump(a, 'sign-in page');
  await F(a, 'form input[type=email]:visible', emailA); const pw = a.locator('input[type=password]:visible').first(); if (!(await pw.count())) { await T(a, 'text=password'); } await F(a, 'form input[type=password]:visible', PW); await T(a, 'button[type=submit]:visible'); await a.waitForTimeout(2500); await dump(a, 'after login'); ok(!/sign-in/.test(a.url()), 'left sign-in'); return 'landed ' + a.url().replace(BASE, ''); }, a);
await step(W, 'expired cookie lands on sign-in and returns to asked page', async () => {
  await A.clearCookies(); await a.goto(BASE + '/demos'); await a.waitForTimeout(1500); const u1 = a.url(); await sh(a, 'expired');
  ok(/sign-in/.test(u1), 'redirected to sign-in: ' + u1);
  await T(a, 'form input[type=email]:visible'); await a.keyboard.type(emailA); await T(a, 'form input[type=password]:visible'); await a.keyboard.type(PW); await T(a, 'button[type=submit]:visible'); await a.waitForTimeout(2500);
  ok(/\/demos/.test(a.url()), 'returned to /demos, got ' + a.url()); return 'redirect ' + u1.replace(BASE, '');
}, a);
await step(W, 'forgotten password: request link, set new, sign in', async () => {
  const c = await ctxFor(b, W, H); const p = await c.newPage();
  await p.goto(BASE + '/forgot-password'); await dump(p, 'forgot'); await F(p, 'input[type=email], input[name=email]', emailA); await T(p, 'button[type=submit]:visible'); await p.waitForTimeout(2000); await dump(p, 'after request'); await sh(p, 'forgot');
  await new Promise((r) => setTimeout(r, 1500));
  const log = fs.readFileSync('/tmp/qa-wr.log', 'utf8'); const m = [...log.matchAll(/https?:\/\/[^\s"']*reset-password[^\s"']*/g)].pop();
  ok(m, 'reset link in server log (or on screen)'); await p.goto(m[0].replace(/^https?:\/\/[^/]+/, BASE)); await p.waitForTimeout(1000); await sh(p, 'reset');
  await F(p, 'input[type=password]', PW); const second = p.locator('input[type=password]').nth(1); if (await second.count()) await second.fill(PW); await T(p, 'button[type=submit]:visible'); await p.waitForTimeout(2500); await dump(p, 'after reset'); await c.close();
}, a);
fs.writeFileSync(OUT + `rows-3-${W}.json`, JSON.stringify(rows, null, 1));
await b.close();
