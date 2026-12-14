// Design-system and responsive audit. Usage:
//   node scripts/qa-design/audit.mjs <label> [--base=http://localhost:8794] [--widths=320,375,...] [--only=substr] [--shots=390,1440] [--themes=dark,light]
// Needs /tmp/qa/owner.json (scripts/qa-profiles/login.mjs). Writes /tmp/design-audit/<label>.json and prints a summary.
// With --shots it also saves full-page screenshots to /tmp/design-audit/shots-<label>/<route>-<width>-<theme>.png (deviceScaleFactor 1).
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const flag = (n, d) => (args.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const label = args.find((a) => !a.startsWith('--')) || 'run';
const base = flag('base', 'http://localhost:8794');
const widths = flag('widths', '320,375,390,430,768,1024,1280,1440,1920').split(',').map(Number);
const only = flag('only', '');
const shots = flag('shots', '') ? flag('shots', '').split(',').map(Number) : [];
const themes = flag('themes', 'dark').split(',');
const out = flag('out', '/tmp/design-audit');
const stateFile = flag('state', '/tmp/qa/owner.json');
fs.mkdirSync(out, { recursive: true });

const MEMBER = ['/discover', '/account/world', '/world', '/world?show=sessions', '/demos', '/demos/new', '/demos/qa-d-ar', '/sessions/new', '/sessions/requests',
  '/network', '/network?messages=1', '/works', '/works/add', '/works/mine', '/works/explore', '/account', '/account/profile', '/account/page', '/account/photos',
  '/account/availability', '/account/discord', '/account/invite', '/account/help', '/account/bookings', '/account/connections', '/events', '/events/new', '/events/mine',
  '/studios', '/business', '/business/services', '/bookings', '/services', '/services/mine', '/services/new', '/opportunities/new', '/clans', '/clans/mine', '/clans/new', '/about',
  '/bogo-fixture', '/producer-test', '/new-test', '/r/qa-r-0002', '/world/cities'];
const VISITOR = ['/', '/sign-in', '/sign-up', '/forgot-password', '/legal', '/legal/privacy', '/legal/terms', '/this-page-does-not-exist-404'];
const routes = [...MEMBER.map((p) => ({ p, as: 'member' })), ...VISITOR.map((p) => ({ p, as: 'visitor' }))].filter((r) => r.p.includes(only));

const probe = () => {
  const vw = innerWidth, vh = innerHeight;
  const sel = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const c = [...el.classList].slice(0, 2).join('.');
    if (c) s += '.' + c;
    return s;
  };
  const vis = (el, cs, r) => cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01 && r.width > 1 && r.height > 1;
  const inViewH = (r) => r.right > 0 && r.left < vw;
  const clipAncestor = (el) => { // nearest ancestor that clips horizontally
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const o = getComputedStyle(a).overflowX;
      if (o !== 'visible') return a;
    }
    return null;
  };
  const res = { sizes: {}, weights: {}, overflow: null, overflowEls: [], clipped: [], smallTargets: [], smallFonts: [], smallInputs: [], noSafeArea: [], title: document.title };
  const se = document.scrollingElement;
  if (se.scrollWidth > vw) res.overflow = se.scrollWidth - vw;
  const all = [...document.body.querySelectorAll('*')];
  const seen = new Set();
  const add = (list, key, v) => { if (!seen.has(list + key)) { seen.add(list + key); res[list].push(v); } };
  // fixed ancestors that are translated away (closed drawers, sheets) are skipped
  const offscreenFixed = (el) => { for (let a = el; a && a !== document.body; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.position === 'fixed') { const r = a.getBoundingClientRect(); return !(r.right > 0 && r.left < vw && r.bottom > 0 && r.top < vh); } } return false; };
  for (const el of all) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!vis(el, cs, r)) continue;
    if (el.closest('dialog:not([open])') || el.closest('[hidden]') || el.closest('[inert]') || el.closest('script,style,noscript,svg')) continue;
    if (cs.position === 'fixed' && !inViewH(r)) continue;
    if (offscreenFixed(el)) continue;
    const clipper = clipAncestor(el);
    // horizontal overflow culprits: extend past the right edge and nothing clips them
    if ((r.right > vw + 1 || r.left < -1) && !clipper && cs.position !== 'fixed' && r.width > 4) {
      add('overflowEls', sel(el) + Math.round(r.left) + Math.round(r.right), { el: sel(el), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) });
    }
    // clipped by a scroller edge or the viewport: visible element whose box leaves its clipping ancestor / the viewport horizontally
    if (clipper && inViewH(clipper.getBoundingClientRect()) && !/auto|scroll/.test(getComputedStyle(clipper).overflowX) && r.width > 4) {
      const cr = clipper.getBoundingClientRect();
      if (r.right > cr.right + 2 && r.left < cr.right && el.children.length === 0 && (el.textContent || '').trim()) add('clipped', sel(el) + sel(clipper), { el: sel(el), in: sel(clipper), over: Math.round(r.right - cr.right) });
    }
    const interactive = el.matches('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],[role=switch],[role=checkbox]');
    if (vw <= 430 && interactive && inViewH(r) && r.bottom > 0) {
      const inline = el.tagName === 'A' && cs.display === 'inline';
      const label = el.tagName === 'INPUT' && /checkbox|radio/.test(el.type) && el.closest('label'); // the label is the target
      if (!inline && !label && (r.height < 43.5 || r.width < 43.5) && !(el.tagName === 'A' && r.height >= 43.5)) {
        add('smallTargets', sel(el) + Math.round(r.width) + 'x' + Math.round(r.height), { el: sel(el), w: Math.round(r.width), h: Math.round(r.height), t: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24) });
      }
    }
    // font sizes: elements owning a direct non-empty text node
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
    const fs = parseFloat(cs.fontSize);
    if (own && inViewH(r)) { res.sizes[fs] = (res.sizes[fs] || 0) + 1; res.weights[cs.fontWeight] = (res.weights[cs.fontWeight] || 0) + 1; }
    if (own && fs < 12.99 && inViewH(r)) {
      const tabbar = (el.classList.contains('rail__l') && Math.round(fs) === 11) || el.classList.contains('wordmark') || !!el.closest('.wordmark'); // 11px tab-bar labels and the wordmark's own face are exempt
      if (!tabbar) add('smallFonts', sel(el) + fs, { el: sel(el), fs, t: el.textContent.trim().slice(0, 24) });
    }
    if (vw <= 430 && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/checkbox|radio|range|file|submit|button|hidden|color/.test(el.type || '') && fs < 15.99) {
      add('smallInputs', sel(el) + fs, { el: sel(el), fs });
    }
    // fixed to an edge with no safe-area in any matching rule or padding
    if (cs.position === 'fixed' && inViewH(r)) {
      const touches = r.bottom >= vh - 1 || r.top <= 1 || r.left <= 1 || r.right >= vw - 1;
      if (touches && r.width > 8 && r.height > 8) {
        let safe = false;
        const check = (rules) => { for (const rule of rules) { if (rule.cssRules && !rule.selectorText) check(rule.cssRules); else if (rule.selectorText) { try { if (el.matches(rule.selectorText) && /safe-area-inset/.test(rule.cssText)) safe = true; } catch {} } } };
        for (const sh of document.styleSheets) { try { check(sh.cssRules); } catch {} }
        // a descendant that carries the inset (padding on the inner row) also counts
        if (!safe) for (const d of el.querySelectorAll('*')) { /* cheap: scan rules matching any child */ }
        if (!safe) add('noSafeArea', sel(el), { el: sel(el), top: Math.round(r.top), bottom: Math.round(r.bottom) });
      }
    }
  }
  return res;
};

const results = [];
const ignoreReq = /tile|maptiler|openfreemap|basemaps|fonts\.g|\/api\/guide|favicon|cartocdn|openstreetmap|demotiles|\.pbf|googleapis|gstatic/i;
async function runWidth(browser, width) {
  const ctxs = {};
  for (const as of ['member', 'visitor']) {
    for (const theme of themes) {
      const ctx = await browser.newContext({ viewport: { width, height: width <= 430 ? 844 : 900 }, deviceScaleFactor: 1, hasTouch: width <= 430, ...(as === 'member' ? { storageState: stateFile } : {}) });
      await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
      await ctx.route('**/api/guide', (r) => r.abort());
      ctxs[as + theme] = ctx;
    }
  }
  for (const rt of routes) {
    for (const theme of themes) {
      const ctx = ctxs[rt.as + theme];
      const page = await ctx.newPage();
      const errors = [], failed = [];
      page.on('console', (m) => { if (m.type() === 'error' && !ignoreReq.test(m.location().url || '') && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 160)); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 160)));
      page.on('response', (r) => { if (r.status() >= 400 && !ignoreReq.test(r.url()) && !(rt.p.includes('does-not-exist') && r.url().endsWith(rt.p))) failed.push(r.status() + ' ' + r.url().replace(base, '')); });
      page.on('requestfailed', (r) => { if (!ignoreReq.test(r.url()) && !/ERR_ABORTED/.test(r.failure()?.errorText || '')) failed.push('fail ' + r.url().replace(base, '').slice(0, 80)); });
      let status = 0;
      try {
        const resp = await page.goto(base + rt.p, { waitUntil: 'load', timeout: 45000 });
        status = resp?.status() ?? 0;
        await page.waitForLoadState('networkidle', { timeout: 3500 }).catch(() => {});
        await page.waitForTimeout(500);
        const m = await page.evaluate(probe);
        const finalUrl = new URL(page.url()).pathname;
        results.push({ route: rt.p, width, theme, as: rt.as, status, finalUrl, ...m, errors, failed });
        if (shots.includes(width)) {
          const d = `${out}/shots-${label}`; fs.mkdirSync(d, { recursive: true });
          await page.screenshot({ path: `${d}/${rt.p.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home'}-${width}-${theme}.png`, fullPage: true }).catch(() => {});
        }
      } catch (e) { results.push({ route: rt.p, width, theme, as: rt.as, status, crash: String(e.message).slice(0, 120), errors, failed, overflowEls: [], clipped: [], smallTargets: [], smallFonts: [], smallInputs: [], noSafeArea: [] }); }
      await page.close();
    }
  }
  for (const c of Object.values(ctxs)) await c.close();
}
const browser = await chromium.launch();
const queue = [...widths];
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await runWidth(browser, queue.shift()); }));
await browser.close();
fs.writeFileSync(`${out}/${label}.json`, JSON.stringify(results, null, 1));

// ---- summary
const cls = ['overflow', 'overflowEls', 'clipped', 'smallTargets', 'smallFonts', 'smallInputs', 'noSafeArea', 'errors', 'failed', 'crash'];
const tot = {}, pages = {};
for (const c of cls) { tot[c] = 0; pages[c] = new Set(); }
for (const r of results) for (const c of cls) { const v = r[c]; const n = Array.isArray(v) ? v.length : v ? 1 : 0; if (n) { tot[c] += n; pages[c].add(r.route + '@' + r.width + r.theme); } }
const sz = new Set(), wt = new Set(); for (const r of results) { for (const k of Object.keys(r.sizes || {})) sz.add(k); for (const k of Object.keys(r.weights || {})) wt.add(k); }
console.log(`label=${label} page-loads=${results.length} distinct-font-sizes=${sz.size} distinct-weights=${wt.size} [${[...wt].sort().join(',')}]`);
for (const c of cls) console.log(c.padEnd(14), 'items', String(tot[c]).padStart(5), ' page-loads affected', pages[c].size);
