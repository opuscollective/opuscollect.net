// Phone screenshots and visible word counts of every onboarding screen, for before/after comparison.
//   BASE=http://localhost:8817 DIR=/mnt/project-files/mobile-2026-12-14/onboarding/after/ WIDTH=390 node scripts/qa-onboarding/shots.mjs
// Makes one invitation (in the local database) and one new account. Words = innerText of the form column at the given width.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { chromium, BASE, uniq, resetLimits } from './lib.mjs';
resetLimits();
const DIR = process.env.DIR || '/tmp/qa-ob-shots/';
const W = Number(process.env.WIDTH || 390);
const THEME = process.env.THEME || 'light';
fs.mkdirSync(DIR, { recursive: true });
const root = new URL('../..', import.meta.url).pathname;
const code = 'qashot' + Date.now().toString(36).slice(-6);
execSync(`npx wrangler d1 execute opus-db --local --command "INSERT INTO access_invites (code, note, max_uses, uses, created_at, expires_at) VALUES ('${code}', 'qa-shots', 1, 0, ${Date.now()}, ${Date.now() + 864e5})"`, { cwd: root, stdio: 'ignore' });
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: W, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: THEME });
await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch { /* fine */ } }, THEME);
const p = await ctx.newPage();
const words = {};
async function grab(name) {
  await p.waitForLoadState('load');
  const n = await p.evaluate(() => {
    const el = document.querySelector('.au__main') || document.querySelector('main') || document.body;
    return (el.innerText.match(/\S+/g) || []).length;
  });
  const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  words[name] = n + (over ? ' (OVERFLOWS)' : '');
  await p.screenshot({ path: DIR + name + '.png', fullPage: true });
}
await p.goto(BASE + '/sign-in'); await grab('sign-in');
await p.goto(BASE + '/forgot-password'); await grab('forgot-password');
await p.goto(BASE + '/reset-password?token=x'); await grab('reset-password');
await p.goto(BASE + '/sign-up'); await grab('sign-up-gate');
await p.goto(BASE + '/invite/' + code); await grab('invite');
await p.goto(BASE + '/invite/notacode99'); await grab('invite-bad');
await p.locator('a.btn-app').first().click().catch(() => {});
await p.goto(BASE + '/invite/' + code);
await p.locator('.au__acts a').first().click();
await p.waitForSelector('[data-signup]'); await grab('sign-up-form');
// Wrong submit: errors beside the fields.
await p.click('[data-signup] button[type=submit]');
await p.waitForSelector('[data-signup] .field__error, [data-signup] [data-status]:not(:empty)', { timeout: 5000 }).catch(() => {});
await grab('sign-up-errors');
await p.fill('[data-signup] input[name=email]', uniq('shot') + '@example.test');
await p.fill('[data-signup] input[name=password]', 'correct horse battery');
for (const box of await p.locator('[data-signup] input[type=checkbox], [data-consent]').all()) await box.check().catch(() => {});
await p.click('[data-signup] button[type=submit]');
await p.waitForSelector('[data-su-code]:not([hidden])', { timeout: 15000 });
await p.waitForSelector('[data-cc-msg]:has-text("Preview only")', { timeout: 10000 });
await grab('code');
const c = (await p.textContent('[data-cc-msg]')).match(/(\d{6})/)[1];
await p.locator('.otp input').first().fill(c);
await p.waitForURL(/\/start/, { timeout: 15000 });
await p.waitForSelector('[data-basics]'); await grab('start');
await p.click('[data-go]');
await p.waitForSelector('.field__error', { timeout: 5000 }).catch(() => {});
await grab('start-errors');
await p.setInputFiles('[data-photo]', process.env.PHOTO || '/tmp/qa-img/cover-01.jpg').catch(() => {});
await p.waitForSelector('[data-photo-status]:has-text("Looks good")', { timeout: 10000 }).catch(() => {});
await p.fill('input[name=displayName]', 'Shot Person');
await p.click('label.chip:has-text("Producer")');
await p.fill('[data-cf-text]', 'Birmingham');
await p.waitForSelector('[data-cf-list] li', { timeout: 10000 });
await p.locator('[data-cf-list] li').first().click();
await p.click('[data-go]');
await p.waitForSelector('[data-live]', { timeout: 20000 });
await p.waitForTimeout(600); // the entrance animation (420 ms) settles before the picture
await grab('live');
console.log(JSON.stringify(words, null, 1));
await b.close();
