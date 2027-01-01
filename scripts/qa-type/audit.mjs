// What type is really drawn: families, weights, sizes and contrast on each main screen, read from the browser.
// Usage: BASE=http://localhost:8787 STATE=/tmp/qa/bogo-fixture.json node scripts/qa-type/audit.mjs [out.json]
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const BASE = process.env.BASE || 'http://localhost:8787', STATE = process.env.STATE || '/tmp/qa/bogo-fixture.json';
const PAGES = (process.env.PAGES || '/sign-in,/account/world?online=many,/bogo-fixture,/sessions,/messages?sample=5,/search,/world,/sounds,/account,/account/profile,/notifications,/sounds/new,/sessions/new').split(',');
const b = await chromium.launch(); const out = [];
const read = () => {
  const lum = (c) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const cv = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = (s) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = s; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const over = (t, u) => t.slice(0, 3).map((v, i) => v * t[3] / 255 + u[i] * (1 - t[3] / 255));
  const bgOf = (e) => { const st = []; let pic = false; for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.backgroundImage !== 'none') pic = true; const c = rgba(s.backgroundColor); st.push(c); if (c[3] === 255) break; } let u = [0, 0, 0]; for (const c of st.reverse()) u = over(c, u); return [u, pic]; };
  const rows = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode.data.trim(); if (!t) continue; const e = w.currentNode.parentElement; const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    if (!r.width || !r.height || s.visibility !== 'visible' || !e.checkVisibility({ opacityProperty: true }) || r.width < 2 || r.right < 0 || r.left > innerWidth) continue;
    const [bg, pic] = bgOf(e); const fg = over(rgba(s.color), bg); const a = lum(fg), c = lum(bg);
    rows.push({ t: t.slice(0, 40), sel: e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''), fam: s.fontFamily.split(',')[0].replace(/"/g, ''), wt: +s.fontWeight, fs: +parseFloat(s.fontSize).toFixed(2), ls: +(parseFloat(s.letterSpacing) / parseFloat(s.fontSize) || 0).toFixed(3), cr: pic ? null : +((Math.max(a, c) + .05) / (Math.min(a, c) + .05)).toFixed(2) });
  }
  const st = [...document.querySelectorAll('svg')].filter((s) => s.checkVisibility()).map((s) => getComputedStyle(s).strokeWidth + '@' + Math.round(s.getBoundingClientRect().width) + (getComputedStyle(s).stroke === 'none' ? ' fill' : ''));
  return { rows, icons: st, loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight), geist: document.fonts.check('600 16px Geist') };
};
const one = async (width, theme) => {
  const ctx = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, isMobile: width < 700, hasTouch: width < 700, storageState: STATE, colorScheme: theme });
  await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
  await Promise.all(PAGES.map(async (p) => {
    const c = p === '/sign-in' ? await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, colorScheme: theme }) : ctx;
    const pg = await c.newPage(); const r = await pg.goto(BASE + p, { waitUntil: 'load' }).catch(() => null); await pg.waitForTimeout(2500);
    out.push({ page: p, width, theme, status: r?.status(), ...(await pg.evaluate(read)) }); await pg.close();
  }));
};
await one(1440, 'dark'); await one(390, 'light');
fs.writeFileSync(process.argv[2] || '/tmp/type-audit.json', JSON.stringify(out));
const by = (k, rows) => Object.entries(rows.reduce((m, r) => (m[r[k]] = (m[r[k]] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]).map(([v, n]) => `${v}:${n}`).join(' ');
for (const o of out) console.log(`${o.width} ${o.theme} ${o.page} ${o.status}\n  fam ${by('fam', o.rows)}\n  wt ${by('wt', o.rows)}\n  sizes ${new Set(o.rows.map((r) => r.fs)).size}; under 12px ${o.rows.filter((r) => r.fs < 12).length}; low contrast ${o.rows.filter((r) => r.cr && r.cr < 4.5).map((r) => `${r.sel}"${r.t.slice(0, 14)}"${r.cr}`).slice(0, 5).join(' ')}`);
const all = out.flatMap((o) => o.rows); console.log('ALL wt', by('wt', all), '\nfam', by('fam', all), '\nfs', by('fs', all), '\nicons', Object.entries(out.flatMap((o) => o.icons).reduce((m, r) => (m[r] = (m[r] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]).slice(0, 24).map((x) => x.join(':')).join(' '), '\nfonts', [...new Set(out.flatMap((o) => o.loaded))].join(', '), out.every((o) => o.geist));
await b.close();
