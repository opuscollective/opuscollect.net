import { createRequire } from 'module';
const require = createRequire('/home/user/opuscollect.net/scripts/qa-profiles/login.mjs');
const { chromium } = require('playwright');
const B = process.env.BASE || 'http://localhost:4321';
const widths = (process.env.W || '1440,390').split(',').map(Number);
const browser = await chromium.launch();
const sig = () => { const m = document.getElementById('main'); const vis = [...m.querySelectorAll('*')].filter(e => e.offsetWidth > 0).length; return { n: m.querySelectorAll('*').length, vis, text: m.innerText.replace(/\s+/g,' ').length, title: document.title, cur: [...document.querySelectorAll('[data-rail] [aria-current]')].map(a=>a.getAttribute('href')).join(','), css: document.head.querySelectorAll('link[rel=stylesheet],style').length, h: document.documentElement.scrollHeight }; };
for (const w of widths) {
  const ctx = await browser.newContext({ storageState: '' + (process.env.STATE || '/tmp/qa/owner.json') + '', viewport: { width: w, height: w > 600 ? 900 : 844 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push('PAGEERR ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|Failed to load resource/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
  await page.goto(B + '/me', { waitUntil: 'load' }); const me = new URL(page.url()).pathname;
  const pages = (process.env.P ? process.env.P.split(',') : ['/discover', '/sounds', '/network', '/account', me, '/works', '/events', '/studios', '/account/connected', '/account/profile', '/world/cities']);
  console.log('\n#### width', w, 'profile', me);
  for (const p of pages) {
    errs.length = 0;
    await page.goto(B + p, { waitUntil: 'load' }); await page.waitForTimeout(1300);
    const s0 = await page.evaluate(sig); const e0 = errs.splice(0);
    await page.goto(B + '/account/world', { waitUntil: 'load' }); await page.waitForTimeout(900);
    const home0 = await page.evaluate(sig);
    await page.evaluate(() => { window.__mark = 1; });
    const ok1 = await page.evaluate((p) => window.opusGo(p), p); await page.waitForTimeout(1500);
    const s1 = await page.evaluate(sig); const r1 = await page.evaluate(() => ({ mark: window.__mark, regs: __soft.regs.length, timers: __soft.timers.length, count: __soft.count, path: location.pathname }));
    await page.evaluate(() => window.opusGo('/account/world')); await page.waitForTimeout(1300);
    const home1 = await page.evaluate(sig);
    await page.evaluate((p) => window.opusGo(p), p); await page.waitForTimeout(1500);
    const s2 = await page.evaluate(sig); const r2 = await page.evaluate(() => ({ mark: window.__mark, regs: __soft.regs.length, timers: __soft.timers.length, count: __soft.count }));
    await page.goBack(); await page.waitForTimeout(1300);
    const home2 = await page.evaluate(sig); const r3 = await page.evaluate(() => ({ mark: window.__mark, path: location.pathname }));
    const same = (a, b) => a.n === b.n && Math.abs(a.vis - b.vis) <= 2 && Math.abs(a.text - b.text) <= 12 && a.title === b.title && a.cur === b.cur && a.css === b.css;
    const verdict = ok1 && r1.mark === 1 && r2.mark === 1 && r3.mark === 1 && same(s0, s1) && same(s0, s2) && same(home0, home1) && same(home0, home2) && !errs.length;
    console.log(verdict ? 'OK  ' : 'FAIL', p, 'soft:', ok1, 'counts', r1.count, r2.count, 'regs', r1.regs, r2.regs, 'timers', r1.timers, r2.timers, 'back->', r3.path);
    if (!verdict) { console.log('   s0', JSON.stringify(s0)); console.log('   s1', JSON.stringify(s1)); console.log('   s2', JSON.stringify(s2)); console.log('   home', JSON.stringify(home0), JSON.stringify(home1), JSON.stringify(home2)); console.log('   fresh errs', e0.length, 'soft errs', errs.slice(0, 6)); }
  }
  await ctx.close();
}
await browser.close();
