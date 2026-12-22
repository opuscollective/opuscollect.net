// Screenshots and a short browser journey of the feed on a LOCAL server. Usage: BASE=... node scripts/qa-feed/shoot.mjs [outdir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.env.BASE || 'http://localhost:8787';
const out = process.argv[2] || '/tmp/qa/feed';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errs = [];
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) pass++; else { fail++; console.log('FAIL', what); } };
for (const [name, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
  const ctx = await browser.newContext({ baseURL: base, storageState: '/tmp/qa/bogo-fixture.json', viewport: { width: w, height: h }, colorScheme: 'light', deviceScaleFactor: 2, isMobile: name === 'phone', hasTouch: name === 'phone' });
  await ctx.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); } catch {} });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(name + ' console: ' + m.text().slice(0, 200)); });
  await page.goto('/account/world', { waitUntil: 'networkidle' });
  ok(await page.locator('[data-post]').count() >= 4, name + ': posts are drawn');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': no sideways overflow');
  await page.screenshot({ path: `${out}/home-${name}.png` });
  // like
  const like = page.locator('[data-post] [data-act="like"][aria-pressed="false"]').first();
  await like.click(); await page.waitForTimeout(400);
  ok(await page.locator('[data-post] [data-act="like"][aria-pressed="true"]').count() > 0, name + ': like answers');
  // comments sheet
  await page.locator('[data-post] [data-act="comment"]').nth(1).click();
  await page.waitForSelector('#fd-comments[open]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/comments-${name}.png` });
  await page.fill('#fd-comments textarea', 'From the browser check');
  await page.click('#fd-comments button[type="submit"]');
  await page.waitForTimeout(600);
  ok((await page.locator('#fd-comments [data-c]').count()) >= 1, name + ': a comment is added in the sheet');
  await page.click('#fd-comments [data-sheet-close]'); await page.waitForTimeout(400);
  // composer
  await page.locator(name === 'phone' ? '.fd-fab' : '.fd-new').click();
  await page.waitForSelector('#fd-new[open]');
  await page.fill('[data-new-text]', 'Posted from the ' + name + ' check ' + Date.now());
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/composer-${name}.png` });
  const before = await page.locator('[data-feed-list]:not([hidden]) [data-post]').count();
  await page.click('[data-new-send]');
  await page.waitForTimeout(1200);
  ok(!(await page.locator('#fd-new[open]').count()), name + ': the composer closes after posting');
  ok((await page.locator('[data-feed-list]:not([hidden]) [data-post]').count()) === before + 1, name + ': the new post appears at the top');
  // Following tab
  await page.click('[data-feed-tab="following"]'); await page.waitForTimeout(900);
  ok(await page.locator('[data-feed-list][data-tab="following"] [data-post]').count() > 0, name + ': Following loads');
  await page.click('[data-feed-tab="for-you"]'); await page.waitForTimeout(300);
  // audio keeps playing across a page change
  const play = page.locator('[data-fa-play]').first();
  await play.scrollIntoViewIfNeeded(); await play.click(); await page.waitForTimeout(1500);
  const s1 = await page.evaluate(() => window.opusPlayer?.state());
  ok(!!s1?.src && (s1.playing || s1.loading), name + ': audio starts (' + JSON.stringify(s1) + ')');
  await page.screenshot({ path: `${out}/playing-${name}.png` });
  await page.evaluate(() => window.opusGo ? window.opusGo('/discover') : (location.href = '/discover'));
  await page.waitForTimeout(1800);
  const s2 = await page.evaluate(() => ({ s: window.opusPlayer?.state(), path: location.pathname, dock: !!document.querySelector('.pdock:not([hidden])') }));
  ok(s2.path === '/discover' && !!s2.s?.src && s2.s.t >= (s1?.t ?? 0), name + ': audio continues on the next page (' + JSON.stringify(s2) + ')');
  await page.screenshot({ path: `${out}/discover-playing-${name}.png` });
  await page.evaluate(() => window.opusGo?.('/account/world')); await page.waitForTimeout(1500);
  ok(await page.locator('[data-audio][data-state="playing"], [data-audio][data-state="paused"], [data-audio][data-state="loading"]').count() > 0, name + ': back on Home the post shows it is the one playing');
  // profile
  await page.evaluate(() => window.opusPlayer?.close());
  await page.goto('/producer-test', { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${out}/profile-${name}.png`, fullPage: true });
  ok(await page.locator('[data-follow]').count() > 0, name + ': Follow is on the profile');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': profile has no sideways overflow');
  await page.goto('/producer-test#posts', { waitUntil: 'networkidle' }); await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/profile-posts-${name}.png` });
  await page.goto('/account/yours', { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${out}/yours-${name}.png` });
  const pid = await page.evaluate(async () => (await (await fetch('/api/feed?tab=for-you')).json()).html.match(/data-post="([^"]+)"/)?.[1]);
  await page.goto('/p/' + pid, { waitUntil: 'networkidle' }); await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/post-${name}.png` });
  await ctx.close();
}
await browser.close();
console.log([...new Set(errs)].join('\n') || 'no page errors');
console.log(pass + ' passed, ' + fail + ' failed');
