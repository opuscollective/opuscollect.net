// D7: /world on a slow connection draws the list skeleton (search, tabs, round placeholder shapes) before data and scripts arrive.
// Emulation: CDP network throttling (latency 400 ms, 50 KB/s) on a 390 phone. Local only. Needs /tmp/qa/bogo-fixture.json.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8841', SHOTS = process.env.SHOTS || '/tmp/qa-shots/';
const b = await chromium.launch(); let fails = 0, checks = 0; const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };
for (const w of [320, 390, 430]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, storageState: '/tmp/qa/bogo-fixture.json', baseURL: BASE });
  await ctx.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); } catch {} });
  const p = await ctx.newPage(); const c = await ctx.newCDPSession(p); await c.send('Network.enable');
  await c.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 50 * 1024 });
  // hold back scripts and the API so we see exactly what the HTML + CSS alone draw
  await p.route(/\/api\/|\/_astro\/.*\.js|\.mjs/, (r) => setTimeout(() => r.continue().catch(() => {}), 9000));
  const t0 = Date.now(); const nav = p.goto(BASE + '/world', { waitUntil: 'commit' }).catch(() => {});
  let first = 0, snap = false;
  for (let i = 0; i < 40 && !snap; i++) {
    await p.waitForTimeout(250);
    const r = await p.evaluate(() => { const s = [...document.querySelectorAll('.wsk')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.top < innerHeight; }); const sh = document.querySelector('.world__panel'); const st = sh ? getComputedStyle(sh) : null; return { n: s.length, vh: innerHeight, panelTop: sh ? Math.round(sh.getBoundingClientRect().top) : -1, view: document.querySelector('[data-world]')?.dataset.view, search: !!document.querySelector('.wp__search') && document.querySelector('.wp__search').getBoundingClientRect().top < innerHeight }; }).catch(() => null);
    if (r && r.n >= 2) { first = Date.now() - t0; snap = true; await p.screenshot({ path: `${SHOTS}d7-world-skeleton-${w}.png` }); ok(r.view === 'list', `${w} first paint is the list, not the map sheet (view ${r.view})`); ok(r.search, `${w} search visible with skeleton`); ok(r.panelTop < 200, `${w} panel starts near the top, not parked at the bottom (${r.panelTop})`); }
  }
  ok(snap, `${w} skeleton drawn before scripts/API arrived`); console.log(w, 'skeleton visible at', first, 'ms');
  await ctx.close();
}
await b.close(); console.log(`d7-world-slow: ${checks} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
