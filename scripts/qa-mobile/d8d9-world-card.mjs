// D8 + D9 (phone emulation 320/390/430, local only): a tap on any portrait in World opens the card sheet and never
// navigates (D9); the sheet is sized to its content, not full height (D8, a bare profile). Needs /tmp/qa/bogo-fixture.json.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8841', SHOTS = process.env.SHOTS || '';
const b = await chromium.launch(); let checks = 0, fails = 0; const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };
for (const w of [320, 390, 430]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, storageState: '/tmp/qa/bogo-fixture.json', baseURL: BASE });
  await ctx.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); localStorage.setItem('opus.guide.off', '1'); } catch {} });
  const p = await ctx.newPage(); await p.goto('/world', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  // every distinct kind of portrait row on the page
  const sels = ['.wh__on [data-pid] a', '.wp__results .ptr__hit', '.wg .ptr__hit'];
  let tried = 0;
  for (const sel of sels) {
    const n = await p.locator(sel).locator('visible=true').count(); if (!n) continue;
    await p.goto('/world', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
    const el = p.locator(sel).locator('visible=true').first(); await el.scrollIntoViewIfNeeded(); await el.tap(); tried++;
    await p.waitForTimeout(1500);
    ok(new URL(p.url()).pathname === '/world', `${w} ${sel}: stays on /world (now ${p.url().replace(BASE, '')})`);
    ok(await p.locator('.world__preview.is-open').count() === 1, `${w} ${sel}: card sheet open`);
    const h = await p.evaluate(() => { const e = document.querySelector('.world__preview.is-open'); return e ? [e.getBoundingClientRect().height, innerHeight, e.querySelector('.pvw__body').scrollHeight, e.querySelector('.pvw__body').clientHeight] : null; });
    if (h) console.log(`${w} ${sel}: sheet ${Math.round(h[0])}px of ${h[1]}, body content ${h[2]} in ${h[3]}`);
    if (h && h[2] <= h[3] + 1) ok(h[0] < h[1] * 0.85, `${w} ${sel}: sheet sized to content (${Math.round(h[0])} of ${h[1]})`);
    if (SHOTS && sel === sels[0]) await p.screenshot({ path: `${SHOTS}d8-world-card-${w}.png` });
  }
  ok(tried >= 1, `${w} found portraits to tap`);
  await ctx.close();
}
await b.close(); console.log(`d8d9-world-card: ${checks} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
