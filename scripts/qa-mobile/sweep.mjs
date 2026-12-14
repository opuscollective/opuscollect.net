// Phone sweep (QA): per route x width x member x theme: horizontal overflow, clipped text, paragraphs of instruction, word count,
// wide buttons, stacked empty states. Usage: BASE=... node sweep.mjs <label> <storageState.json> [--widths=320,375,...] [--themes=light,dark]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8832';
const [label, state] = process.argv.slice(2);
const flag = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=')[1];
const widths = flag('widths', '320,375,390,393,414,430').split(',').map(Number);
const themes = flag('themes', 'light').split(',');
const handle = flag('handle', 'bogo-fixture');
const SHOTS = '/tmp/sweep/' + label + '/'; fs.mkdirSync(SHOTS, { recursive: true });
const routes = ['/discover', '/account/world', '/world', '/world?show=sessions', '/demos', '/demos/new', '/sessions/new', '/sessions/requests', '/network', '/works/mine', '/works/add', '/services', '/studios', '/business', '/account', '/account/profile', '/account/availability', '/account/page', '/account/photos', '/account/help', '/account/invite', '/events', '/clans/mine', '/' + handle, '/' + handle + '?edit=1', '/about'];
const b = await chromium.launch(); const out = [];
for (const th of themes) for (const w of widths) {
  const ctx = await b.newContext({ viewport: { width: w, height: w <= 375 ? 667 : 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, baseURL: BASE, storageState: state });
  await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, th);
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  await p.addLocatorHandler(p.locator('.hint__btn:has-text("Not now")').first(), async (el) => { await el.click().catch(() => {}); }).catch(() => {});
  for (const r of routes) {
    try {
      await p.goto(BASE + r, { waitUntil: 'load' }); await p.waitForTimeout(1500);
      const m = await p.evaluate(() => {
        const vw = innerWidth; const vis = (e) => { const c = e.getBoundingClientRect(); const s = getComputedStyle(e); return c.width > 0 && c.height > 0 && s.visibility !== 'hidden'; };
        const main = document.querySelector('main') || document.body;
        const words = (main.innerText || '').split(/\s+/).filter(Boolean).length;
        const paras = [...main.querySelectorAll('p, .sub, .hint, small, [class*=lede], [class*=note]')].filter(vis).map((e) => e.innerText.trim()).filter((t) => t.split(/\s+/).length >= 14).slice(0, 3);
        const inScroller = (e) => { for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
        const clipped = [...document.querySelectorAll('main *, header *')].filter((e) => vis(e) && !/sr-only/.test(e.className) && !inScroller(e) && e.children.length === 0 && e.textContent.trim()).filter((e) => { const c = e.getBoundingClientRect(); const s = getComputedStyle(e); return c.right > vw + 1 || c.left < -1 || (e.scrollWidth > e.clientWidth + 2 && s.overflowX !== 'visible' && s.textOverflow !== 'ellipsis' && e.clientWidth > 0); }).slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + (e.className || '').toString().slice(0, 30) + ':' + e.textContent.trim().slice(0, 30));
        const wide = [...main.querySelectorAll('a.btn-app, button.btn-app, .px-btn, .ds-btn')].filter(vis).filter((e) => e.getBoundingClientRect().width >= vw - 48).map((e) => e.innerText.trim().slice(0, 25));
        const empties = main.querySelectorAll('.state:not(.state--plain)').length;
        return { overflow: document.documentElement.scrollWidth - vw, words, paras, clipped, wide, empties, h1: (document.querySelector('h1')?.innerText || '').slice(0, 40), title404: /doesn.t exist/.test(main.innerText) };
      });
      const rec = { th, w, r, ...m }; out.push(rec);
      if (m.overflow > 0 || m.clipped.length) await p.screenshot({ path: SHOTS + `${r.replace(/\W+/g, '_')}-${w}-${th}.png` }).catch(() => {});
    } catch (e) { out.push({ th, w, r, err: String(e.message).split('\n')[0] }); }
  }
  await ctx.close();
}
fs.writeFileSync(`/tmp/sweep/${label}.json`, JSON.stringify(out, null, 1)); await b.close();
const bad = out.filter((o) => o.err || o.overflow > 0 || o.clipped?.length);
console.log(label, 'visits', out.length, 'overflow', out.filter((o) => o.overflow > 0).length, 'clipped', out.filter((o) => o.clipped?.length).length, 'errs', out.filter((o) => o.err).length);
for (const o of bad.slice(0, 40)) console.log(JSON.stringify({ r: o.r, w: o.w, th: o.th, ov: o.overflow, c: o.clipped, e: o.err }));
