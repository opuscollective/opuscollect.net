import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');
export const BASE = process.env.BASE || 'http://localhost:8795';
export const SHOTS = process.env.SHOTS || '/mnt/project-files/staff-demo-2026-12-14/qa-baseline/';
export const VIEWS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
export const results = [];
export function rec(journey, step, status, evidence = '') {
  results.push({ journey, step, status, evidence });
  console.log(`[${journey}] ${status.padEnd(7)} ${step} ${evidence ? '— ' + evidence : ''}`);
}
export async function newCtx(browser, view = 'desktop', theme = 'dark', storageState) {
  const ctx = await browser.newContext({ viewport: VIEWS[view], deviceScaleFactor: 1, isMobile: view === 'phone', hasTouch: view === 'phone', storageState, baseURL: BASE });
  ctx.setDefaultTimeout(12000);
  // The first-use guidance hint ("A place for unfinished music") covers page content and buttons; dismiss it when it blocks an action. Its overlap is reported as friction.
  if (!process.env.KEEP_HINTS) ctx.on('page', (p) => p.addLocatorHandler(p.locator('.hint__btn:has-text("Not now")').first(), async (el) => { await el.click().catch(() => {}); }).catch(() => {}));
  await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
  return ctx;
}
export function watch(page, tag) {
  const log = { console: [], failed: [] };
  page.on('console', (m) => { if (m.type() === 'error') log.console.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => log.console.push('pageerror: ' + e.message.slice(0, 200)));
  page.on('response', (r) => { if (r.status() >= 400 && !/favicon|tiles|spotify|discord/.test(r.url())) log.failed.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(BASE, '')); });
  return log;
}
export async function shot(page, name) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const p = SHOTS + name + '.png';
  await page.screenshot({ path: p }).catch((e) => console.log('shot fail', name, e.message));
  return p;
}
export async function dumpLog(log, label) {
  if (log.console.length || log.failed.length) console.log(`  ${label} console:`, [...new Set(log.console)].slice(0, 6), 'failed:', [...new Set(log.failed)].slice(0, 8));
  log.console.length = 0; log.failed.length = 0;
}

export const PW = 'QaJourney-Passw0rd-2026';
export async function text(page, n = 700) { return (await page.locator('body').innerText().catch(() => '')).replace(/\n+/g, ' | ').slice(0, n); }
// Fill sign-up form at current page, then confirm the DEV code shown on screen.
export async function signUpForm(page, email) {
  await page.fill('form[data-signup] input[name=email]', email);
  await page.fill('form[data-signup] input[name=password]', PW);
  await page.check('form[data-signup] input[name=agree]');
  await page.check('form[data-signup] input[name=adult]');
  await page.click('form[data-signup] button[type=submit]');
  await page.waitForSelector('[data-cc-msg]:has-text("code is")', { timeout: 15000 });
  const m = (await page.locator('[data-cc-msg]').first().innerText()).match(/code is (\d{6})/);
  await page.fill('input[name=code]', m[1]);
  return m[1];
}
export async function signIn(page, email, pw = PW) {
  await page.goto(BASE + '/sign-in'); 
  return page;
}

export const RUN = process.env.RUN || Date.now().toString(36).slice(-5);
export async function makeInvite(browser, uses = 40) {
  clearLimits();
  const actx = await newCtx(browser, 'desktop', 'dark', (process.env.QJ || '/tmp/qa-j')+'/admin.json');
  const a = await actx.newPage();
  await a.goto(BASE + '/account/access');
  await a.fill('input[name=note]', 'QA ' + RUN); await a.fill('input[name=uses]', String(uses));
  await a.click('[data-make] button'); await a.waitForTimeout(1500);
  const link = await a.locator('[data-copy]').first().getAttribute('data-copy');
  await actx.close();
  return link;
}
// Join through an invitation link with the UI; lands on /start.
export async function joinViaInvite(page, link, email) {
  await page.goto(link); await page.click('text=Accept invitation');
  await page.waitForURL(/sign-up/); await signUpForm(page, email);
  await page.waitForURL(/\/start/, { timeout: 20000 });
}

export async function step(journey, name, fn, page, tag = '') {
  try {
    const ev = await fn();
    rec(journey, name, 'PASS', ev || '');
    return true;
  } catch (e) {
    const s = page ? await shot(page, `${journey}-${tag}-FAIL-${name.replace(/\W+/g, '-').slice(0, 40)}`) : '';
    rec(journey, name, 'FAIL', `${page ? page.url().replace(BASE, '') : ''} ${String(e.message).split('\n')[0].slice(0, 220)} shot=${s}`);
    return false;
  }
}
export function expect(cond, msg) { if (!cond) throw new Error('expected: ' + msg); }
export async function dismissHints(page) { for (const t of ['Not now', 'Got it', 'Dismiss']) { const l = page.locator(`.hint__btn:has-text("${t}"), [data-guide-dismiss]`).first(); if (await l.isVisible().catch(() => false)) await l.click().catch(() => {}); } }
export function save(name) { fs.mkdirSync((process.env.QJ || '/tmp/qa-j')+'', { recursive: true }); fs.writeFileSync(`${process.env.QJ || '/tmp/qa-j'}/${name}.json`, JSON.stringify(results, null, 1)); }
export async function makeUser(browser, view, theme, name, role = 'Music Producer', city = 'Atlanta') {
  const link = await makeInvite(browser);
  const email = `qa-${name.toLowerCase().replace(/\W/g, '')}-${RUN}@test.local`;
  const ctx = await newCtx(browser, view, theme); const p = await ctx.newPage(); const log = watch(p);
  await joinViaInvite(p, link, email);
  await p.setInputFiles('input[type=file]', '/tmp/qa-img/cover-03.jpg'); await p.waitForTimeout(1200);
  await p.fill('input[name=displayName]', name);
  await p.locator(`label:has-text("${role}")`).first().click();
  await p.fill('input[placeholder*="City"]', city); await p.waitForTimeout(1200);
  await p.locator(`text=${city}, GA`).first().click();
  await p.click('button:has-text("Go live")'); await p.waitForURL(/\/start/); await p.waitForTimeout(2000);
  const handle = (await p.locator('text=/opuscollect.net\\//').first().innerText()).split('/').pop().trim();
  await ctx.storageState({ path: `${process.env.QJ || '/tmp/qa-j'}/${RUN}-${name.replace(/\W/g, '')}.json` });
  return { ctx, p, log, email, handle, name };
}

import { execSync } from 'node:child_process';
// Local-only: the sign-up limiter is 10/hour per IP and every test browser shares 127.0.0.1. Reset it between users.
export function clearLimits() { try { execSync(`cd ${new URL('../..', import.meta.url).pathname} && npx wrangler d1 execute opus-db --local --command "DELETE FROM rate_limits" >/dev/null 2>&1`); } catch {} }

// Four published members shared by journeys B to E (created once per RUN through the real invitation flow; state in /tmp/qa-j/users-<RUN>.json).
export async function users(browser) {
  const f = `${process.env.QJ || '/tmp/qa-j'}/users-${RUN}.json`;
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f));
  const out = {};
  for (const [k, name, role] of [['host', `Hana Host ${RUN}`, 'Music Producer'], ['guest', `Gus Guest ${RUN}`, 'Vocalist'], ['third', `Thea Third ${RUN}`, 'Songwriter'], ['owner', `Otto Owner ${RUN}`, 'Audio Engineer']]) {
    const u = await makeUser(browser, 'desktop', 'dark', name, role);
    out[k] = { name, handle: u.handle, email: u.email, state: `${process.env.QJ || '/tmp/qa-j'}/${RUN}-${name.replace(/\W/g, '')}.json` };
    await u.ctx.close();
  }
  fs.writeFileSync(f, JSON.stringify(out, null, 1));
  return out;
}
