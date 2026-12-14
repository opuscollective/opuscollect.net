// Accessibility sweep, desktop, both themes. Usage: BASE=... STATE=/path/state.json node scripts/qa-design/a11y.mjs [--widths 1440] [--routes /a,/b]
// Reports per route: heading order skips, images without alt, unnamed controls, unlabelled fields, interactive elements with no
// visible focus indicator (Tab through up to 40), and text under WCAG AA contrast (4.5, 3 for large text).
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8852';
const STATE = process.env.STATE || '/tmp/audit-qa/owner.json';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const widths = arg('widths', '1440').split(',').map(Number);
const routes = arg('routes', '/discover,/account/world,/world,/demos,/demos/new,/network,/sessions/new,/works/mine,/works/add,/account,/account/profile,/account/page,/account/availability,/events,/studios,/business,/services,/bogo-fixture,/r/qa-r-0002,/about').split(',');
const probe = (cap) => {
  const out = { headings: [], imgs: [], unnamed: [], fields: [], contrast: [], focus: [] };
  const vis = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden],[inert],dialog:not([open])'); };
  const sel = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '');
  let last = 0;
  for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) { if (!vis(h)) continue; const l = +h.tagName[1]; if (last && l > last + 1) out.headings.push(`${sel(h)} h${l} after h${last}`); last = l; }
  for (const i of document.querySelectorAll('img')) if (vis(i) && !i.hasAttribute('alt') && i.getAttribute('aria-hidden') !== 'true' && i.getAttribute('role') !== 'presentation') out.imgs.push(sel(i));
  const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || el.textContent || '').trim() || el.querySelector('img[alt]:not([alt=""])');
  for (const el of document.querySelectorAll('a[href],button,[role=button]')) if (vis(el) && !name(el)) out.unnamed.push(sel(el));
  for (const f of document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]),select,textarea')) {
    if (!vis(f) && !(f.type === 'checkbox' || f.type === 'radio' || f.type === 'file')) continue;
    if (!vis(f) && f.type !== 'file') continue;
    const ok = f.getAttribute('aria-label') || f.getAttribute('aria-labelledby') || f.title || (f.id && document.querySelector(`label[for="${CSS.escape(f.id)}"]`)) || f.closest('label');
    if (!ok) out.fields.push(sel(f) + (f.name ? '[' + f.name + ']' : ''));
  }
  const rgb = (s) => { const m = s.match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 1]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { let c = [255, 255, 255]; const chain = []; for (let a = el; a; a = a.parentElement) chain.push(a); for (const a of chain.reverse()) { const v = rgb(getComputedStyle(a).backgroundColor); const al = v[3] ?? 1; if (al > 0) c = c.map((x, i) => Math.round(v[i] * al + x * (1 - al))); } return c; };
  const seen = new Set();
  for (const el of document.body.querySelectorAll('*')) {
    if (!vis(el)) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)) continue;
    const cs = getComputedStyle(el); if (+cs.opacity < 0.99 && +cs.opacity > 0) { /* ignore, approximated by colour only */ }
    const bg = bgOf(el), fgv = rgb(cs.color), a = fgv[3] ?? 1, fg = [0, 1, 2].map((i) => Math.round(fgv[i] * a + bg[i] * (1 - a)));
    const l1 = lum(fg), l2 = lum(bg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5)) { const k = sel(el) + cs.color + ratio.toFixed(1); if (!seen.has(k) && out.contrast.length < 12) { seen.add(k); out.contrast.push(`${sel(el)} ${ratio.toFixed(2)} "${el.textContent.trim().slice(0, 24)}"`); } }
  }
  return out;
};
const b = await chromium.launch();
const tot = { headings: 0, imgs: 0, unnamed: 0, fields: 0, contrast: 0, focus: 0 };
for (const theme of ['light', 'dark']) for (const w of widths) {
  const ctx = await b.newContext({ storageState: STATE, viewport: { width: w, height: 900 } });
  await ctx.addInitScript((t) => localStorage.setItem('opus.theme', t), theme);
  await ctx.route('**/api/guide', (r) => r.abort());
  for (const rt of routes) {
    const p = await ctx.newPage();
    try {
      await p.goto(BASE + rt, { waitUntil: 'load', timeout: 30000 }); await p.waitForTimeout(700);
      const o = await p.evaluate(probe);
      // focus indicators: Tab through, compare outline / box-shadow of the focused element with and without focus
      for (let i = 0; i < 40; i++) {
        await p.keyboard.press('Tab');
        const f = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null;
          const has = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none'); const par = e.closest('label,.sw,.tabs__tab,.chip,.rowi') ; const pcs = par ? getComputedStyle(par) : null; const parHas = pcs && ((pcs.boxShadow && pcs.boxShadow !== 'none') || (pcs.outlineStyle !== 'none'));
          const pseudo = ['::after', '::before'].some((s) => { const x = getComputedStyle(e, s); return x.outlineStyle !== 'none' && parseFloat(x.outlineWidth) > 0; });
          return { ok: has || pseudo || parHas, sel: e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : '') }; });
        if (f && !f.ok && !o.focus.includes(f.sel)) o.focus.push(f.sel);
      }
      for (const k of Object.keys(tot)) tot[k] += o[k].length;
      const bad = Object.entries(o).filter(([, v]) => v.length);
      if (bad.length) console.log(`${rt} ${w} ${theme}\n` + bad.map(([k, v]) => `   ${k}: ${v.slice(0, 6).join(' | ')}`).join('\n'));
    } catch (e) { console.log(rt, 'ERR', e.message.slice(0, 60)); }
    await p.close();
  }
  await ctx.close();
}
console.log('TOTAL', JSON.stringify(tot));
await b.close();
