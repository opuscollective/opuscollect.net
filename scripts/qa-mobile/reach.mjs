// Phone reachability check for the signed-in app. Re-runnable, local only.
//   BASE=http://localhost:8822 node scripts/qa-mobile/reach.mjs [--quick] [--widths 320,390] [--member bogo|empty|both] [--only /route,/route]
// Signs in as the populated fixture member (scripts/qa-profiles/owner.json) and as a freshly registered empty member
// (an invitation is inserted in the local database; the code is read from the dev response), then visits every member
// route at 320, 375, 390, 393, 414 and 430 wide (667 high for 320 and 375, else 844) and asserts:
//   (a) documentElement.scrollWidth <= innerWidth
//   (b) after scrolling to the bottom, the last interactive element is on screen and is what a finger would hit
//       (elementFromPoint at its centre), so no fixed or sticky bar covers it
//   (c) layout shift after load under 0.1
//   (d) no console errors from our own pages
//   (e) no visible text field under 16px (Safari would zoom)
// A second section exercises the drawer and a sheet (scroll lock, Back, focus return, last control reachable).
// Prints a table and exits non-zero on any failure. Emulation only: no Safari toolbar, keyboard or rubber-banding.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('../..', import.meta.url).pathname;
const BASE = process.env.BASE || 'http://localhost:8822';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const QUICK = process.argv.includes('--quick');
const WIDTHS = (arg('widths', '320,375,390,393,414,430')).split(',').map(Number);
const WHO = arg('member', 'both');
const ONLY = arg('only', '') ? arg('only', '').split(',') : null;
const heightFor = (w) => (w <= 375 ? 667 : 844);
const cfg = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url)));
const PW = 'QaMobile-Passw0rd-2026';

function sql(cmd) {
  try {
    const out = execSync(`npx wrangler d1 execute opus-db --local --json --command ${JSON.stringify(cmd)}`, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    return JSON.parse(out)[0]?.results ?? [];
  } catch { return []; }
}
const one = (cmd, k = 'id') => sql(cmd)[0]?.[k];

// ---- Routes: member routes from docs/route-status.md and the navigation lists in src/data/site.ts.
function routes() {
  const sess = one("select id from open_sessions where visibility='public' order by start_at desc limit 1");
  const svc = one('select id from services limit 1');
  const list = [
    '/discover', '/account/world', '/world', '/world/cities', '/demos', '/demos/new', '/demos/qa-d-scenic', '/network',
    '/sessions/new', '/sessions/requests', sess ? '/sessions/' + sess : null,
    '/works/mine', '/works/explore', '/works/add', '/r/qa-r-0002', '/bogo-fixture', '/bogo-fixture/links', '/musicians',
    '/studios', '/studios/qa-room-one', '/business', '/business/studio', '/business/services', '/business/hours', '/business/bookings', '/business/customers',
    '/account', '/account/profile', '/account/photos', '/account/page', '/account/availability', '/account/bookings', '/account/discord', '/account/invite', '/account/help', '/account/connected',
    '/events', '/events/new', '/events/mine', '/clans/mine', '/clans/new', '/clans',
    '/services', '/services/mine', '/services/new', '/services/payouts', svc ? '/services/' + svc : null, '/opportunities/new',
    '/about', '/legal', '/legal/privacy', '/party', '/party/new', '/charts',
  ].filter(Boolean);
  return ONLY ? list.filter((r) => ONLY.includes(r)) : list;
}

// ---- Members.
async function signedIn(browser, cred) {
  const ctx = await browser.newContext();
  const res = await ctx.request.post(`${BASE}/api/auth/login`, { data: cred, headers: { origin: BASE } });
  if (!res.ok()) throw new Error('login ' + res.status() + ' ' + (await res.text()).slice(0, 100));
  const st = await ctx.storageState(); await ctx.close(); return st;
}
async function emptyMember(browser) {
  const email = 'mob' + Date.now().toString(36) + '@test.local';
  const code = 'mob' + Math.random().toString(36).slice(2, 9);
  sql(`insert into access_invites (code, note, max_uses, created_at, expires_at) values ('${code}', 'qa-mobile', 1, ${Date.now()}, ${Date.now() + 864e5})`);
  sql('delete from rate_limits');
  const ctx = await browser.newContext();
  const r = await ctx.request.post(`${BASE}/api/auth/register`, { data: { email, password: PW, agree: true, adult: true, access: code }, headers: { origin: BASE } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok() || !d.devCode) throw new Error('register ' + r.status() + ' ' + JSON.stringify(d).slice(0, 120));
  const c = await ctx.request.post(`${BASE}/api/auth/confirm-code`, { data: { code: d.devCode }, headers: { origin: BASE } });
  if (!c.ok()) throw new Error('confirm ' + c.status());
  await ctx.request.post(`${BASE}/api/profile`, { data: { displayName: 'Empty Member', primarySpecialty: 'producer', placeId: 'us-al-birmingham' }, headers: { origin: BASE } });
  // A published profile needs a photo: draw a plain 400px JPEG in the browser.
  const pg = await ctx.newPage();
  const b64 = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#888'; x.fillRect(0, 0, 400, 400); x.fillStyle = '#ddd'; x.beginPath(); x.arc(200, 160, 80, 0, 7); x.fill(); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; });
  await pg.close();
  const im = await ctx.request.post(`${BASE}/api/profile/image?slot=photo`, { data: Buffer.from(b64, 'base64'), headers: { origin: BASE, 'content-type': 'image/jpeg' } });
  if (!im.ok()) throw new Error('photo ' + im.status() + ' ' + (await im.text()).slice(0, 100));
  const p = await ctx.request.post(`${BASE}/api/profile`, { data: { displayName: 'Empty Member', primarySpecialty: 'producer', placeId: 'us-al-birmingham', publish: true }, headers: { origin: BASE } });
  if (!p.ok()) throw new Error('profile ' + p.status() + ' ' + (await p.text()).slice(0, 100));
  const st = await ctx.storageState(); await ctx.close(); return st;
}

// ---- What runs in the page.
const INIT = () => {
  window.__cls = 0;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
};
const MEASURE = () => {
  const vw = innerWidth, vh = innerHeight;
  const root = document.documentElement;
  const out = { scrollW: root.scrollWidth, innerW: vw, cover: null, cls: window.__cls || 0, wide: null, small: null };
  // (e) Safari zooms the page when a focused field is under 16px.
  const tiny = [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=hidden]):not([type=submit]):not([type=button]):not([type=color]), select, textarea')]
    .filter((f) => { const r = f.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(f).visibility !== 'hidden' && !f.closest('[hidden]') && parseFloat(getComputedStyle(f).fontSize) < 16; });
  if (tiny.length) out.small = tiny.length + ' field(s) under 16px, e.g. ' + tiny[0].tagName.toLowerCase() + (tiny[0].name ? '[name=' + tiny[0].name + ']' : '') + ' ' + getComputedStyle(tiny[0]).fontSize;
  if (root.scrollWidth > vw) {
    // Name the widest offender so the failure points at a cause.
    let worst = null;
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.right > vw + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('[hidden], .mdr, dialog:not([open])')) { if (!worst || r.right > worst.r) worst = { r: r.right, d: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') }; }
    }
    out.wide = worst ? worst.d + ' to ' + Math.round(worst.r) : '?';
  }
  // Interactive elements that count: visible, not in a bar, not inside an inner scroller or a closed container.
  const sel = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [tabindex]:not([tabindex="-1"])';
  const cands = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.disabled || el.closest('[hidden], [inert], dialog:not([open]), details:not([open]) > :not(summary), [aria-hidden=true], .sr-only')) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom + scrollY <= 0 || el.matches('.skip-link, .sr-only')) continue;
    let bad = false;
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.position === 'fixed' || s.position === 'sticky') { bad = true; break; }
      if (p !== root && /(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 2) { bad = true; break; }
      if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 2) { const cr = el.getBoundingClientRect(); if (cr.left < 0 || cr.right > vw) { bad = true; break; } }
    }
    if (bad) continue;
    cands.push({ el, bottom: r.bottom + scrollY });
  }
  if (cands.length) {
    cands.sort((a, b) => b.bottom - a.bottom);
    const last = cands[0].el;
    const r = last.getBoundingClientRect();
    const cx = Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), cy = r.top + r.height / 2;
    const name = last.tagName.toLowerCase() + (last.className && typeof last.className === 'string' ? '.' + last.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (last.textContent || last.getAttribute('aria-label') || '').trim().slice(0, 24) + '"';
    // Reachable means: a finger can hit it after the page is scrolled as far as it goes, or after scrolling it to the middle.
    // (An element above the fold of a short page is reached by scrolling up, so only the bottom matters.)
    const hitOk = (el) => { const q = el.getBoundingClientRect(); const x = Math.min(vw - 1, Math.max(0, q.left + q.width / 2)), y = q.top + q.height / 2; if (y < 0 || y > vh) return 'off screen (y ' + Math.round(y) + ')'; const hit = document.elementFromPoint(x, y); if (hit && (el === hit || el.contains(hit) || hit.contains(el))) return null; return 'covered by ' + (hit ? hit.tagName.toLowerCase() + (hit.className && typeof hit.className === 'string' ? '.' + hit.className.trim().split(/\s+/)[0] : '') : 'nothing'); };
    let bad = hitOk(last);
    if (bad) { last.scrollIntoView({ block: 'center', behavior: 'instant' }); bad = hitOk(last); }
    if (bad) out.cover = name + ' ' + bad;
  }
  return out;
};

const EXTERNAL = /tile|maplibre|spotify|discord|apple|itunes|deezer|cloudflare|workers\.dev|googleapis|gstatic|wikimedia|fonts/i;
async function visit(ctx, route, w, h) {
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 120)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const u = m.location()?.url || '';
    if (/Failed to load resource|net::ERR/.test(m.text()) && (!u.startsWith(BASE) || EXTERNAL.test(u) || u.replace(BASE, '') === route)) return;
    errs.push(m.text().slice(0, 120) + (u ? ' @' + u.replace(BASE, '') : ''));
  });
  let status = 0, final = route;
  try {
    const r = await page.goto(BASE + route, { waitUntil: 'load', timeout: 25000 });
    status = r?.status() ?? 0; final = new URL(page.url()).pathname;
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(QUICK ? 400 : 1200);
    // Dismiss first-use guidance: it is a floating hint, measured on its own elsewhere.
    await page.evaluate(() => document.querySelectorAll('.hint, .announce').forEach((n) => n.remove()));
    for (let i = 0; i < 3; i++) { await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })); await page.waitForTimeout(300); }
    const m = await page.evaluate(MEASURE);
    return { route, final, status, w, h, errs, ...m };
  } catch (e) {
    return { route, final, status, w, h, errs: [...errs, 'visit: ' + e.message.slice(0, 80)], scrollW: 0, innerW: w, cover: null, cls: 0, wide: null, small: null };
  } finally { await page.close(); }
}

// ---- Drawer and sheet behaviour (one pass per width given).
async function behaviours(browser, st, w, h) {
  const out = [];
  const ctx = await browser.newContext({ storageState: st, viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const ok = (name, pass, extra = '') => out.push({ name: `${name} @${w}`, pass, extra });
  await p.goto(BASE + '/account/world', { waitUntil: 'load' }); await p.waitForTimeout(900);
  await p.evaluate(() => scrollTo(0, 200)); await p.waitForTimeout(150);
  const y0 = await p.evaluate(() => scrollY);
  const opener = p.locator('[data-drawer-open]');
  if (await opener.count()) {
    await opener.first().evaluate((el) => el.click()); await p.waitForTimeout(450); // not Playwright's click: it scrolls the page to find the button
    ok('drawer opens', await p.evaluate(() => !document.querySelector('[data-drawer]').hidden));
    ok('drawer locks page scroll', await p.evaluate(() => getComputedStyle(document.documentElement).overflow === 'hidden' || getComputedStyle(document.body).overflow === 'hidden' || getComputedStyle(document.body).position === 'fixed'));
    const nav = await p.evaluate(() => { const n = document.querySelector('.mdr__nav'); const f = document.querySelector('.mdr__foot'); const last = [...document.querySelectorAll('.mdr__foot button, .mdr__foot a')].pop(); const r = last.getBoundingClientRect(); return { bottom: r.bottom, vh: innerHeight, scrolls: n.scrollHeight > n.clientHeight }; });
    ok('drawer foot in view', nav.bottom <= nav.vh + 0.5, `bottom ${Math.round(nav.bottom)} of ${nav.vh}`);
    await p.goBack(); await p.waitForTimeout(450);
    ok('Back closes drawer', await p.evaluate(() => document.querySelector('[data-drawer]').hidden), p.url().replace(BASE, ''));
    ok('focus returns to menu button', await p.evaluate(() => document.activeElement?.hasAttribute('data-drawer-open')));
    ok('page where it was after drawer', Math.abs((await p.evaluate(() => scrollY)) - y0) <= 2, `${y0} -> ${await p.evaluate(() => scrollY)}`);
  } else ok('no drawer (one navigation on phones since 2026-12-18)', await p.evaluate(() => !document.querySelector('[data-drawer]')));
  // A sheet: the report dialog is on every page.
  await p.goto(BASE + '/bogo-fixture', { waitUntil: 'load' }); await p.waitForTimeout(900);
  await p.evaluate(() => scrollTo(0, 300)); await p.waitForTimeout(150);
  const s0 = await p.evaluate(() => scrollY);
  const sheet = await p.evaluate(async () => {
    const d = document.querySelector('dialog[data-report-dialog]') || document.querySelector('dialog.sheet'); if (!d) return null; if (!d.id) d.id = 'qa-sheet';
    const btn = document.createElement('button'); btn.id = 'qa-opener'; btn.style.cssText = 'position:fixed;top:80px;left:8px;width:44px;height:44px;z-index:1'; btn.textContent = 'open'; btn.setAttribute('data-sheet-open', d.id); document.body.append(btn); btn.focus({ preventScroll: true });
    btn.click(); await new Promise((r) => setTimeout(r, 500));
    const body = d.querySelector('.sheet__body'); const foot = d.querySelector('.sheet__foot');
    const lastCtl = [...d.querySelectorAll('button, a, input, textarea, select')].filter((n) => n.offsetParent !== null).pop();
    lastCtl?.scrollIntoView({ block: 'end', behavior: 'instant' }); await new Promise((r) => setTimeout(r, 50)); // a tall sheet scrolls inside itself
    const r = lastCtl?.getBoundingClientRect();
    return { id: d.id, open: d.open, sbottom: d.getBoundingClientRect().bottom, vh: innerHeight, ctl: r ? { top: r.top, bottom: r.bottom } : null, lock: getComputedStyle(document.documentElement).overflow, bodyLock: getComputedStyle(document.body).overflow, scrollY };
  });
  if (!sheet) ok('sheet present', true, 'no dialog.sheet on /bogo-fixture (skipped)');
  else {
    ok('sheet opens', sheet.open);
    ok('sheet inside viewport', sheet.sbottom <= sheet.vh + 0.5 && (!sheet.ctl || (sheet.ctl.bottom <= sheet.vh && sheet.ctl.top >= 0)), `bottom ${Math.round(sheet.sbottom)}/${sheet.vh}, last control ${sheet.ctl ? Math.round(sheet.ctl.bottom) : '-'}`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(700);
    ok('sheet closes, page where it was', Math.abs((await p.evaluate(() => scrollY)) - s0) <= 2, `${s0} -> ${await p.evaluate(() => scrollY)}`);
    ok('focus returns after sheet', await p.evaluate(() => document.activeElement?.id === 'qa-opener'));
    // Back closes it, and the page stays.
    const url0 = p.url();
    await p.evaluate(() => document.getElementById('qa-opener').click()); await p.waitForTimeout(500);
    await p.goBack(); await p.waitForTimeout(700);
    ok('Back closes sheet, stays on page', (await p.evaluate(() => !document.querySelector('dialog[open]'))) && p.url() === url0, p.url().replace(BASE, ''));
  }
  // A toast stands above the tab bar and any pinned Save bar.
  for (const route of ['/account/profile', '/account/availability', '/demos/new', '/account/page']) {
    await p.goto(BASE + route, { waitUntil: 'load' }); await p.waitForTimeout(900);
    const t = await p.evaluate(async () => {
      const bars = [...document.querySelectorAll('.pe-actions, .mb-actions, .hw__actions, .st-actions, [data-pinned-bar], .rail')].map((b) => ({ b, r: b.getBoundingClientRect() })).filter((x) => x.r.height > 4 && x.r.width > innerWidth * 0.5 && x.r.top > innerHeight * 0.4);
      window.opusToast('Saved'); await new Promise((r) => setTimeout(r, 450));
      const toast = document.querySelector('.toast'); if (!toast) return { err: 'no toast' };
      const tr = toast.getBoundingClientRect();
      const top = Math.min(...bars.map((x) => x.r.top), innerHeight);
      return { bars: bars.length, toastBottom: tr.bottom, barTop: top };
    });
    if (t.err) ok('toast on ' + route, false, t.err); else ok('toast above bars on ' + route, t.toastBottom <= t.barTop + 0.5, `toast bottom ${Math.round(t.toastBottom)}, bars top ${Math.round(t.barTop)} (${t.bars} bars)`);
  }
  await ctx.close();
  return out;
}

// ---- Run.
const browser = await chromium.launch();
const members = [];
if (WHO !== 'empty') members.push({ name: 'bogo', st: await signedIn(browser, cfg.owner) });
if (WHO !== 'bogo') { try { members.push({ name: 'empty', st: await emptyMember(browser) }); } catch (e) { console.log('empty member could not be made:', e.message); process.exitCode = 1; } }
const list = routes();
const jobs = [];
for (const m of members) for (const w of WIDTHS) jobs.push({ m, w, h: heightFor(w) });
const rows = [];
async function runJob({ m, w, h }) {
  const ctx = await browser.newContext({ storageState: m.st, viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(INIT);
  await ctx.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); } catch { /* */ } });
  for (const r of list) { const v = await visit(ctx, r, w, h); v.member = m.name; rows.push(v); }
  await ctx.close();
}
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (next < jobs.length) await runJob(jobs[next++]); }));

const beh = [];
if (!QUICK && members[0]) for (const w of WIDTHS.filter((x) => [320, 390, 430].includes(x))) beh.push(...await behaviours(browser, members[0].st, w, heightFor(w)));
await browser.close();

// ---- Report.
const fails = [];
for (const r of rows) {
  const why = [];
  if (r.status >= 500) why.push('HTTP ' + r.status);
  if (r.scrollW > r.innerW) why.push(`(a) scrollWidth ${r.scrollW} > ${r.innerW}${r.wide ? ' [' + r.wide + ']' : ''}`);
  if (r.cover) why.push('(b) ' + r.cover);
  if (r.cls >= 0.1) why.push(`(c) CLS ${r.cls.toFixed(3)}`);
  if (r.small) why.push('(e) ' + r.small);
  if (r.errs.length) why.push('(d) ' + [...new Set(r.errs)].slice(0, 2).join(' | '));
  if (why.length) fails.push({ r, why });
}
rows.sort((a, b) => a.member.localeCompare(b.member) || a.route.localeCompare(b.route) || a.w - b.w);
console.log(`Mobile reach check ${new Date().toISOString().slice(0, 10)}  ${BASE}  widths ${WIDTHS.join(',')}  routes ${list.length}  members ${members.map((m) => m.name).join(',')}`);
console.log('\nmember route'.padEnd(46) + 'status  a(scrollW)  b(last control)  c(CLS)   d(errors)  e(font)');
const byKey = new Map();
for (const r of rows) { const k = r.member + ' ' + r.route; (byKey.get(k) ?? byKey.set(k, []).get(k)).push(r); }
for (const [k, rs] of byKey) {
  const a = rs.filter((r) => r.scrollW > r.innerW).map((r) => r.w);
  const b = rs.filter((r) => r.cover).map((r) => r.w);
  const c = rs.filter((r) => r.cls >= 0.1);
  const d = rs.filter((r) => r.errs.length).map((r) => r.w);
  const st = [...new Set(rs.map((r) => r.status + (rs[0].final !== rs[0].route ? '>' + rs[0].final : '')))].join('/');
  console.log(k.padEnd(46) + String(st).padEnd(8) + (a.length ? 'FAIL ' + a.join(',') : 'ok').padEnd(13) + (b.length ? 'FAIL ' + b.join(',') : 'ok').padEnd(17) + (c.length ? 'FAIL ' + Math.max(...c.map((x) => x.cls)).toFixed(2) : 'ok').padEnd(9) + (d.length ? 'FAIL ' + d.join(',') : 'ok').padEnd(11) + (rs.some((r) => r.small) ? 'FAIL ' + rs.filter((r) => r.small).map((r) => r.w).join(',') : 'ok'));
}
if (beh.length) { console.log('\nDrawer and sheet'); for (const b of beh) console.log((b.pass ? 'ok   ' : 'FAIL ') + b.name + (b.extra ? '  ' + b.extra : '')); }
const bf = beh.filter((b) => !b.pass);
console.log(`\n${rows.length} page visits, ${fails.length} with failures, ${bf.length} behaviour failures`);
if (fails.length) {
  console.log('\nFailures');
  const seen = new Set();
  for (const { r, why } of fails) { const key = r.member + ' ' + r.route + ' ' + why.join(';').replace(/\d+(\.\d+)?/g, '#'); if (seen.has(key)) continue; seen.add(key); console.log(`${r.member} ${r.route}${r.final !== r.route ? ' -> ' + r.final : ''} @${r.w}: ${why.join('; ')}`); }
}
process.exit(fails.length || bf.length ? 1 : 0);
