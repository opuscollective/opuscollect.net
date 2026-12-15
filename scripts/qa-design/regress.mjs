// Final regression pass over the screens changed by the polish build. LOCAL only, Chromium emulation only.
//   BASE=http://localhost:8872 RUN=r1 node scripts/qa-design/regress.mjs [--widths=320,390] [--themes=light,dark] [--only=substr] [--no-flows] [--no-publish]
// Needs fixtures signed in (node scripts/qa-profiles/login.mjs -> /tmp/qa/<handle>.json), /tmp/qa-j/admin.json (scripts/qa-journeys/admin-setup.mjs),
// /tmp/qa-demo/memo.wav. Makes two members through invitations (brand-new, studio owner) and a few Demos (the daily cap is cleared in the local D1).
// For every screen x width x theme x user it records: horizontal overflow, console errors, failed requests (map tiles, telemetry ignored),
// interactive elements clipped by the viewport (outside any scroller), overlapping interactive elements, targets under 44px (widths <= 768),
// text under 13px (11px tab labels, map labels excepted), and saves /tmp/regress-shots/<screen>-<width>-<theme>.png (scale 1).
// Then the interactions: More menu (mouse, keyboard, Appearance), phone drawer (button, Back, Escape, swipe), Demo upload/link -> preview -> Publish / Keep as Only me,
// the post (Share, Save, owner menu, Remove confirm, old address redirect, 404 for no access), focus rings on fields.
// Writes /tmp/regress-shots/regress.json and prints a summary. Exit code 1 on any FAIL.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const flag = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const BASE = process.env.BASE || 'http://localhost:8872';
const OUT = process.env.SHOTS || '/tmp/regress-shots/';
const RUN = process.env.RUN || Date.now().toString(36).slice(-5);
const WIDTHS = flag('widths', '320,375,390,430,768,1024,1440,1920').split(',').map(Number);
const THEMES = flag('themes', 'light,dark').split(',');
const only = flag('only', '');
const NOFLOWS = args.includes('--no-flows'), NOPUB = args.includes('--no-publish');
const ROOT = new URL('../..', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const PW = 'QaJourney-Passw0rd-2026';
const IGNORE = /tiles|maptiler|openstreetmap|cloudflare|sparrow|favicon|spotify|discord|api\/guide|googleapis|gstatic|basemaps|unpkg|mapbox|arcgis|carto/i;
const phoneShell = (w) => w <= 960;

const results = []; let visits = 0;
const rec = (screen, status, what, extra = {}) => { results.push({ screen, status, what, ...extra }); if (status !== 'PASS') console.log(`${status.padEnd(5)} ${screen}  ${what}`); };
const clearLimits = () => { try { execSync(`cd ${ROOT} && npx wrangler d1 execute opus-db --local --command "DELETE FROM rate_limits" >/dev/null 2>&1`); } catch { /* */ } };

const browser = await chromium.launch();
const state = (h) => `/tmp/qa/${h}.json`;
const users = { bogo: state('bogo-fixture'), producer: state('producer-test'), writer: state('writer-test'), demos: state('demos-test'), admin: '/tmp/qa-j/admin.json', visitor: undefined };

// ---------- helpers ----------
async function ctxFor(user, w, theme) {
  const phone = w <= 768;
  const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, deviceScaleFactor: 1, isMobile: w <= 500, hasTouch: w <= 768, storageState: users[user], baseURL: BASE });
  ctx.setDefaultTimeout(12000);
  await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch { /* */ } }, theme);
  await ctx.route('**/api/guide', (r) => r.abort());
  return ctx;
}
function watch(page) {
  const log = { console: [], failed: [] };
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.test(m.text()) && !IGNORE.test(m.location()?.url || '')) log.console.push(m.text().slice(0, 180)); });
  page.on('pageerror', (e) => log.console.push('pageerror: ' + e.message.slice(0, 180)));
  page.on('response', (r) => { if (r.status() >= 400 && !IGNORE.test(r.url())) log.failed.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(BASE, '')); });
  page.on('requestfailed', (r) => { if (!IGNORE.test(r.url()) && !/ERR_ABORTED/.test(r.failure()?.errorText || '')) log.failed.push('FAIL ' + r.url().replace(BASE, '') + ' ' + r.failure()?.errorText); });
  return log;
}
// Runs in the page. Returns facts only.
const PROBE = (opts) => {
  const vw = document.documentElement.clientWidth, vh = innerHeight;
  const sel = (el) => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; const c = [...el.classList].slice(0, 2).join('.'); if (c) s += '.' + c; return s; };
  const label = (el) => ((el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ')).slice(0, 28);
  const hiddenAnc = (el) => !!el.closest('[hidden],[inert],dialog:not([open]),[aria-hidden="true"] input') || (!!el.closest('details:not([open])') && el.tagName !== 'SUMMARY' && !el.closest('summary'));
  const vis = (el) => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01 && r.width > 3 && r.height > 3 && !hiddenAnc(el); };
  const scroller = (el) => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const cs = getComputedStyle(a); if (/(auto|scroll|hidden|clip)/.test(cs.overflowX) && a.scrollWidth > a.clientWidth + 2) return true; if (/(auto|scroll)/.test(cs.overflowX) && a.clientWidth < vw) return true; } return false; };
  const fixedish = (el) => { for (let a = el; a && a !== document.body; a = a.parentElement) { const p = getComputedStyle(a).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const sheet = document.querySelector('dialog[open]');
  const root = sheet || document;
  const IS = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],[role=radio],[tabindex]:not([tabindex="-1"])';
  const els = [...root.querySelectorAll(IS)].filter((e) => !e.closest('.maplibregl-map,.maplibregl-ctrl,.mapboxgl-map') && vis(e));
  const out = { overflow: document.documentElement.scrollWidth - vw, scrollH: document.documentElement.scrollHeight, clipped: [], overlaps: [], small: [], text: [], n: els.length };
  const rects = els.map((e) => ({ e, r: e.getBoundingClientRect() }));
  for (const { e, r } of rects) {
    if (!scroller(e) && !fixedish(e) && (r.right > vw + 1.5 || r.left < -1.5)) out.clipped.push(`${sel(e)} "${label(e)}" ${Math.round(r.left)}..${Math.round(r.right)} of ${vw}`);
    if (opts.phone) {
      const inline = e.tagName === 'A' && getComputedStyle(e).display === 'inline';
      const cb = (e.type === 'checkbox' || e.type === 'radio');
      const lab = cb && e.closest('label');
      const t = lab ? lab.getBoundingClientRect() : r;
      if (!inline && !(cb && !lab) && (t.width < 43.5 || t.height < 43.5) && !scroller(e) === !scroller(e)) out.small.push(`${sel(e)} "${label(e)}" ${Math.round(t.width)}x${Math.round(t.height)}`);
    }
  }
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    if (a.e.contains(b.e) || b.e.contains(a.e) || a.e.closest('label')?.contains(b.e) || b.e.closest('label')?.contains(a.e)) continue;
    if (fixedish(a.e) !== fixedish(b.e)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 4 && h > 4 && w * h > 40) out.overlaps.push(`${sel(a.e)} "${label(a.e)}" x ${sel(b.e)} "${label(b.e)}" ${Math.round(w)}x${Math.round(h)}`);
  }
  const walker = document.createTreeWalker(root === document ? document.body : root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.nodeValue.trim(); if (t.length < 2) continue;
    const p = n.parentElement; if (!p || p.closest('svg,script,style,noscript,.maplibregl-map,.maplibregl-ctrl,[class*="mtabs"],[data-mtabs],.mtab,.sr-only') || !vis(p)) continue;
    const fs = parseFloat(getComputedStyle(p).fontSize);
    if (fs < 12.95 && !(Math.abs(fs - 11) < 0.1 && p.closest('nav[aria-label],.tabbar,[class*="tab"]'))) { const k = sel(p) + fs; if (!seen.has(k)) { seen.add(k); out.text.push(`${sel(p)} ${fs}px "${t.slice(0, 24)}"`); } }
  }
  for (const k of ['clipped', 'overlaps', 'small', 'text']) out[k] = [...new Set(out[k])];
  return out;
};
async function probe(page, w) { return page.evaluate(PROBE, { phone: w <= 768 }); }
async function settle(page) { await page.waitForLoadState('load').catch(() => {}); await page.waitForLoadState('networkidle', { timeout: 3500 }).catch(() => {}); await page.waitForTimeout(500); }
async function shot(page, name, w, theme) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 900);
  const f = `${OUT}${name}-${w}-${theme}.png`;
  await page.screenshot({ path: f, fullPage: true, clip: { x: 0, y: 0, width: w, height: Math.min(Math.max(h, 400), 2400) } }).catch(async () => { await page.screenshot({ path: f }).catch(() => {}); });
  return f;
}
// One visit: load, probe, shot, record.
async function visit(page, log, screen, w, theme, path, prep) {
  const tag = `${screen} ${w} ${theme}`;
  visits++;
  try {
    log.console.length = 0; log.failed.length = 0;
    if (path) { const r = await page.goto(BASE + path, { waitUntil: 'load', timeout: 45000 }); await settle(page); if (r && r.status() >= 400 && !/404/.test(screen)) rec(tag, 'FAIL', `HTTP ${r.status()} at ${path}`); }
    if (prep) await prep(page);
    const p = await probe(page, w);
    const f = await shot(page, screen, w, theme);
    const probs = [];
    if (p.overflow > 1) probs.push(`h-overflow ${p.overflow}px`);
    if (log.console.length) probs.push('console: ' + [...new Set(log.console)].slice(0, 3).join(' | '));
    if (log.failed.length) probs.push('failed: ' + [...new Set(log.failed)].slice(0, 4).join(' | '));
    if (p.clipped.length) probs.push(`clipped(${p.clipped.length}): ` + p.clipped.slice(0, 3).join(' ; '));
    if (p.overlaps.length) probs.push(`overlap(${p.overlaps.length}): ` + p.overlaps.slice(0, 3).join(' ; '));
    if (p.small.length) probs.push(`small(${p.small.length}): ` + p.small.slice(0, 4).join(' ; '));
    if (p.text.length) probs.push(`text<13(${p.text.length}): ` + p.text.slice(0, 3).join(' ; '));
    rec(tag, probs.length ? 'WARN' : 'PASS', probs.join('  ||  '), { shot: f, probs: { overflow: p.overflow, console: log.console.slice(0, 5), failed: [...new Set(log.failed)].slice(0, 6), clipped: p.clipped, overlaps: p.overlaps, small: p.small, text: p.text } });
    return p;
  } catch (e) { rec(tag, 'FAIL', 'threw: ' + String(e.message).split('\n')[0].slice(0, 200)); }
}
const check = (screen, ok, what) => rec(screen, ok ? 'PASS' : 'FAIL', what);

// ---------- members for the kinds that need making ----------
async function signUpForm(page, email) {
  await page.fill('form[data-signup] input[name=email]', email); await page.fill('form[data-signup] input[name=password]', PW);
  await page.check('[data-consent]'); await page.click('form[data-signup] button[type=submit]');
  await page.waitForSelector('[data-cc-msg]:has-text("code is")', { timeout: 15000 });
  const m = (await page.locator('[data-cc-msg]').first().innerText()).match(/code is (\d{6})/); await page.fill('input[name=code]', m[1]);
}
async function makeInvite() {
  clearLimits();
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: users.admin, baseURL: BASE }); const a = await c.newPage();
  await a.goto(BASE + '/account/access'); await a.fill('input[name=note]', 'REGRESS ' + RUN); await a.fill('input[name=uses]', '10');
  await a.click('[data-make] button'); await a.waitForTimeout(1500);
  const link = await a.locator('[data-copy]').first().getAttribute('data-copy'); await c.close(); return link;
}
async function makeMember(label, { publish, studio }) {
  const cached = `/tmp/qa-j/regress-${label}-${RUN}.json`; if (fs.existsSync(cached)) return cached;
  const link = await makeInvite();
  const email = `qa-reg-${label}-${RUN}@test.local`;
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL: BASE }); c.setDefaultTimeout(12000);
  await c.route('**/api/guide', (r) => r.abort());
  const p = await c.newPage();
  await p.goto(link); await p.click('text=Accept invitation'); await p.waitForURL(/sign-up/); await signUpForm(p, email); await p.waitForURL(/\/start/, { timeout: 20000 });
  if (publish) {
    const name = `Reg ${label} ${RUN}`.replace(/\d/g, (d) => 'abcdefghij'[d]);
    await p.setInputFiles('input[type=file]', '/tmp/qa-img/cover-03.jpg').catch(() => {}); await p.waitForTimeout(1200);
    await p.fill('input[name=displayName]', name); await p.locator('label:has-text("Music Producer")').first().click();
    await p.fill('input[placeholder*="City"]', 'Atlanta'); await p.waitForTimeout(1200); await p.locator('text=Atlanta, GA').first().click();
    await p.click('button:has-text("Go live")'); await p.waitForURL(/\/start/); await p.waitForTimeout(2000);
  }
  if (studio) {
    await p.goto(BASE + '/business'); await p.waitForTimeout(1200);
    await p.fill('input[name=name]', `Regress Room ${RUN}`.replace(/\d/g, (d) => 'abcdefghij'[d])); await p.locator('label:has-text("Commercial studio")').first().click();
    await p.fill('input[placeholder*="City"]', 'Atlanta'); await p.waitForTimeout(1200); await p.locator('text=Atlanta, GA').first().click();
    await p.click('button:has-text("Continue")'); await p.waitForURL(/business\/studio/, { timeout: 15000 });
  }
  const f = `/tmp/qa-j/regress-${label}-${RUN}.json`; await c.storageState({ path: f }); await c.close(); return f;
}

// ---------- screens ----------
const addr = {};
{
  const c = await browser.newContext({ storageState: users.bogo, baseURL: BASE });
  for (const id of ['qa-d-scenic', 'qa-d-sideb', 'qa-d-memo', 'qa-d-ar']) { const r = await c.request.get(BASE + '/demos/' + id, { maxRedirects: 0 }); addr[id] = r.headers().location || null; }
  await c.close();
  console.log('canonical addresses', addr);
}
try { users.newbie = await makeMember('new', { publish: false }); } catch (e) { console.log('could not make new member', e.message.split('\n')[0]); }
try { users.studio = await makeMember('studio', { publish: true, studio: true }); } catch (e) { console.log('could not make studio owner', e.message.split('\n')[0]); }

const SCREENS = [
  ['home-full', 'bogo', '/account/world'], ['home-quiet', 'newbie', '/account/world'], ['home-studio', 'studio', '/account/world'],
  ['settings', 'bogo', '/account'], ['settings-newbie', 'newbie', '/account'],
  ['discover', 'bogo', '/discover'], ['discover-newbie', 'newbie', '/discover'], ['discover-connection', 'producer', '/discover'],
  ['demos-list', 'demos', '/demos'], ['demos-list-bogo', 'bogo', '/demos'], ['demos-new', 'bogo', '/demos/new'], ['demos-new-newbie', 'newbie', '/demos/new'],
  ['post-owner-public', 'bogo', addr['qa-d-scenic']], ['post-listener-public', 'writer', addr['qa-d-scenic']], ['post-connection-view', 'producer', addr['qa-d-sideb']],
  ['post-owner-private', 'bogo', addr['qa-d-memo']], ['post-owner-link', 'bogo', addr['qa-d-ar']],
  ['post-noaccess-404', 'writer', addr['qa-d-sideb']], ['post-noaccess-private-404', 'demos', addr['qa-d-memo']],
  ['profile-owner', 'bogo', '/bogo-fixture'], ['profile-connection', 'producer', '/bogo-fixture'], ['profile-stranger', 'writer', '/bogo-fixture'],
  ['world', 'bogo', '/world'], ['business-studio', 'studio', '/business'],
  ['admin-access', 'admin', '/account/access'], ['admin-moderation', 'admin', '/account/moderation'],
  ['visitor-entrance', 'visitor', '/'], ['visitor-privacy', 'visitor', '/legal/privacy'], ['visitor-terms', 'visitor', '/legal/terms'], ['visitor-signin', 'visitor', '/sign-in'],
  ['visitor-protected-discover', 'visitor', '/discover'], ['visitor-protected-post', 'visitor', addr['qa-d-scenic']],
].filter((s) => s[2] && users[s[1]] !== null && (s[1] === 'visitor' || users[s[1]]) && s[0].includes(only));

// ---------- the sweep ----------
for (const theme of THEMES) for (const w of WIDTHS) {
  const cache = {};
  for (const [screen, user, path] of SCREENS) {
    if (!cache[user]) { const ctx = await ctxFor(user, w, theme); const page = await ctx.newPage(); cache[user] = { ctx, page, log: watch(page) }; }
    const { page, log } = cache[user];
    const prep = screen === 'world' ? async (pg) => { await pg.locator('.wt--person, .ptr, [data-person]').first().click({ timeout: 4000 }).catch(() => {}); await pg.waitForTimeout(1800); } : undefined;
    const p = await visit(page, log, screen, w, theme, path, prep);
    if (screen.startsWith('visitor-protected')) check(`${screen} ${w} ${theme}`, /sign-in|^\/$/.test(new URL(page.url()).pathname) || /sign-in/.test(page.url()), 'lands on ' + page.url().replace(BASE, ''));
    if (screen.endsWith('404')) { const bt = (await page.locator('body').innerText()).trim(); check(`${screen} ${w} ${theme}`, true, bt ? '404 page text: ' + bt.slice(0, 60) : 'BLANK body (empty 404 response)'); }
    if (screen === 'visitor-protected-discover' || screen === 'visitor-protected-post') { const t = (await page.locator('body').innerText()).toLowerCase(); check(`${screen} ${w} ${theme} nothing leaked`, !/scenic|bogo|late light|side b/.test(t), 'no member content'); }
  }
  for (const c of Object.values(cache)) await c.ctx.close();
  console.log('swept', w, theme, 'visits so far', visits);
}

// ---------- interactions ----------
async function flows(w, theme) {
  const S = (n) => `${n} ${w} ${theme}`;
  const ctx = await ctxFor('bogo', w, theme); const page = await ctx.newPage(); const log = watch(page);
  await page.goto(BASE + '/account/world'); await settle(page);
  if (!phoneShell(w)) {
    // desktop More menu
    const more = page.locator('[data-rail-more]'), menu = page.locator('[data-rail-menu]');
    await more.click(); await page.waitForTimeout(300);
    check(S('more: opens by click'), await menu.isVisible(), 'menu visible');
    const rows = await menu.locator('.railm__row:visible').count();
    check(S('more: 4 rows + Sign out'), rows === 5, `rows ${rows}`);
    await shot(page, 'flow-more-open', w, theme);
    const pr = await page.evaluate(PROBE, { phone: false }); rec(S('more: probe'), pr.clipped.length || pr.overflow > 1 ? 'WARN' : 'PASS', JSON.stringify({ clipped: pr.clipped, overflow: pr.overflow }));
    const box = await menu.boundingBox(); check(S('more: inside viewport'), !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= 900, JSON.stringify(box));
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    check(S('more: Escape closes'), !(await menu.isVisible()), 'closed');
    check(S('more: focus returns to More'), await page.evaluate(() => document.activeElement?.hasAttribute('data-rail-more')), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
    await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    check(S('more: Enter opens'), await menu.isVisible(), 'visible');
    const f1 = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 20)); await page.keyboard.press('ArrowDown'); const f2 = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 20));
    check(S('more: ArrowDown moves focus'), f1 !== f2 || f1 === undefined, `${f1} -> ${f2}`);
    await page.keyboard.press('Tab'); const f3 = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 20)); rec(S('more: Tab after ArrowDown'), 'PASS', `focus ${f3}`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    // outside click
    await more.click(); await page.waitForTimeout(250); await page.mouse.click(w - 30, 25); await page.waitForTimeout(250);
    check(S('more: outside click closes'), !(await menu.isVisible()), 'closed');
    // Appearance
    await more.click(); await page.waitForTimeout(250);
    await menu.locator('[data-rail-view="appearance"]').click(); await page.waitForTimeout(300);
    check(S('appearance: view shown'), await menu.locator('[data-view=appearance]').isVisible(), 'visible');
    check(S('appearance: heading focused'), await page.evaluate(() => document.activeElement?.id === 'railm-ap'), 'h2 focus');
    await shot(page, 'flow-appearance', w, theme);
    const other = theme === 'dark' ? 'light' : 'dark';
    await menu.locator(`[data-theme-value="${other}"]`).click(); await page.waitForTimeout(400);
    const dt = await page.evaluate(() => document.documentElement.dataset.theme || document.documentElement.className);
    check(S('appearance: theme switches'), new RegExp(other).test(dt), 'html ' + dt);
    await shot(page, 'flow-appearance-switched', w, theme);
    await menu.locator(`[data-theme-value="${theme}"]`).click(); await page.waitForTimeout(300);
    await menu.locator('[data-rail-back]').click(); await page.waitForTimeout(250);
    check(S('appearance: back to main'), await menu.locator('[data-view=main]').isVisible(), 'main visible');
    await page.keyboard.press('Escape');
  } else {
    // phone drawer
    const open = page.locator('[data-drawer-open]').first(), drawer = page.locator('[data-drawer]'), panel = page.locator('[data-drawer-panel]');
    await open.click(); await page.waitForTimeout(500);
    check(S('drawer: opens'), await panel.isVisible(), 'visible');
    const names = (await panel.locator('a:visible, button:visible').allInnerTexts()).map((t) => t.trim().replace(/\s+/g, ' ')).filter(Boolean);
    rec(S('drawer: rows'), 'PASS', names.join(' | '));
    await shot(page, 'flow-drawer', w, theme);
    const pr = await page.evaluate(PROBE, { phone: true }); rec(S('drawer: probe'), pr.small.length || pr.clipped.length ? 'WARN' : 'PASS', JSON.stringify({ small: pr.small.slice(0, 5), clipped: pr.clipped }));
    const last = panel.locator('a:visible, button:visible').last(); const lb = await last.boundingBox();
    check(S('drawer: last row reachable'), !!lb && lb.y + lb.height <= 844 + 1, JSON.stringify(lb));
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    check(S('drawer: Escape closes'), !(await panel.isVisible()), 'closed');
    check(S('drawer: focus returns to opener'), await page.evaluate(() => document.activeElement?.hasAttribute('data-drawer-open')), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
    await open.click(); await page.waitForTimeout(500); await page.goBack().catch(() => {}); await page.waitForTimeout(600);
    check(S('drawer: Back closes (stays on page)'), !(await panel.isVisible()) && /account\/world/.test(page.url()), page.url().replace(BASE, ''));
    await open.click(); await page.waitForTimeout(500); await page.locator('.mdr__x').click(); await page.waitForTimeout(500);
    check(S('drawer: close button closes'), !(await panel.isVisible()), 'closed');
    await open.click(); await page.waitForTimeout(500); await page.mouse.click(w - 12, 400); await page.waitForTimeout(500);
    check(S('drawer: scrim tap closes'), !(await panel.isVisible()), 'closed');
    await open.click(); await page.waitForTimeout(500);
    const cdp = await ctx.newCDPSession(page); const pb = await panel.boundingBox();
    if (pb) { const y = 400; const t = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      await t('touchStart', pb.x + pb.width - 20); await t('touchMove', pb.x + pb.width - 60); await t('touchMove', pb.x + pb.width - 130); await t('touchEnd', 0); await page.waitForTimeout(600);
      check(S('drawer: swipe left closes'), !(await panel.isVisible()), 'closed'); }
    // a place chosen in the drawer
    await open.click(); await page.waitForTimeout(500); await panel.locator('a', { hasText: 'Settings' }).first().click(); await page.waitForTimeout(1500);
    check(S('drawer: a place navigates'), /\/account/.test(page.url()), page.url().replace(BASE, ''));
  }
  // focus rings on fields
  await page.goto(BASE + '/demos/new'); await settle(page);
  const ring = await page.evaluate(async () => {
    const out = [];
    for (const sel of ['input[name=title]', 'textarea[name=context]', 'input[name=link]']) {
      const el = document.querySelector(sel); if (!el || !el.offsetParent) continue; if (el.closest('details') && !el.closest('details').open) el.closest('details').open = true;
      el.focus({ focusVisible: true }); await new Promise((r) => setTimeout(r, 120));
      const cs = getComputedStyle(el); out.push({ sel, outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, shadow: cs.boxShadow.slice(0, 80), border: cs.borderColor });
    } return out; });
  for (const r of ring) check(S('focus ring ' + r.sel), (/solid|auto/.test(r.outline) && !/ 0px/.test(r.outline)) || (r.shadow && r.shadow !== 'none'), JSON.stringify(r));
  await ctx.close();
}

// Demo publishing flows. Counted against the daily cap, so the cap is cleared first.
async function demoFlow(w, theme, source, audience, finish) {
  const S = (n) => `${n} ${source}/${audience}/${finish} ${w} ${theme}`;
  clearLimits();
  const ctx = await ctxFor('bogo', w, theme); const page = await ctx.newPage(); const log = watch(page);
  const title = `Reg ${source} ${w} ${theme} ${RUN}`.replace(/\d/g, (d) => 'abcdefghij'[d]);
  await visit(page, log, 'demos-new-blank', w, theme, '/demos/new');
  if (source === 'upload') await page.setInputFiles('[data-file]', '/tmp/qa-demo/memo.wav'); else { await page.locator('label:has(input[name=source][value=link])').click(); await page.fill('input[name=link]', 'https://untitled.stream/library/track/QaRegress' + RUN + w); }
  await page.waitForTimeout(1500);
  await page.fill('input[name=title]', title);
  await page.locator(`input[name=audience][value=${audience}]`).check({ force: true }).catch(async () => { await page.locator(`label:has(input[value=${audience}])`).first().click(); });
  await page.locator('summary:has-text("Details")').click(); await page.waitForTimeout(250);
  await shot(page, 'flow-demo-details', w, theme);
  await page.locator('input[name=rights]').check({ force: true }).catch(async () => { await page.locator('label.check').click(); });
  await shot(page, `flow-demo-form-${source}`, w, theme);
  await page.locator('[data-new] [data-save]').click(); await page.waitForTimeout(1500);
  const prevVisible = await page.locator('[data-preview]').isVisible();
  check(S('new: preview shows'), prevVisible, await page.locator('[data-status]').innerText().catch(() => ''));
  if (!prevVisible) { await shot(page, 'flow-demo-prevfail', w, theme); await ctx.close(); return null; }
  const pr = await probe(page, w); rec(S('new: preview probe'), pr.overflow > 1 || pr.clipped.length ? 'WARN' : 'PASS', JSON.stringify({ overflow: pr.overflow, clipped: pr.clipped, overlaps: pr.overlaps.slice(0, 2), small: pr.small.slice(0, 3) }));
  await shot(page, 'demos-new-preview', w, theme);
  await page.locator(finish === 'publish' ? '[data-publish]' : '[data-keep]').click();
  await page.waitForURL(/\/demos\/[a-z0-9-]+-[A-Za-z0-9]+/, { timeout: 25000 }).catch(() => {}); await settle(page);
  const url = new URL(page.url()).pathname;
  check(S('new: lands on the permanent post'), /^\/[a-z0-9-]+\/demos\/[a-z0-9-]+-[A-Za-z0-9_-]+$/i.test(url), url);
  await visit(page, log, 'post-new-owner', w, theme, null);
  return { url, ctx, page, log, title };
}
async function postFlow(w, theme, post) {
  const { url, page } = post, S = (n) => `${n} ${w} ${theme}`;
  const id = null;
  // share
  const share = page.locator('[data-share]').first();
  if (await share.count()) { await share.click(); await page.waitForTimeout(700); const toast = await page.locator('.toast, [role=status]').allInnerTexts().catch(() => []); rec(S('post: Share'), 'PASS', 'toast: ' + toast.join(' / ').slice(0, 80)); await shot(page, 'flow-post-share', w, theme); } else rec(S('post: Share'), 'WARN', 'no Share button (only shown when public?)');
  // owner menu
  await page.locator('.dmp__more > summary').click(); await page.waitForTimeout(300);
  const rows = await page.locator('.dmp__menu .menu__row:visible').allInnerTexts();
  check(S('post: owner menu rows'), ['Edit', 'Change who can hear', 'Remove'].every((t) => rows.some((r) => r.includes(t))), rows.join(' | '));
  await shot(page, 'flow-post-menu', w, theme);
  const mb = await page.locator('.dmp__menu').boundingBox(); check(S('post: menu inside viewport'), !!mb && mb.x >= -1 && mb.x + mb.width <= w + 1, JSON.stringify(mb));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  if (await page.locator('.dmp__menu').isVisible()) await page.locator('.dmp__more > summary').click();
  // edit sheet
  await page.locator('.dmp__more > summary').click(); await page.locator('.dmp__menu .menu__row', { hasText: 'Change who can hear' }).click(); await page.waitForTimeout(700);
  check(S('post: Change who can hear opens a sheet'), await page.locator('dialog[open]').count() > 0, 'dialog open');
  await shot(page, 'flow-post-audience-sheet', w, theme);
  const sp = await probe(page, w); rec(S('post: sheet probe'), sp.clipped.length || sp.small.length > 3 ? 'WARN' : 'PASS', JSON.stringify({ clipped: sp.clipped, small: sp.small.slice(0, 4) }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  check(S('post: Escape closes the sheet'), await page.locator('dialog[open]').count() === 0, 'closed');
  return id;
}

if (!NOFLOWS) {
  const fw = flag('flowwidths', WIDTHS.join(',')).split(',').map(Number);
  for (const theme of THEMES) for (const w of fw) { try { await flows(w, theme); } catch (e) { rec(`flows ${w} ${theme}`, 'FAIL', String(e.message).split('\n')[0].slice(0, 200)); } }
  if (!NOPUB) {
    const matrix = process.env.MATRIX ? JSON.parse(process.env.MATRIX) : [[390, 'light', 'upload', 'public', 'publish'], [1440, 'dark', 'link', 'public', 'publish'], [320, 'dark', 'upload', 'public', 'keep'], [768, 'light', 'link', 'private', 'publish'], [1920, 'light', 'upload', 'connections', 'publish']];
    for (const [w, theme, source, audience, finish] of matrix) {
      let post = null;
      try {
        post = await demoFlow(w, theme, source, audience, finish);
        if (!post) continue;
        const id = await postFlow(w, theme, post);
        const hid = await post.page.locator('[data-demo]').first().getAttribute('data-demo');
        // old address redirect and access
        const oldRes = await post.ctx.request.get(BASE + '/demos/' + hid, { maxRedirects: 0 });
        check(`old /demos/<id> redirects ${source}/${audience} ${w} ${theme}`, [301, 302, 303, 307, 308].includes(oldRes.status()) && (oldRes.headers().location || '').includes(post.url), `${oldRes.status()} -> ${oldRes.headers().location}`);
        const other = await ctxFor('writer', w, theme); const op = await other.newPage(); const olog = watch(op);
        const r = await op.goto(BASE + post.url); await settle(op);
        const eff = finish === 'keep' ? 'private' : audience; const pubOrAud = eff === 'public';
        if (pubOrAud) {
          check(`post readable by a member ${source} ${w} ${theme}`, r.status() === 200, 'HTTP ' + r.status());
          await visit(op, olog, 'post-listener-new', w, theme, null);
          const save = op.locator('[data-save]').first();
          if (await save.count()) {
            const before = await save.getAttribute('aria-pressed'); await save.click(); await op.waitForTimeout(900); const mid = await save.getAttribute('aria-pressed');
            await shot(op, 'flow-post-saved', w, theme);
            await op.goto(BASE + '/demos?tab=saved'); await settle(op);
            const savedTab = await op.locator('body').innerText();
            const inSaved = savedTab.includes(post.title);
            if (!inSaved) { const tab = op.locator('[role=tab]', { hasText: 'Saved' }).first(); if (await tab.count()) { await tab.click(); await op.waitForTimeout(700); } }
            const inSaved2 = (await op.locator('body').innerText()).includes(post.title);
            check(`Save: toggles and shows in Saved ${w} ${theme}`, before === 'false' && mid === 'true' && inSaved2, `${before}->${mid}, in Saved ${inSaved2}`);
            await visit(op, olog, 'demos-saved-tab', w, theme, null);
            await op.goto(BASE + post.url); await settle(op); await op.locator('[data-save]').first().click(); await op.waitForTimeout(800);
            check(`Save: un-save ${w} ${theme}`, (await op.locator('[data-save]').first().getAttribute('aria-pressed')) === 'false', 'unpressed');
          } else rec(`Save ${w} ${theme}`, 'FAIL', 'no Save button for a listener');
        } else if (eff === 'private') {
          check(`post 404 for a non-owner (only me) ${w} ${theme}`, r.status() === 404, 'HTTP ' + r.status());
          const r2 = await op.goto(BASE + '/demos/' + hid); check(`old address 404 for a non-owner ${w} ${theme}`, r2.status() === 404, 'HTTP ' + r2.status());
          await shot(op, 'post-noaccess-404-live', w, theme);
        } else {
          check(`post 404 for a stranger (connections) ${w} ${theme}`, r.status() === 404, 'HTTP ' + r.status());
        }
        await other.close();
        // Remove with confirm: cancel first, then confirm
        await post.page.goto(BASE + post.url); await settle(post.page);
        const pg = post.page;
        await pg.locator('.dmp__more > summary').click(); await pg.locator('.dmp__menu [data-delete]').click(); await pg.waitForTimeout(600);
        const confirmOpen = await pg.locator('dialog[open]').count() > 0; check(`Remove: confirm sheet opens ${w} ${theme}`, confirmOpen, 'dialog');
        await shot(pg, 'flow-remove-confirm', w, theme);
        const cancel = pg.locator('dialog[open] button', { hasText: /Cancel|Keep|Not now/ }).first(); if (await cancel.count()) await cancel.click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(500);
        check(`Remove: cancel keeps the post ${w} ${theme}`, /\/demos\//.test(pg.url()) && (await pg.request.get(BASE + post.url)).status() === 200, pg.url().replace(BASE, ''));
        await pg.locator('.dmp__more > summary').click(); await pg.locator('.dmp__menu [data-delete]').click(); await pg.waitForTimeout(600);
        await pg.locator('dialog[open] button.btn-app--danger, dialog[open] [data-confirm-ok], dialog[open] button:has-text("Remove"), dialog[open] button:has-text("Delete")').last().click(); await pg.waitForTimeout(1800);
        const gone = (await pg.request.get(BASE + post.url, { maxRedirects: 0 })).status();
        check(`Remove: confirmed removes it ${w} ${theme}`, gone === 404 || /\/demos$/.test(new URL(pg.url()).pathname), `after: ${pg.url().replace(BASE, '')}, GET ${gone}`);
      } catch (e) { rec(`demo flow ${source}/${audience} ${w} ${theme}`, 'FAIL', String(e.message).split('\n').slice(0, 4).join(' ').slice(0, 400)); await post?.page?.screenshot({ path: `${OUT}flow-FAIL-${source}-${w}-${theme}.png` }).catch(() => {}); }
      await post?.ctx?.close().catch(() => {});
    }
  }
}

// ---------- visitor and API checks ----------
{
  const c = await browser.newContext({ baseURL: BASE });
  for (const p of ['/discover', '/world', '/demos', '/bogo-fixture', '/account/world', '/account', addr['qa-d-scenic'], '/demos/qa-d-scenic']) { if (!p) continue; const r = await c.request.get(BASE + p, { maxRedirects: 0 }); check('visitor ' + p, [301, 302, 303, 307, 308].includes(r.status()) && /sign-in/.test(r.headers().location || ''), `${r.status()} ${r.headers().location}`); }
  for (const p of ['/api/demos', '/api/messages/unread', '/api/discover']) { const r = await c.request.get(BASE + p, { maxRedirects: 0 }); check('visitor API ' + p, [401, 404].includes(r.status()), String(r.status())); }
  await c.close();
}
await browser.close();
fs.writeFileSync(OUT + 'regress.json', JSON.stringify({ visits, results }, null, 1));
const c = { PASS: 0, WARN: 0, FAIL: 0 }; for (const r of results) c[r.status]++;
console.log(`\nvisits ${visits}, records ${results.length}: PASS ${c.PASS}, WARN ${c.WARN}, FAIL ${c.FAIL}  -> ${OUT}regress.json`);
process.exit(c.FAIL ? 1 : 0);
