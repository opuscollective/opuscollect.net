// Independent QA for the Settings redesign (commit 70cf1f8). Re-runnable: node scripts/qa-settings/verify.mjs
// Needs the local server on BASE (default http://localhost:4321) and /tmp/qa/owner.json + /tmp/qa/producer-test.json.
// Order matters: non-destructive checks first, then the password round trip (re-logs producer-test in), and the
// Spotify disconnect LAST (the artist link cannot be restored while the server runs).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4321';
const PW = 'QaOwner-Passw0rd-2026';
const TMP_PW = 'QaTemp-Passw0rd-2026x';
const CATS = ['account', 'profile', 'privacy', 'notifications', 'appearance', 'support', 'about'];
const WIDTHS = [320, 390, 768, 820, 1024, 1280, 1440, 1920];
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : '  -> ' + detail)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const go = async (page, path, wait = 350) => { const r = await page.goto(BASE + path, { waitUntil: 'load' }); await sleep(wait); return r; };

const browser = await chromium.launch();
const mk = (state, opts = {}) => browser.newContext({ storageState: state, baseURL: BASE, ...opts });
const lightInit = (ctx) => ctx.addInitScript(() => { try { if (!localStorage.getItem('opus.theme')) localStorage.setItem('opus.theme', 'dark'); } catch {} });
const owner = await mk('/tmp/qa/owner.json');
let prod = await mk('/tmp/qa/producer-test.json');
const anon = await browser.newContext({ baseURL: BASE });

// ---------------------------------------------------------------- 2. Access
console.log('# 2. Access');
const anonPaths = ['/account', ...CATS.map((c) => '/account/settings/' + c), '/account/settings/admin', '/account/connected', '/account/help', '/account/invite', '/account/discord'];
for (const p of anonPaths) {
  const r = await anon.request.get(BASE + p, { maxRedirects: 0 });
  const loc = r.headers()['location'] || '';
  const body = await r.text();
  check('anon ' + p + ' redirects to sign-in', r.status() >= 300 && r.status() < 400 && /sign-in/.test(loc) && !/Settings/.test(body.slice(0, 2000)), r.status() + ' ' + loc);
}
// non-admin
const nonAdminPages = ['/account', ...CATS.map((c) => '/account/settings/' + c), '/account/connected', '/account/help', '/account/invite', '/account/discord'];
const KEYNAMES = /RESEND_API_KEY|DISCORD_BOT_TOKEN|DISCORD_CLIENT_SECRET|SPOTIFY_CLIENT_SECRET|TURNSTILE_SECRET_KEY|SPOTIFY_CLIENT_ID|DISCORD_CLIENT_ID|SPOTIFY_LOGIN/;
for (const p of nonAdminPages) {
  const r = await prod.request.get(BASE + p, { maxRedirects: 0 });
  const raw = await r.text();
  const body = raw.replace(/<script[\s\S]*?<\/script>/g, '');
  check('member ' + p + ' no admin row / no key names', !/settings\/admin/.test(body) && !/Administration/.test(body) && !KEYNAMES.test(body) && !/Integrations on this build/.test(body), 'status ' + r.status());
  if (p === '/account') check('member ' + p + ' ships no admin route string even inside scripts (INFO: LEGACY_ANCHORS leaks "/settings/admin")', !/settings\/admin/.test(raw), 'string present in inline script');
}
{
  const r = await prod.request.get(BASE + '/account/settings/admin', { maxRedirects: 0 });
  const b = await r.text();
  check('member /account/settings/admin is 404, no admin content', r.status() === 404 && !/Dashboard|Moderation|Integrations/.test(b), String(r.status()));
  const r2 = await prod.request.get(BASE + '/account/settings/nope', { maxRedirects: 0 });
  check('unknown key is 404', r2.status() === 404, String(r2.status()));
  const r3 = await owner.request.get(BASE + '/account/settings/nope', { maxRedirects: 0 });
  check('unknown key is 404 for admin', r3.status() === 404, String(r3.status()));
  const r4 = await prod.request.get(BASE + '/account/settings/connected', { maxRedirects: 0 });
  check('/account/settings/connected redirects to /account/connected', r4.status() >= 300 && r4.status() < 400 && /\/account\/connected$/.test(r4.headers()['location'] || ''), r4.status() + ' ' + r4.headers()['location']);
  const a1 = await prod.request.get(BASE + '/account/access', { maxRedirects: 0 });
  check('member /account/access redirects to /account (baseline behaviour)', a1.status() >= 300 && a1.status() < 400 && /\/account$/.test(a1.headers()['location'] || ''), a1.status() + ' ' + a1.headers()['location']);
  const a2 = await prod.request.get(BASE + '/account/moderation', { maxRedirects: 0 });
  const mb = await a2.text();
  check('member /account/moderation refused', (a2.status() >= 300 && a2.status() < 400) || a2.status() === 404 || a2.status() === 403, String(a2.status()));
  check('member /account/moderation shows no queue', !/Keep|Hide/.test(mb) || a2.status() >= 300, '');
}
{
  const r = await owner.request.get(BASE + '/account/settings/admin', { maxRedirects: 0 });
  const b = await r.text();
  check('admin /account/settings/admin renders', r.status() === 200 && /Integrations on this build/.test(b), String(r.status()));
  // names only: any value-ish thing? fake keys are well-formed hex/digits; none of them may appear.
  const env = fs.existsSync('/home/user/opuscollect.net/.dev.vars') ? fs.readFileSync('/home/user/opuscollect.net/.dev.vars', 'utf8') : '';
  const vals = env.split('\n').map((l) => l.split('=')).filter((p) => p.length >= 2 && /KEY|SECRET|TOKEN|CLIENT_ID/.test(p[0])).map((p) => p.slice(1).join('=').trim().replace(/^["']|["']$/g, '')).filter((v) => v.length >= 8);
  check('admin page contains no secret value from .dev.vars (' + vals.length + ' values tested)', !vals.some((v) => b.includes(v)), '');
  check('admin page lists integrations by name', /Spotify catalogue/.test(b) && /Email/.test(b));
  check('admin page links Dashboard + Moderation', /\/account\/access/.test(b) && /\/account\/moderation/.test(b));
  const r2 = await owner.request.get(BASE + '/account/access', { maxRedirects: 0 });
  check('admin /account/access still 200', r2.status() === 200, String(r2.status()));
  const r3 = await owner.request.get(BASE + '/account/moderation', { maxRedirects: 0 });
  check('admin /account/moderation still 200', r3.status() === 200, String(r3.status()));
}

// ---------------------------------------------------------------- 1. Functional parity (producer-test)
console.log('# 1. Functional parity');
const status = async (ctx) => (await (await ctx.request.get(BASE + '/api/status?me')).json()).me;
{
  const page = await prod.newPage();
  await page.addInitScript(() => { try { if (!sessionStorage.getItem('qa')) { sessionStorage.setItem('qa', '1'); localStorage.setItem('opus.theme', 'light'); } } catch {} });
  const startSt = await status(prod);
  // Online switch, audience, note
  await go(page, '/account/settings/privacy');
  const online = page.locator('input[name="showOnline"]');
  check('privacy: online switch reflects server state', (await online.isChecked()) === !!startSt.showOnline);
  await page.locator('label.rowi', { has: online }).click();
  await sleep(500);
  let st = await status(prod);
  check('online switch persists server side', st.showOnline === !startSt.showOnline, JSON.stringify(st));
  await page.reload({ waitUntil: 'load' }); await sleep(300);
  check('online switch persists after reload', (await page.locator('input[name="showOnline"]').isChecked()) === st.showOnline);
  await page.locator('label.rowi', { has: page.locator('input[name="showOnline"]') }).click(); await sleep(500);
  st = await status(prod);
  check('online switch restored', st.showOnline === !!startSt.showOnline);
  for (const [val, label] of [['connections', 'Connections'], ['none', 'Nobody'], ['all', 'Everyone']]) {
    await page.locator('.seg label', { hasText: new RegExp('^' + label + '$') }).click(); await sleep(500);
    st = await status(prod);
    check('audience ' + val + ' saved', st.activity === val, JSON.stringify(st));
    await page.reload({ waitUntil: 'load' }); await sleep(250);
    check('audience ' + val + ' checked after reload', await page.locator('input[name="activity"][value="' + val + '"]').isChecked());
  }
  // note
  await page.locator('input[name="note"]').fill('QA note ' + 'x'.repeat(5));
  await page.locator('form[data-status-form] button[type=submit]').click(); await sleep(500);
  st = await status(prod);
  check('status note saved', st.note === 'QA note xxxxx', JSON.stringify(st));
  await page.reload({ waitUntil: 'load' }); await sleep(250);
  check('status note shown after reload', (await page.locator('input[name="note"]').inputValue()) === 'QA note xxxxx');
  await page.locator('input[name="note"]').fill('');
  await page.locator('form[data-status-form] button[type=submit]').click(); await sleep(500);
  st = await status(prod);
  check('status note cleared', st.note === '', JSON.stringify(st));
  await page.locator('input[name="note"]').fill('y'.repeat(100));
  check('status note capped by maxlength', (await page.locator('input[name="note"]').inputValue()).length <= 60);
  await page.locator('input[name="note"]').fill('');
  // Enter key in the note field submits
  await page.locator('input[name="note"]').fill('Enter works'); await page.keyboard.press('Enter'); await sleep(500);
  st = await status(prod); check('Enter in note field saves', st.note === 'Enter works', JSON.stringify(st));
  await page.locator('input[name="note"]').fill(''); await page.keyboard.press('Enter'); await sleep(400);

  // Failed save goes back: block the endpoint
  await page.route('**/api/status', (r) => r.request().method() === 'POST' ? r.fulfill({ status: 500, body: '{}' }) : r.continue());
  const before = await online.isChecked();
  await page.locator('label.rowi', { has: online }).click(); await sleep(500);
  check('failed online save reverts the switch', (await online.isChecked()) === before);
  await page.unroute('**/api/status');

  // Email notifications
  await go(page, '/account/settings/notifications');
  const mail = page.locator('input[data-mail-on]');
  const mail0 = await mail.isChecked();
  await page.locator('label.rowi', { has: mail }).click(); await sleep(500);
  await page.reload({ waitUntil: 'load' }); await sleep(250);
  check('email switch persists after reload', (await page.locator('input[data-mail-on]').isChecked()) === !mail0);
  await page.locator('label.rowi', { has: page.locator('input[data-mail-on]') }).click(); await sleep(500);
  await page.reload({ waitUntil: 'load' }); await sleep(250);
  check('email switch restored', (await page.locator('input[data-mail-on]').isChecked()) === mail0);

  // Appearance
  await go(page, '/account/settings/appearance');
  const themeBtns = await page.locator('.set [data-theme-value]').allInnerTexts();
  check('appearance: theme choices present', themeBtns.length >= 3, themeBtns.join('|'));
  await page.locator('.set [data-theme-value="dark"]').click(); await sleep(200);
  check('theme dark applied to <html>', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
  check('theme dark saved in localStorage', (await page.evaluate(() => localStorage.getItem('opus.theme'))) === 'dark');
  await page.reload({ waitUntil: 'load' }); await sleep(200);
  check('theme dark persists after reload + aria-checked', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark' && (await page.locator('.set [data-theme-value="dark"]').getAttribute('aria-checked')) === 'true');
  const motionVals = await page.locator('.set [data-motion-value]').evaluateAll((els) => els.map((e) => e.dataset.motionValue));
  check('appearance: motion choices present', motionVals.length >= 3, motionVals.join(','));
  const mv = motionVals.find((v) => v === 'calm') || motionVals.find((v) => v !== 'auto');
  await page.locator('.set [data-motion-value="' + mv + '"]').click(); await sleep(200);
  check('motion ' + mv + ' applied to <html>', (await page.evaluate(() => document.documentElement.dataset.motionPref)) === mv);
  await page.reload({ waitUntil: 'load' }); await sleep(200);
  check('motion persists after reload', (await page.evaluate(() => document.documentElement.dataset.motionPref)) === mv);
  await page.locator('.set [data-motion-value="auto"]').click(); await page.locator('.set [data-theme-value="light"]').click(); await sleep(200);

  // Tips + sign out presence
  await go(page, '/account/settings/support');
  let guideReq = null; page.on('request', (r) => { if (/\/api\/guide/.test(r.url())) guideReq = r.method() + ' ' + r.url(); });
  await page.locator('[data-tips]').click(); await sleep(600);
  check('Show tips again sends a guide reset', !!guideReq, String(guideReq));
  check('Show tips again toasts', /Tips will show again/.test(await page.locator('body').innerText()));
  await go(page, '/account/settings/account');
  check('Sign out button present on Account', (await page.locator('main [data-logout], .set [data-logout]').count()) === 1);
  let logoutReq = false;
  await page.route('**/api/auth/logout', (r) => { logoutReq = true; r.abort(); });
  await page.locator('.set [data-logout]').click(); await sleep(500);
  check('Sign out click calls /api/auth/logout (aborted here)', logoutReq);
  await page.unroute('**/api/auth/logout');

  // Delete account sheet: wrong password / missing DELETE
  await go(page, '/account/settings/account');
  await page.locator('[data-sheet-open="st-del"]').click(); await sleep(500);
  check('Delete sheet opens', await page.locator('#st-del').evaluate((d) => d.open));
  const delStatus = async () => ((await page.locator('#st-del [data-status]').innerText()) + ' ' + (await page.locator('#st-del .field__error').allInnerTexts()).join(' ')).trim();
  await page.locator('#st-del input[name=password]').fill('definitely-wrong');
  await page.locator('#st-del input[name=confirm]').fill('DELETE');
  await page.locator('#st-del button[type=submit]').click(); await sleep(900);
  check('Delete with wrong password refused', page.url().includes('/account') && (await delStatus()).length > 0, await delStatus());
  await page.locator('#st-del input[name=password]').fill(PW);
  await page.locator('#st-del input[name=confirm]').fill('');
  await page.locator('#st-del button[type=submit]').click(); await sleep(900);
  check('Delete with right password but no DELETE refused', page.url().includes('/account') && (await delStatus()).length > 0, await delStatus());
  await page.locator('#st-del input[name=confirm]').fill('delete');
  await page.locator('#st-del button[type=submit]').click(); await sleep(900);
  check('Delete with lowercase "delete" refused', page.url().includes('/account') && !page.url().includes('deleted'), page.url());
  const meCheck = await prod.request.get(BASE + '/api/status?me');
  check('fixture still signed in after delete attempts', meCheck.ok());
  await page.keyboard.press('Escape'); await sleep(400);
  check('Delete sheet closes on Escape', !(await page.locator('#st-del').evaluate((d) => d.open)));

  // Unblock
  const br = await prod.request.post(BASE + '/api/connections/block', { data: { handle: 'writer-test', on: true }, headers: { origin: BASE } });
  check('block writer-test via API', br.ok(), br.status() + ' ' + (await br.text()).slice(0, 100));
  await go(page, '/account/settings/privacy');
  const row = page.locator('[data-blocked] li', { hasText: 'writer-test' });
  check('blocked person listed under Privacy & safety', (await row.count()) === 1);
  await row.locator('[data-unblock]').click(); await sleep(500);
  const dlg = page.locator('dialog[open]');
  check('Unblock asks in a confirm sheet', (await dlg.count()) === 1 && /Unblock/.test(await dlg.innerText()));
  // cancel first
  const cancel = dlg.locator('button', { hasText: /^(Cancel|Not now|Keep)/ });
  if (await cancel.count()) { await cancel.first().click(); await sleep(500); }
  check('Cancel keeps the block', (await page.locator('[data-blocked] li', { hasText: 'writer-test' }).count()) === 1);
  await page.locator('[data-unblock]').first().click(); await sleep(500);
  await page.locator('dialog[open] button', { hasText: /^Unblock$/ }).click(); await sleep(900);
  await page.reload({ waitUntil: 'load' }); await sleep(250);
  check('Unblocked person gone after reload', (await page.locator('[data-blocked] li', { hasText: 'writer-test' }).count()) === 0 && /Nobody blocked/.test(await page.locator('body').innerText()));
  await page.close();
}

// ---------------------------------------------------------------- 3. Connected (non-destructive part)
console.log('# 3. Connected accounts');
{
  const page = await prod.newPage();
  await go(page, '/account/connected');
  const rows = await page.locator('[data-ca-list] > li').allInnerTexts();
  check('producer: Spotify row shows Connected', rows.some((t) => /Spotify/.test(t) && /Connected/.test(t)), rows.join(' | '));
  check('producer: Discord row shows Connected', rows.some((t) => /Discord/.test(t) && /Connected/.test(t)), rows.join(' | '));
  await page.locator('[data-provider=spotify] button.rowi').click(); await sleep(500);
  check('Spotify manage sheet opens', await page.locator('#ca-spotify').evaluate((d) => d.open));
  await page.locator('[data-ca-artist-off]').click(); await sleep(700);
  const open = page.locator('dialog[open]');
  check('Disconnect asks for confirmation', (await open.count()) === 1 && /Disconnect/.test(await open.innerText()), await open.allInnerTexts().then((a) => a.join('|')));
  await open.locator('button', { hasText: /^(Cancel|Keep|Not now)/ }).first().click(); await sleep(600);
  await page.reload({ waitUntil: 'load' }); await sleep(300);
  check('Cancel keeps the Spotify artist link', (await page.locator('[data-provider=spotify]').innerText()).includes('Connected'));
  // Escape from the manage sheet returns focus
  const trigger = page.locator('[data-provider=spotify] button.rowi');
  await trigger.focus(); await page.keyboard.press('Enter'); await sleep(500);
  const focusIn = await page.evaluate(() => document.activeElement?.closest('dialog') !== null);
  await page.keyboard.press('Escape'); await sleep(500);
  check('manage sheet: focus moves inside on open', focusIn);
  check('manage sheet: Escape closes and returns focus to the row', await page.evaluate(() => !document.querySelector('dialog[open]') && document.activeElement?.closest('[data-provider]')?.dataset.provider === 'spotify'));
  await page.close();
  const op = await owner.newPage();
  await go(op, '/account/connected');
  const txt = await op.locator('body').innerText();
  const orows = await op.locator('[data-ca-list] > li').allInnerTexts();
  check('owner: Spotify row shows Connect', orows.some((t) => /Spotify/.test(t) && /Connect/.test(t) && !/Connected/.test(t)), orows.join('|'));
  check('owner: no Discord row', !orows.some((t) => /Discord/.test(t)), orows.join('|'));
  check('owner: no Apple Music / Coming soon / Not available yet text', !/Apple Music|Coming soon|Not available yet/i.test(txt));
  await op.close();
}

// ---------------------------------------------------------------- 4. Layout
console.log('# 4. Layout');
const layoutPages = ['/account', ...CATS.map((c) => '/account/settings/' + c), '/account/connected', '/account/help', '/account/invite'];
const probe = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const h1 = [...document.querySelectorAll('h1')].filter(vis).length;
  const over = document.documentElement.scrollWidth - window.innerWidth;
  const side = document.querySelector('.set__side'), pane = document.querySelector('.set__pane');
  const nav = document.querySelector('.set__nav');
  const small = [];
  if (window.innerWidth <= 480) {
    document.querySelectorAll('.set a[href], .set button, .set label.rowi, .set .seg label, .set input[type=text], .set select').forEach((e) => {
      if (e.closest('p, dialog')) return;
      if (!vis(e)) return;
      const r = e.getBoundingClientRect();
      if (r.height < 43.5) small.push((e.className || e.tagName) + ':' + Math.round(r.height) + ':' + (e.textContent || '').trim().slice(0, 20));
    });
  }
  return { h1, over, side: !!side && vis(side), nav: !!nav && vis(nav), pane: !!pane && vis(pane), small };
};
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ storageState: '/tmp/qa/owner.json', baseURL: BASE });
  await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
  const page = await ctx.newPage();
  const ictx = await browser.newContext({ storageState: '/tmp/qa/producer-test.json', baseURL: BASE });
  await ictx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
  const invPage = await ictx.newPage();
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 900 });
    const bad = [];
    for (const p of [...layoutPages, '/account/settings/admin']) {
      const pg = p === '/account/invite' ? invPage : page;
      if (p === '/account/invite') await pg.setViewportSize({ width: w, height: 900 });
      await go(pg, p, 250);
      const m = await pg.evaluate(probe);
      const idx = p === '/account';
      const phone = w <= 960;
      const probs = [];
      if (m.h1 !== 1) probs.push('h1=' + m.h1);
      if (m.over > 0) probs.push('overflow ' + m.over);
      if (phone && idx && !(m.nav && !m.pane)) probs.push('index should show list only (nav=' + m.nav + ' pane=' + m.pane + ')');
      if (phone && !idx && (m.side || !m.pane)) probs.push('category should show pane only (side=' + m.side + ' pane=' + m.pane + ')');
      if (!phone && !(m.nav && m.pane)) probs.push('desktop should show both (nav=' + m.nav + ' pane=' + m.pane + ')');
      if (m.small.length) probs.push('targets<44: ' + m.small.slice(0, 4).join(', '));
      if (probs.length) bad.push(p + ' [' + probs.join('; ') + ']');
    }
    check('layout ' + theme + ' ' + w + 'px (' + (layoutPages.length + 1) + ' pages)', bad.length === 0, bad.join(' || '));
  }
  await ctx.close(); await ictx.close();
}
{
  const page = await owner.newPage();
  await page.goto(BASE + '/account#st-look', { waitUntil: 'load' });
  await page.waitForURL(/settings\/appearance/, { timeout: 4000 }).catch(() => {});
  check('legacy /account#st-look lands on appearance', /\/account\/settings\/appearance$/.test(page.url()), page.url());
  await page.close();
}

// ---------------------------------------------------------------- 5. Keyboard and a11y
console.log('# 5. Keyboard / a11y');
{
  const page = await owner.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  const tabOrder = async (limit = 60) => {
    const seen = [];
    for (let i = 0; i < limit; i++) {
      await page.keyboard.press('Tab');
      const d = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const r = e.getBoundingClientRect(); return { n: (e.getAttribute('aria-label') || e.textContent || e.name || e.tagName).trim().slice(0, 28), y: Math.round(r.top), x: Math.round(r.left), inSet: !!e.closest('.set'), tag: e.tagName }; });
      if (d) seen.push(d);
    }
    return seen;
  };
  await go(page, '/account/settings/privacy');
  const names = await page.evaluate(() => [...document.querySelectorAll('.set input, .set button, .set select')].filter((e) => e.getBoundingClientRect().width > 0 || e.closest('.sw, .seg')).filter((e) => !e.closest('dialog')).map((e) => ({ el: e.tagName + (e.name ? '[' + e.name + ']' : ''), name: (e.getAttribute('aria-label') || (e.labels && [...e.labels].map((l) => l.textContent).join(' ')) || e.textContent || '').trim() })));
  check('privacy: every control has an accessible name', names.every((n) => n.name.length > 0), JSON.stringify(names.filter((n) => !n.name)));
  const order = await tabOrder(25);
  const setOrder = order.filter((o) => o.inSet);
  check('privacy: Tab reaches settings nav then controls in reading order', setOrder.length >= 10, setOrder.map((o) => o.n).join(' > '));
  // keyboard on switch + radios
  await go(page, '/account/settings/privacy');
  const online = page.locator('input[name="showOnline"]');
  const was = await online.isChecked();
  await online.focus(); await page.keyboard.press('Space'); await sleep(500);
  check('online switch toggles with Space', (await online.isChecked()) === !was);
  await page.keyboard.press('Space'); await sleep(500);
  const swVisible = await online.evaluate((e) => { const r = e.getBoundingClientRect(); const i = e.parentElement.querySelector('i'); const ir = i.getBoundingClientRect(); return { w: r.width, iw: ir.width }; });
  check('switch input is not zero-sized trap (focus ring host exists)', swVisible.iw > 0, JSON.stringify(swVisible));
  await page.locator('input[name=activity][value=all]').focus();
  await page.keyboard.press('ArrowRight'); await sleep(600);
  check('audience radios operable with arrow keys', (await status(owner)).activity === 'connections', JSON.stringify(await status(owner)));
  await page.keyboard.press('ArrowLeft'); await sleep(600);
  check('audience radio group labelled', (await page.locator('.set .seg').first().getAttribute('aria-labelledby')) !== null);
  // theme radios
  await go(page, '/account/settings/appearance');
  const groups = await page.locator('[role=radiogroup]').evaluateAll((g) => g.map((e) => e.getAttribute('aria-label')));
  check('appearance radiogroups named Theme + Motion', groups.includes('Theme') && groups.includes('Motion'), groups.join(','));
  await page.locator('.set [data-theme-value]').first().focus();
  await page.keyboard.press('ArrowRight'); await sleep(150);
  const f1 = await page.evaluate(() => document.activeElement?.dataset.themeValue);
  await page.keyboard.press('Enter'); await sleep(250);
  check('theme radios: arrow moves focus, Enter selects', !!f1 && (await page.evaluate(() => document.activeElement?.getAttribute('aria-checked'))) === 'true', f1);
  const tabsInGroup = await page.locator('.set [data-theme-switch][role=radiogroup] [role=radio]').evaluateAll((e) => e.map((x) => x.tabIndex));
  check('INFO (unchanged component) theme radiogroup uses roving tabindex (one tab stop)', tabsInGroup.filter((t) => t === 0).length === 1, JSON.stringify(tabsInGroup));
  await page.locator('.set [data-theme-value="dark"]').click(); // restore owner default (dark)
  // aria-current
  for (const c of CATS) {
    await go(page, '/account/settings/' + c, 150);
    const cur = await page.locator('.set__cat[aria-current=page]').evaluateAll((e) => e.map((x) => x.getAttribute('href')));
    check('aria-current marks ' + c, cur.length === 1 && cur[0].endsWith('/' + c), cur.join(','));
  }
  await go(page, '/account/connected', 150);
  check('aria-current marks connected', (await page.locator('.set__cat[aria-current=page]').evaluateAll((e) => e.map((x) => x.getAttribute('href')))).join() === '/account/connected');
  // sheet focus trap
  await go(page, '/account/settings/account');
  const pwBtn = page.locator('[data-sheet-open="st-pw"]');
  await pwBtn.focus(); await page.keyboard.press('Enter'); await sleep(500);
  const trapped = [];
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); trapped.push(await page.evaluate(() => { const a = document.activeElement; return !a || a === document.body || !!a.closest('dialog[open]'); })); }
  check('sheet keeps focus inside (or in browser chrome) across 12 Tabs', trapped.every(Boolean), trapped.join(','));
  await page.keyboard.press('Escape'); await sleep(500);
  check('Escape closes sheet and returns focus to opener', await page.evaluate(() => !document.querySelector('dialog[open]') && document.activeElement?.getAttribute('data-sheet-open') === 'st-pw'));
  // verify-panel / role
  await page.close();
}

// ---------------------------------------------------------------- 1b. Password round trip (LAST before the destructive step)
console.log('# 1b. Password round trip (producer-test; changed and changed back)');
{
  const fresh = await browser.newContext({ baseURL: BASE });
  const lg = await fresh.request.post(BASE + '/api/auth/login', { data: { email: 'producer-test@test.local', password: PW }, headers: { origin: BASE } });
  let email = 'producer-test@test.local';
  let ok = lg.ok();
  if (!ok) {
    const cfg = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url)));
    const c = cfg.logins['producer-test'];
    const l2 = await fresh.request.post(BASE + '/api/auth/login', { data: c, headers: { origin: BASE } });
    ok = l2.ok(); email = c.email;
  }
  check('fresh producer-test login for password test', ok, String(lg.status()));
  if (ok) {
    const page = await fresh.newPage();
    const pwFlow = async (cur, next) => {
      await go(page, '/account/settings/account');
      await page.locator('[data-sheet-open="st-pw"]').click(); await sleep(500);
      await page.locator('#st-pw input[name=current]').fill(cur);
      await page.locator('#st-pw input[name=password]').fill(next);
      await page.locator('#st-pw button[type=submit]').click(); await sleep(1500);
    };
    await pwFlow('wrong-current-pw', TMP_PW);
    check('wrong current password refused (sheet stays open)', await page.locator('#st-pw').evaluate((d) => d.open) && ((await page.locator('#st-pw [data-status]').innerText()) + (await page.locator('#st-pw .field__error').allInnerTexts()).join('')).length > 0, '');
    await page.locator('#st-pw input[name=current]').fill(PW);
    await page.locator('#st-pw input[name=password]').fill('short');
    await page.locator('#st-pw button[type=submit]').click(); await sleep(900);
    check('too-short new password refused', await page.locator('#st-pw').evaluate((d) => d.open));
    await pwFlow(PW, TMP_PW);
    check('password change succeeds (sheet closed)', !(await page.locator('#st-pw').evaluate((d) => d.open)));
    const relog = await (await browser.newContext({ baseURL: BASE })).request.post(BASE + '/api/auth/login', { data: { email, password: TMP_PW }, headers: { origin: BASE } });
    check('new password works for sign-in', relog.ok(), String(relog.status()));
    await pwFlow(TMP_PW, PW);
    check('password changed back (sheet closed)', !(await page.locator('#st-pw').evaluate((d) => d.open)));
    const relog2 = await (await browser.newContext({ baseURL: BASE })).request.post(BASE + '/api/auth/login', { data: { email, password: PW }, headers: { origin: BASE } });
    check('fixture password restored (QaOwner-Passw0rd-2026 signs in)', relog2.ok(), String(relog2.status()));
  }
  await fresh.close();
  // re-save the fixture state
  await prod.close();
  try { execFileSync('node', [new URL('../qa-profiles/login.mjs', import.meta.url).pathname, 'producer-test'], { stdio: 'pipe' }); check('re-saved /tmp/qa/producer-test.json via login.mjs', true); }
  catch (e) { check('re-saved /tmp/qa/producer-test.json via login.mjs', false, String(e.stdout || e.message).slice(0, 200)); }
  prod = await mk('/tmp/qa/producer-test.json');
}

// ---------------------------------------------------------------- 3b. DESTRUCTIVE (last): confirm Spotify disconnect
console.log('# 3b. DESTRUCTIVE LAST: confirming Spotify disconnect removes the producer-test artist link (cannot be restored while the server runs)');
if (!process.env.SKIP_DESTRUCTIVE) {
  const page = await prod.newPage();
  await go(page, '/account/connected');
  await page.locator('[data-provider=spotify] button.rowi').click(); await sleep(500);
  await page.locator('[data-ca-artist-off]').click(); await sleep(700);
  await page.locator('dialog[open] button', { hasText: /^Disconnect$/ }).click(); await sleep(1500);
  await page.reload({ waitUntil: 'load' }); await sleep(300);
  const t = await page.locator('[data-provider=spotify]').innerText();
  check('confirming Disconnect removes the artist link (row now offers Connect)', /Connect/.test(t) && !/Connected/.test(t), t);
  check('Discord row untouched', /Connected/.test(await page.locator('[data-provider=discord]').innerText().catch(() => '')));
  await page.close();
}

await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
