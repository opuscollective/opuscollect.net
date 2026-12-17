import { createRequire } from 'module';
const require = createRequire('/home/user/opuscollect.net/scripts/qa-profiles/login.mjs');
const { chromium, devices } = require('playwright');
const B = 'http://localhost:4321';
const browser = await chromium.launch();
let fails = 0;
const t = (ok, name, extra = '') => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const mk = async (opts) => { const ctx = await browser.newContext({ storageState: '' + (process.env.STATE || '/tmp/qa/owner.json') + '', ...opts }); const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); }); return { ctx, page, errs }; };
const st = (page) => page.evaluate(() => ({ mark: window.__mark, path: location.pathname + location.search, y: Math.round(scrollY), cur: [...document.querySelectorAll('[data-rail] [aria-current]')].filter(a => a.offsetWidth).map(a => a.getAttribute('href')).join(','), count: __soft.count, title: document.title }));

// ---------- desktop
{
  const { ctx, page, errs } = await mk({ viewport: { width: 1440, height: 900 } });
  await page.goto(B + '/account/world', { waitUntil: 'load' }); await page.waitForTimeout(800);
  await page.evaluate(() => { window.__mark = 1; });
  const rail = (href) => page.locator('[data-rail] a.rail__i[href="' + href + '"]').first();
  for (const href of ['/discover', '/sounds', '/account/world', '/discover', '/account/world']) {
    await rail(href).click(); await page.waitForTimeout(900);
    const s = await st(page); t(s.mark === 1 && s.path === href && s.cur.includes(href), 'rail -> ' + href, JSON.stringify(s));
  }
  // Home tabs after two revisits: one press, one change
  const tabs = page.locator('#main [role=tab]');
  const n = await tabs.count();
  if (n > 1) { await tabs.nth(1).click(); await page.waitForTimeout(300); t(await tabs.nth(1).getAttribute('aria-selected') === 'true' && await tabs.nth(0).getAttribute('aria-selected') === 'false', 'Home: second Jump back in tab selects'); const vis = await page.evaluate(() => [...document.querySelectorAll('#main [role=tabpanel]')].filter(p => p.offsetHeight > 0).length); t(vis === 1, 'Home: one panel shown', String(vis)); } else console.log('note Home has ' + n + ' tabs');
  // Discover: sheet opens once, closes; scroll kept on Back
  await rail('/discover').click(); await page.waitForTimeout(900);
  const tune = page.locator('[data-sheet-open="dv-interests"]').first();
  if (await tune.count()) { await tune.click(); await page.waitForTimeout(400); t(await page.evaluate(() => document.querySelectorAll('dialog[open]').length) === 1, 'Discover: interests sheet opens'); await page.keyboard.press('Escape'); await page.waitForTimeout(500); t(await page.evaluate(() => document.querySelectorAll('dialog[open]').length) === 0 && !(await page.evaluate(() => document.documentElement.classList.contains('scroll-locked'))), 'Discover: sheet closes, scroll free'); const s = await st(page); t(s.path === '/discover', 'Discover: still on Discover after sheet', s.path); }
  await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(150);
  const y0 = (await st(page)).y;
  await rail('/sounds').click(); await page.waitForTimeout(900);
  t((await st(page)).y === 0, 'new place starts at the top');
  // Sounds tab link
  const lib = page.locator('a[data-nav][href="/sounds?tab=library"]').first();
  if (await lib.count()) { await lib.click(); await page.waitForTimeout(1000); const s = await st(page); const sk = await page.evaluate(() => { const v = document.querySelector('[data-view]'), k = document.querySelector('[data-skel]'); return [v?.hidden, k?.hidden]; }); t(s.mark === 1 && s.path === '/sounds?tab=library' && sk[0] === false && sk[1] === true, 'Sounds: Your library without reload', JSON.stringify(s) + JSON.stringify(sk)); await page.goBack(); await page.waitForTimeout(900); t((await st(page)).path === '/sounds', 'Back to Sounds explore'); }
  await page.goBack(); await page.waitForTimeout(1000);
  let s = await st(page); t(s.mark === 1 && s.path === '/discover' && Math.abs(s.y - y0) < 40, 'Back to Discover, scroll kept', JSON.stringify(s) + ' want ' + y0);
  await page.goForward(); await page.waitForTimeout(900); s = await st(page); t(s.mark === 1 && s.path === '/sounds', 'Forward to Sounds', s.path);
  // More menu
  await page.locator('[data-rail-more]').click(); await page.waitForTimeout(200);
  t(await page.evaluate(() => !document.querySelector('[data-rail-menu]').hidden), 'More opens after changes');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  t(await page.evaluate(() => document.querySelector('[data-rail-menu]').hidden), 'More closes');
  // Settings from More
  await page.locator('[data-rail-more]').click(); await page.locator('[data-rail-menu] a[href="/account"]').first().click(); await page.waitForTimeout(900);
  s = await st(page); t(s.mark === 1 && s.path === '/account', 'Settings from More, no reload', JSON.stringify(s));
  t(await page.evaluate(() => document.querySelector('[data-rail-menu]').hidden), 'More put away after choosing');
  // profile via the member row
  await page.locator('[data-rail] a.rail__me').first().click(); await page.waitForTimeout(1400);
  s = await st(page); t(s.path.startsWith('/bogo'), 'profile from the rail', JSON.stringify(s));
  // Messages opens and closes
  await page.locator('[data-rail] [data-open-messages]').first().click(); await page.waitForTimeout(700);
  t(await page.evaluate(() => document.documentElement.classList.contains('om-open')), 'Messages opens');
  await rail('/account/world').click(); await page.waitForTimeout(1200);
  s = await st(page); t(s.path === '/account/world' && !(await page.evaluate(() => document.documentElement.classList.contains('om-open'))), 'Home from open Messages', JSON.stringify(s));
  // World and Sessions, without a reload, there and back
  await rail('/world').click(); await page.waitForTimeout(2500);
  s = await st(page); t(s.mark === 1 && s.path.startsWith('/world') && s.cur === '/world', 'World without a reload', JSON.stringify(s));
  t(await page.evaluate(() => !!document.querySelector('[data-world] canvas')), 'World: the map is drawn');
  await page.locator('[data-rail] [data-rail-sessions]').first().click(); await page.waitForTimeout(900);
  s = await st(page); t(s.mark === 1 && await page.evaluate(() => document.querySelector('[data-world]').hasAttribute('data-sessions')) && s.cur.includes('show=sessions'), 'Sessions opens inside World', JSON.stringify(s));
  await rail('/world').click(); await page.waitForTimeout(900);
  s = await st(page); t(await page.evaluate(() => !document.querySelector('[data-world]').hasAttribute('data-sessions')) && s.cur === '/world', 'World again from Sessions', JSON.stringify(s));
  await rail('/account/world').click(); await page.waitForTimeout(1200);
  s = await st(page); t(s.mark === 1 && s.path === '/account/world' && await page.evaluate(() => document.querySelectorAll('canvas.maplibregl-canvas').length === 0), 'Home from World, map given back', JSON.stringify(s));
  await page.locator('[data-rail] [data-rail-sessions]').first().click(); await page.waitForTimeout(2500);
  s = await st(page); t(s.mark === 1 && s.path === '/world?show=sessions' && await page.evaluate(() => document.querySelector('[data-world]')?.hasAttribute('data-sessions')), 'Sessions straight from Home', JSON.stringify(s));
  await page.goBack(); await page.waitForTimeout(1300);
  s = await st(page); t(s.mark === 1 && s.path === '/account/world' && !!(await page.evaluate(() => document.querySelector('#main [role=tab], #main h1'))), 'Back from Sessions shows Home', JSON.stringify(s));
  await page.goForward(); await page.waitForTimeout(2500);
  s = await st(page); t(s.mark === 1 && s.path.startsWith('/world'), 'Forward returns to World', JSON.stringify(s));
  // a profile card in World: Back closes the card, not the page
  const tile = page.locator('[data-world] .wt--person, [data-world] .ptr').first();
  if (await tile.count()) {
    await tile.click().catch(() => {}); await page.waitForTimeout(1200);
    const open = await page.evaluate(() => !!document.querySelector('.world__preview.is-open, [data-preview].is-open'));
    if (open) { await page.goBack(); await page.waitForTimeout(900); s = await st(page); t(s.mark === 1 && s.path.startsWith('/world') && await page.evaluate(() => !document.querySelector('.world__preview.is-open, [data-preview].is-open') && !!document.querySelector('[data-world]')), 'Back closes the World card only', JSON.stringify(s)); } else console.log('note no card opened');
  }
  const noise = (e) => /ERR_TUNNEL|Failed to load resource|openfreemap|AJAXError|tiles|sprite|glyph/i.test(e);
  errs.splice(0, errs.length, ...errs.filter((e) => !noise(e)));
  t(errs.length === 0, 'desktop: no errors', errs.slice(0, 5).join(' | '));
  await ctx.close();
}
// ---------- phone
{
  const { ctx, page, errs } = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.goto(B + '/account/world', { waitUntil: 'load' }); await page.waitForTimeout(800);
  await page.evaluate(() => { window.__mark = 1; });
  const tab = (href) => page.locator('[data-rail] a.rail__i[href="' + href + '"]:visible').first();
  for (const href of ['/discover', '/sounds', '/account/world']) { await tab(href).tap(); await page.waitForTimeout(900); const s = await st(page); t(s.mark === 1 && s.path === href && s.cur.includes(href), 'tab -> ' + href, JSON.stringify(s)); }
  const top = () => page.evaluate(() => ({ menu: !document.querySelector('[data-drawer-open]').hidden, back: !document.querySelector('[data-mtop-back]').hidden, brand: !document.querySelector('.mtop__brand').hidden, title: document.querySelector('[data-mtop-title]').hidden ? null : document.querySelector('[data-mtop-title]').textContent }));
  let tp = await top(); t(tp.menu && !tp.back && tp.brand, 'Home bar: menu and wordmark', JSON.stringify(tp));
  await tab('/discover').tap(); await page.waitForTimeout(900); tp = await top(); t(tp.menu && !tp.back && !tp.brand && tp.title === 'Discover', 'Discover bar: menu and title', JSON.stringify(tp));
  // drawer -> Settings
  await page.locator('[data-drawer-open]').tap(); await page.waitForTimeout(500);
  t(await page.evaluate(() => !document.querySelector('[data-drawer]').hidden), 'drawer opens');
  await page.locator('.mdr__nav a[href="/account"]').first().tap(); await page.waitForTimeout(1300);
  let s = await st(page); tp = await top();
  t(s.mark === 1 && s.path === '/account' && await page.evaluate(() => document.querySelector('[data-drawer]').hidden && !document.documentElement.classList.contains('mdr-open') && !document.documentElement.classList.contains('scroll-locked') && !document.getElementById('main').hasAttribute('inert')), 'drawer -> Settings without reload, drawer away', JSON.stringify(s));
  t(!tp.menu && tp.back, 'Settings bar: Back', JSON.stringify(tp));
  await page.locator('[data-mtop-back]').tap(); await page.waitForTimeout(1200);
  s = await st(page); t(s.mark === 1 && s.path === '/discover' && await page.evaluate(() => document.querySelector('[data-drawer]').hidden), 'Back returns to Discover, not to an open drawer', JSON.stringify(s));
  // drawer again after changes, close by scrim/back
  await page.locator('[data-drawer-open]').tap(); await page.waitForTimeout(500);
  await page.goBack(); await page.waitForTimeout(700);
  s = await st(page); t(s.path === '/discover' && await page.evaluate(() => document.querySelector('[data-drawer]').hidden || !document.querySelector('[data-drawer]').classList.contains('is-open')), 'Back closes the drawer only', JSON.stringify(s));
  // bell goes Home to For you
  await page.locator('[data-mtop-bell]').tap(); await page.waitForTimeout(1200);
  s = await st(page); t(s.mark === 1 && s.path === '/account/world', 'bell -> Home without reload', JSON.stringify(s));
  t(errs.length === 0, 'phone: no errors', errs.slice(0, 5).join(' | '));
  await ctx.close();
}
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
