// Pictures of the posts playground. node scripts/qa-posts/shoot.mjs <out> <name=query@w>... (w: 1440 or 390, +f for the whole page, +2 for sharp)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, ...jobs] = process.argv.slice(2), base = process.env.BASE ?? 'http://localhost:4321', b = await chromium.launch();
await Promise.all(jobs.map(async (j) => {
  const [name, rest] = [j.slice(0, j.indexOf('=')), j.slice(j.indexOf('=') + 1)], [query, size] = rest.split('@'), w = parseInt(size), phone = w < 700;
  const c = await b.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, deviceScaleFactor: size.includes('+2') ? 2 : 1, hasTouch: phone, isMobile: phone }), p = await c.newPage();
  p.on('pageerror', (e) => console.log(name, 'ERROR', e.message)); p.on('response', (r) => r.status() >= 400 && console.log(name, r.status(), r.url()));
  await p.goto(base + '/lab/posts?' + query, { waitUntil: 'load' }); await p.waitForSelector('html.posts-ready', { state: 'attached', timeout: 15000 }); await p.waitForTimeout(900);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) console.log(name, 'sideways', over);
  const y = /\+y(\d+)/.exec(size); if (y) { await p.evaluate((n) => scrollTo({ top: n, behavior: 'instant' }), Number(y[1])); await p.waitForTimeout(900); }
  if (size.includes('+f')) { const h = await p.evaluate(() => document.documentElement.scrollHeight); await p.setViewportSize({ width: w, height: Math.min(h, 9000) }); await p.waitForTimeout(700); }
  await p.screenshot({ path: `${out}/${name}.png` }); await c.close();
}));
await b.close();
