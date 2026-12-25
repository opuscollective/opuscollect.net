// What Opus costs to use, measured the same way before and after a change (LOCAL build, Chromium, 4x slower processor).
// Usage: BASE=http://localhost:8787 OUT=/tmp/before.json node scripts/qa-interact/measure.mjs
// Per place: requests, script and style bytes as sent, long tasks, layout shift, and frames over 34 ms while scrolling.
// Then: how long a move between two places takes from the press to the new page (soft navigation), cold and after a hover.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8787';
const b = await chromium.launch();
const PLACES = ['/account/world', '/messages', '/search', '/sounds', '/network', '/bogo-fixture', '/account'];
const VIEWS = [{ n: 'desktop', o: { viewport: { width: 1440, height: 900 } } }, { n: 'phone', o: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }];
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const out = {};
const one = async (v, path) => {
  const c = await b.newContext({ ...v.o, storageState: '/tmp/qa/bogo-fixture.json' });
  await c.addInitScript(() => { window.__m = { cls: 0, long: 0, longs: 0 }; try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__m.cls += e.value; })).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__m.long += e.duration; window.__m.longs++; })).observe({ type: 'longtask', buffered: true }); } catch {} });
  const p = await c.newPage(), s = await c.newCDPSession(p);
  await s.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  let req = 0, js = 0, css = 0; const urls = [];
  p.on('requestfinished', async (r) => { req++; urls.push(new URL(r.url()).pathname); const z = await r.sizes().catch(() => null); const t = r.resourceType(); if (z && t === 'script') js += z.responseBodySize; if (z && t === 'stylesheet') css += z.responseBodySize; });
  await p.goto(base + path, { waitUntil: 'load' }); await p.waitForTimeout(1300);
  const load = await p.evaluate(() => ({ ...window.__m, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null }));
  const frames = await p.evaluate(() => new Promise((res) => { const t = []; let last = performance.now(), n = 0; const f = (now) => { t.push(now - last); last = now; scrollBy(0, 24); if (++n < 90) requestAnimationFrame(f); else res(t.slice(1)); }; requestAnimationFrame(f); }));
  const r = { req, js, css, cls: +load.cls.toFixed(4), longMs: Math.round(load.long), longs: load.longs, fcp: Math.round(load.fcp), slowFrames: frames.filter((x) => x > 34).length, medFrame: +med(frames).toFixed(1) };
  await c.close(); return r;
};
for (const v of VIEWS) for (const path of v.n === 'phone' ? PLACES.slice(0, 3) : PLACES) { const rs = [await one(v, path), await one(v, path), await one(v, path)]; const r = {}; for (const k of Object.keys(rs[0])) r[k] = med(rs.map((x) => x[k])); out[v.n + ' ' + path] = r; }
// moving between places
const c = await b.newContext({ ...VIEWS[0].o, storageState: '/tmp/qa/bogo-fixture.json' }), p = await c.newPage();
await p.goto(base + '/account/world', { waitUntil: 'load' }); await p.waitForTimeout(1200);
const move = async (href, hover) => { const a = p.locator(`#app-rail a.rail__i[href="${href}"]`).first(); const bb = await a.boundingBox(); await p.mouse.move(900, 500); await p.waitForTimeout(150); if (hover) { await p.mouse.move(bb.x + 20, bb.y + 15); await p.waitForTimeout(400); }
  await p.evaluate(() => { window.__t = 0; const main = document.getElementById('main'); addEventListener('click', () => { window.__t = performance.now(); }, { once: true, capture: true }); window.__d = new Promise((r) => new MutationObserver((_, o) => { o.disconnect(); requestAnimationFrame(() => r(performance.now() - window.__t)); }).observe(main, { childList: true })); });
  await p.mouse.click(bb.x + 20, bb.y + 15); const ms = await p.evaluate(() => window.__d); await p.waitForTimeout(500); return Math.round(ms); };
const cold = [], warm = [];
for (let i = 0; i < 4; i++) { cold.push(await move('/sounds', false)); cold.push(await move('/search', false)); await p.waitForTimeout(100); warm.push(await move('/sounds', true)); warm.push(await move('/search', true)); }
out.move = { press: med(cold), hovered: med(warm) };
await b.close();
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
for (const [k, r] of Object.entries(out)) console.log(k.padEnd(26), JSON.stringify(r));
