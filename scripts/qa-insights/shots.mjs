// Screenshots of Opus Insights against a local server on an isolated fixture database.
// usage: node scripts/qa-insights/shots.mjs <base> <token> <outdir> [views] [sizes] [themes]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [base, token, out, views = 'overview', sizes = '1440,390', themes = 'light'] = process.argv.slice(2);
const H = { 1440: 900, 820: 1180, 390: 844 };
const b = await chromium.launch();
for (const theme of themes.split(',')) for (const w of sizes.split(',').map(Number)) {
  const ctx = await b.newContext({ viewport: { width: w, height: H[w] ?? 900 }, deviceScaleFactor: Number(process.env.DPR ?? 1), reducedMotion: 'reduce' });
  await ctx.addCookies([{ name: 'opus_session', value: token, url: base }, { name: 'opus_in', value: '1', url: base }]);
  await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  for (const v of views.split(',')) {
    const path = v === 'manage' ? '/account/access/manage' : '/account/access?team=0' + (v === 'overview' ? '' : '&v=' + v);
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.screenshot({ path: `${out}/${v}-${w}-${theme}.png`, fullPage: process.env.FULL !== '0' });
    console.log(v, w, theme, 'overflow', over, errs.length ? errs.slice(0, 3) : '');
    errs.length = 0;
  }
  await ctx.close();
}
await b.close();
