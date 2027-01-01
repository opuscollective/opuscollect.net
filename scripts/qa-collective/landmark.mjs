/** The landmark in a browser. LOCAL ONLY: node scripts/qa-collective/landmark.mjs <storage-state.json> (server on 8787, fixtures seeded). */
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../qa-profiles/login.mjs', import.meta.url))('playwright');
const B = 'http://localhost:8787', state = process.argv[2];
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0; const ok = (c, w) => { if (c) pass++; else { fail++; console.log('FAIL', w); } };
const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, storageState: state, ...o }); const p = await c.newPage(); p.on('pageerror', (e) => ok(false, 'page error ' + e.message)); return p; };
const shown = (p) => p.evaluate(() => { const c = document.querySelector('.lm__card'); return !!c && !c.hidden; });
const spot = (p) => p.evaluate(() => { const r = document.querySelector('.lm').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; });
const hit = (a, c) => a && c && a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height;

await Promise.all([(async () => {
  const p = await open(); await p.goto(B + '/world/birmingham'); await p.waitForSelector('.lm[data-level="city"] .lm__m'); await p.waitForTimeout(3500);
  ok(!hit(await p.locator('.lm__m').boundingBox(), await p.locator('.wm-city').boundingBox()), 'clear of the city card');
  ok(!(await p.locator('.world').innerText()).match(/Welcome back|Groups/), 'no greeting, no Groups');
  const at = await spot(p);
  await p.click('.lm__m'); ok(await shown(p), 'opens'); await p.waitForTimeout(500);
  ok(!(await p.locator('.wm-city').isVisible()), 'the city card steps aside');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400); ok(!(await shown(p)) && await p.evaluate(() => document.activeElement.className === 'lm__m'), 'Escape closes, focus returns');
  ok(await p.locator('.wm-city').isVisible(), 'the city card is back');
  await p.keyboard.press('Enter'); await p.waitForTimeout(500); ok(await p.evaluate(() => document.activeElement.classList.contains('lm__go')), 'a key goes to the button');
  await p.evaluate(() => { window.__mark = 1; }); await p.click('.lm__go'); await p.waitForURL('**/collective'); await p.waitForTimeout(900);
  if (process.env.V) console.log(await p.evaluate(() => [window.__mark, !!document.querySelector('.lm'), location.pathname]));
  ok(await p.evaluate(() => window.__mark === 1 && !document.querySelector('.lm')), 'the page arrives without a reload, the map is let go');
  await p.goBack(); await p.waitForSelector('.lm[data-level="city"] .lm__m'); await p.waitForTimeout(2500);
  const back = await spot(p); ok(Math.hypot(back[0] - at[0], back[1] - at[1]) < 3, 'Back: the same view ' + at + ' / ' + back); ok(await shown(p), 'Back: the card is open again');
  await p.mouse.move(1100, 800); await p.mouse.down(); await p.mouse.move(1100, 60, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
  await p.mouse.move(1100, 800); await p.mouse.down(); await p.mouse.move(1100, 60, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(1500);
  ok(!(await shown(p)) && await p.evaluate(() => !document.querySelector('.world').hasAttribute('data-landmark')), 'panned away, it closes');
  await p.close();
})(), (async () => {
  const p = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }); await p.goto(B + '/world/birmingham'); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone: no sideways scroll');
  await p.locator('button[data-view="map"]:visible, [data-view-btn="map"]:visible').first().click(); await p.waitForSelector('.lm[data-level="city"] .lm__m'); await p.waitForTimeout(3000);
  const m = await p.locator('.lm__m').boundingBox(), n = await p.locator('.lm__name').boundingBox();
  for (const s of ['.wm-city', '.maplibregl-ctrl-group', '.wcar', '.wm-place span']) { const r = await p.locator(s).first().boundingBox().catch(() => null); ok(!hit(m, r) && !hit(n, r), 'phone: clear of ' + s + ' ' + JSON.stringify([m, n, r])); }
  await p.locator('.lm__m').tap(); await p.waitForTimeout(400); const c = await p.locator('.lm__in').boundingBox();
  ok(c.x >= 0 && c.x + c.width <= 390 && c.y > 50 && c.y + c.height < 620, 'phone: the card fits above the sheet ' + JSON.stringify(c));
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.lm__air')).animationName === 'none'), 'reduced motion: still');
  await p.locator('.lm__go').tap(); await p.waitForURL('**/collective'); await p.waitForTimeout(700); await p.goBack(); await p.waitForTimeout(3500);
  ok(await p.evaluate(() => document.querySelector('.world').dataset.view === 'map') && await shown(p), 'phone: Back returns to the map, card open');
  await p.close();
})(), (async () => {
  const p = await open(); await p.goto(B + '/world/birmingham'); await p.waitForTimeout(2500); const box = p.locator('.world [data-search] input').first();
  await box.fill('opus collective'); await p.waitForTimeout(900); ok(await p.locator('[data-collective-row]').isVisible(), 'search finds it'); ok(!(await p.locator('.world').innerText()).includes('Nothing in World matches'), 'and does not say nothing matches');
  await box.fill('producer'); await p.waitForTimeout(700); ok(!(await p.locator('[data-collective-row]').isVisible()), 'not for other words');
  await p.close();
})()]);
await b.close(); console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
