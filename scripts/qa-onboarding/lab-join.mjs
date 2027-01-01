/** Walks /lab/join signed out: an established city, a first creative, no city. Nothing may be written to Opus. */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
const run = async (n, city) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const p = await c.newPage(); const errs = [], writes = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('request', r => { if (r.url().includes('/api/') ) writes.push(r.method() + ' ' + new URL(r.url()).pathname); }); p.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
  await p.goto('http://localhost:8787/lab/join'); await p.waitForTimeout(1500); await p.fill('[name=displayName]', 'Ama Boateng'); await p.waitForTimeout(800); await p.screenshot({ path: `/tmp/l${n}a.png` });
  await p.click('[data-s=who] [type=submit]'); await p.waitForSelector('[data-s=what]:not([hidden])'); await p.waitForTimeout(900); await p.click('[data-near] [data-role=producer]'); await p.click('[data-s=what] [type=submit]'); await p.waitForSelector('[data-s=where]:not([hidden])'); await p.waitForTimeout(1200);
  if (city) { await p.click('[data-search]'); await p.fill('[data-cf-text]', city); await p.waitForTimeout(900); await p.click('.cf__list li >> nth=0'); await p.waitForTimeout(900); await p.screenshot({ path: `/tmp/l${n}b.png` }); await p.click('[data-s=where] [type=submit]'); await p.waitForSelector('[data-s=city]:not([hidden])'); await p.waitForTimeout(4200); await p.screenshot({ path: `/tmp/l${n}c.png` }); console.log(city, '|', await p.textContent('[data-c-n] .sr-only'), await p.textContent('[data-c-title]')); await p.click('[data-to-world]'); }
  else await p.click('[data-skip]:visible');
  await p.waitForSelector('[data-s=welcome]:not([hidden])'); await p.waitForTimeout(3500); await p.screenshot({ path: `/tmp/l${n}d.png` }); console.log('world', await p.textContent('[data-w-n] .sr-only')); await p.click('[data-enter]'); await p.waitForTimeout(2000); console.log(p.url(), await p.isVisible('[data-s=who]'), errs, writes); await c.close(); };
await Promise.all([run(1, 'Birmingham'), run(2, 'Reykjavik'), run(3, '')]); await b.close();
