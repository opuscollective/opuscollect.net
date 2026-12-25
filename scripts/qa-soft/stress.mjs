import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('/home/user/opuscollect.net/scripts/qa-profiles/login.mjs');
const { chromium } = require('playwright');
const B = process.env.BASE || 'http://localhost:4321';
const browser = await chromium.launch();
for (const w of [1440, 820, 390]) {
  const ctx = await browser.newContext({ storageState: '' + (process.env.STATE || '/tmp/qa/owner.json') + '', viewport: { width: w, height: 900 } });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 160)); });
  await page.goto(B + '/account/world', { waitUntil: 'load' }); await page.waitForTimeout(700);
  await page.evaluate(() => { window.__mark = 1; });
  const places = ['/discover', '/world', '/sounds', '/account', '/world?show=sessions', '/network', '/bogo-fixture', '/works', '/account/world', '/sounds?tab=library', '/events'];
  const regs = [];
  for (let i = 0; i < 36; i++) {
    const p = places[(i * 5 + (i >> 2)) % places.length];
    await page.evaluate((p) => window.opusGo(p), p);
    await page.waitForTimeout(i % 3 === 0 ? 120 : 650); // some of them in a hurry
    if (i % 9 === 8) regs.push(await page.evaluate(() => __soft.regs.length + '/' + __soft.timers.length));
  }
  await page.waitForTimeout(1500);
  const end = await page.evaluate(() => ({ mark: window.__mark, path: location.pathname + location.search, count: __soft.count, going: document.documentElement.classList.contains('is-going'), links: document.head.querySelectorAll('link[rel=stylesheet]').length, pre: document.head.querySelectorAll('link[rel=modulepreload]').length, over: document.documentElement.scrollWidth > innerWidth + 1, n: document.querySelectorAll('#main *').length, canvases: document.querySelectorAll('canvas').length }));
  console.log('w', w, JSON.stringify(end), 'regs/timers at 9,18,27,36:', regs.join(' '), 'errors:', errs.length, errs.slice(0, 4).join(' | '));
  // playing sound stops when the place changes
  await page.evaluate(() => window.opusGo('/sounds')); await page.waitForTimeout(900);
  const play = page.locator('#main .snd__play, #main .dp__play, #main [data-play]').first();
  if (await play.count()) {
    await play.click().catch(() => {}); await page.waitForTimeout(700);
    const playing = await page.evaluate(() => __soft.audio.filter(a => !a.paused).length + [...document.querySelectorAll('audio')].filter(a => !a.paused).length);
    await page.evaluate(() => window.opusGo('/discover')); await page.waitForTimeout(900);
    const after = await page.evaluate(() => __soft.audio.filter(a => !a.paused).length);
    console.log('   sound: playing before', playing, 'after leaving', after);
  } else console.log('   sound: no play control on /sounds in this fixture');
  await ctx.close();
}
// a session that ended: the place is loaded for real and the server sends the member to sign in
{
  const st = JSON.parse(fs.readFileSync('' + (process.env.STATE || '/tmp/qa/owner.json') + '', 'utf8'));
  const ctx = await browser.newContext({ storageState: st, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(B + '/account/world', { waitUntil: 'load' }); await page.waitForTimeout(500);
  await page.evaluate(() => { window.__mark = 1; });
  const all = await ctx.cookies(); await ctx.clearCookies(); await ctx.addCookies(all.filter(c => c.name === 'opus_in'));
  await page.locator('#app-rail a.rail__i[href="/search"]').first().click(); await page.waitForLoadState('load'); await page.waitForTimeout(800);
  console.log('ended session ->', await page.evaluate(() => location.pathname + ' mark=' + window.__mark));
  await ctx.close();
}
await browser.close();
