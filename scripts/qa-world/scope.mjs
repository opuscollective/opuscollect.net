// World's scope in a browser: global by default, local by choice. Against a local build (`wrangler dev`), signed in.
//   STATE=<playwright storage state> node scripts/qa-world/scope.mjs
// Uses the preview-only example people (?people=50), so it needs no fixtures. Chromium only.
import { createRequire } from 'node:module';
const { chromium } = createRequire('/')('playwright');
const BASE = process.env.BASE || 'http://localhost:8787', STATE = process.env.STATE;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0, n = 0; const ok = (name, v, more = '') => { n++; if (!v) { bad++; console.log('FAIL', name, more); } };
const open = async (path, w = 1440, h = 900) => {
  const c = await b.newContext({ storageState: STATE, viewport: { width: w, height: h }, hasTouch: w < 1000, isMobile: w < 1000 });
  const p = await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  p.geo = 0; await p.exposeFunction('__geo', () => { p.geo++; });
  await p.addInitScript(() => { navigator.geolocation.getCurrentPosition = () => window.__geo(); });
  await p.goto(BASE + path); await p.waitForSelector('[data-world][data-loaded]'); await p.waitForTimeout(2500); return p;
};
const name = (p) => p.locator('[data-scope-name]').textContent(), ids = (p) => p.evaluate(() => [...document.querySelectorAll('.wg [data-id], .wp__results [data-id]')].map((e) => e.dataset.id));
const setDefault = (p, v) => p.evaluate((x) => fetch('/api/world-default', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) }).then((r) => r.status), v);

let p = await open('/world?people=50');
ok('opens worldwide', (await name(p)) === 'World'); ok('never asks for a location', p.geo === 0);
ok('Recently Joined leads', (await p.locator('.wg__shead h3').first().textContent()).includes('Recently Joined'));
let l = await ids(p); ok('nobody twice', new Set(l).size === l.length, l.length);
ok('no groups, no cities tab', (await p.locator('[data-kinds]').innerText()).replace(/\s+/g, ' ').trim() === 'All People Studios');
// Hover never moves the map
const cam = () => p.evaluate(() => [...document.querySelectorAll('.wm--g')].map((e) => e.style.transform).join());
await p.mouse.move(1100, 450); await p.waitForTimeout(1200); let a = await cam();
await p.locator('.wg [data-id]').nth(1).hover(); await p.waitForTimeout(700); ok('hover leaves the map alone', a === (await cam()));
// A city from search, then back
await p.fill('#w-q', 'Atlanta'); await p.waitForTimeout(700);
ok('a city is called a city', /Atlanta/.test(await p.locator('[data-suggest]').innerText()), await p.locator('[data-suggest]').innerText());
await p.locator('[data-suggest] li', { hasText: 'Atlanta' }).first().click(); await p.waitForTimeout(3200);
ok('a city opens', (await name(p)) === 'Atlanta'); ok('its address is its own', /\/world\/atlanta|city=/.test(p.url()), p.url());
ok('Rest of World is there', (await p.locator('.wg__shead h3').last().textContent()).includes('Rest of World'));
l = await ids(p); ok('nobody twice in a city', new Set(l).size === l.length);
// Search in a city says there is more elsewhere
await p.fill('#w-q', 'producer'); await p.locator('#w-q').blur(); await p.waitForTimeout(600);
const wide = p.locator('[data-to-world]:visible, .wp__empty button:visible').filter({ hasText: 'worldwide' }); ok('search offers the whole world', await wide.count() > 0);
if (await wide.count()) { await wide.first().click(); await p.waitForTimeout(1800); ok('same words, everywhere', (await name(p)) === 'World' && (await p.inputValue('#w-q')) === 'producer'); }
ok('the way back to the city', (await p.locator('[data-to-before]').innerText()).includes('Atlanta'));
await p.fill('#w-q', ''); await p.waitForTimeout(500); await p.locator('[data-to-before]').click(); await p.waitForTimeout(2600); ok('back to the city', (await name(p)) === 'Atlanta');
await p.locator('.wg__go[data-to-world]').click(); await p.waitForTimeout(2200); ok('Rest of World returns', (await name(p)) === 'World');
ok('and the panel is at its top', await p.evaluate(() => document.querySelector('.world__panel').scrollTop === 0));
// Panning never replaces the panel
const before = (await ids(p)).join(); await p.mouse.move(1080, 450); for (let i = 0; i < 9; i++) { await p.mouse.wheel(0, -400); await p.waitForTimeout(150); } await p.waitForTimeout(2500);
ok('moving the map keeps the list', before === (await ids(p)).join());
ok('Search this area is offered', await p.locator('[data-area]').isVisible());
if (await p.locator('[data-area]').isVisible()) { await p.locator('[data-area]').click(); await p.waitForTimeout(600); ok('this area', (await name(p)) === 'This area'); await p.locator('[data-scope-up]').click(); await p.waitForTimeout(1500); ok('and out again', (await name(p)) === 'World'); }
// A person, and back to the same place
await p.locator('.wg [data-id]').nth(2).click(); await p.waitForTimeout(1500); ok('a preview opens', await p.locator('.pvw__body').isVisible()); await p.keyboard.press('Escape'); await p.waitForTimeout(600); ok('still World', (await name(p)) === 'World');
ok('no errors', !p.errs.length, p.errs.join()); await p.context().close();

// The default: explicit, private, and Back never overrides where you were
p = await open('/world');
ok('no default, Worldwide', (await name(p)) === 'World', await name(p));
ok('saves', (await setDefault(p, { mode: 'city', city: { name: 'Lagos', lat: 6.5244, lng: 3.3792 } })) === 200);
await p.goto(BASE + '/world'); await p.waitForSelector('[data-world][data-loaded]'); await p.waitForTimeout(1500); ok('opens on the chosen city', (await name(p)) === 'Lagos', await name(p));
await p.locator('[data-scope-up]').click(); await p.waitForTimeout(1500); ok('Worldwide is one press away', (await name(p)) === 'World');
await p.locator('[data-scope-menu] summary').click(); await p.locator('[data-open-on="world"]').click(); await p.waitForTimeout(700);
await p.goto(BASE + '/world'); await p.waitForSelector('[data-world][data-loaded]'); await p.waitForTimeout(1000); ok('and can be the default again', (await name(p)) === 'World');
ok('still no location asked', p.geo === 0); ok('no errors 2', !p.errs.length, p.errs.join()); await p.context().close();

// Every size: no sideways or document scrolling, search in reach
for (const [w, h] of [[390, 844], [320, 640], [820, 1180], [1024, 640], [1280, 620], [2560, 1200]]) for (const path of ['/world?people=50', '/world/atlanta?people=50', '/world/nashville?people=50', '/world?people=many']) {
  p = await open(path, w, h);
  const m = await p.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight, q: (() => { const r = document.querySelector('[data-search]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })(), cut: [...document.querySelectorAll('.wsc__name,.wsc__line')].some((e) => e.offsetWidth && e.getBoundingClientRect().right > innerWidth), dup: (() => { const i = [...document.querySelectorAll('.wg [data-id]')].map((e) => e.dataset.id); return i.length - new Set(i).size; })() }));
  ok(`${w}x${h} ${path}`, m.x <= 0 && (w < 861 || m.y <= 0) && m.q && !m.cut && !m.dup && !p.errs.length, JSON.stringify(m) + p.errs); await p.context().close();
}

// Phones: the globe with the directory in a sheet over it, unless the list was chosen last
p = await open('/world?people=50', 390, 844); await p.waitForTimeout(1500);
const cdp = await p.context().newCDPSession(p), at = () => p.evaluate(() => { const e = document.querySelector('[data-panel]'); return e.dataset.sheet; });
const drag = async (x0, y0, x1, y1) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] }); for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 8, y: y0 + (y1 - y0) * i / 8 }] }); await p.waitForTimeout(16); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(700); };
ok('phones open on the globe', (await p.locator('[data-world]').getAttribute('data-view')) === 'map' && (await at()) === 'half', await at());
ok('live Sessions as people', (await p.locator('.wls__c').count()) >= 5 && (await p.locator('.wls__go').first().isVisible()));
const row = await p.evaluate(() => document.querySelector('.wls__l').getBoundingClientRect().top + 40); await drag(330, row, 60, row + 6);
ok('a row is swiped, the sheet stays', (await at()) === 'half' && (await p.evaluate(() => document.querySelector('.wls__l').scrollLeft)) > 100);
await drag(200, 690, 200, 260); ok('pulled up: full', (await at()) === 'full', await at());
const three = await p.evaluate(() => [...document.querySelector('.world .prow').children].filter((e) => e.getBoundingClientRect().right <= innerWidth).length); ok('three whole portraits', three === 3, three);
await drag(200, 250, 200, 500); ok('pulled down from the top of the list: half', (await at()) === 'half', await at());
await drag(200, 395, 200, 720); ok('at rest', (await at()) === 'peek', await at()); ok('the search stays in reach', await p.evaluate(() => { const r = document.querySelector('[data-search]').getBoundingClientRect(), t = document.querySelector('#app-rail').getBoundingClientRect(); return r.bottom <= Math.max(t.top, 700); }));
await p.locator('.vs__b--list').evaluate((e) => e.click()); await p.waitForTimeout(600); await p.reload(); await p.waitForSelector('[data-world][data-loaded]');
ok('the list is remembered', (await p.locator('[data-world]').getAttribute('data-view')) === 'list'); ok('no errors on a phone', !p.errs.length, p.errs.join()); await p.context().close();
await b.close(); console.log(`${n - bad} of ${n} passed`); process.exit(bad ? 1 : 0);
