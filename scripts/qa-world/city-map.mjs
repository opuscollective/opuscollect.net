/**
 * World's city map: no control on top of another at any size or theme, 2D / 3D, no picture provider asked for anything,
 * the people line near the streets, and the way back out. Against a local server only:
 *   BASE=http://localhost:8796 STATE=<signed-in storage state.json> node scripts/qa-world/city-map.mjs
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire('/')('playwright');
const BASE = process.env.BASE ?? 'http://localhost:8796', STATE = process.env.STATE;
const SIZES = [[1440, 900, 'dark'], [1280, 680, 'light'], [1920, 1080, 'light'], [820, 1180, 'dark'], [390, 844, 'light'], [360, 640, 'dark']];
// Everything that floats on the map. The people line and the city's card are content; the rest are controls and credits.
const FLOATING = ['.wm-city', '.wm-dock', '.wsa', '.wtilt', '.maplibregl-ctrl-zoom-in', '.maplibregl-ctrl-zoom-out', '.maplibregl-ctrl-attrib'];

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
});
let bad = 0;
const ok = (name, pass, more = '') => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : more); };

for (const [width, height, theme] of SIZES) {
  const mob = width < 861, at = `${width}x${height} ${theme}:`;
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width, height }, isMobile: mob, hasTouch: mob, ignoreHTTPSErrors: true });
  await ctx.addInitScript(() => localStorage.setItem('opus.motion', 'fluid'));
  const page = await ctx.newPage();
  const errors = [], pictures = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (/\/data\/earth\/|nationalmap|geopf|cyberjapan|elevation-tiles/.test(r.url())) pictures.push(r.url()); });

  /** Pairs that touch, by what is really drawn. */
  const clashes = () => page.evaluate((list) => {
    const boxes = list.flatMap((s) => [...document.querySelectorAll(s)].map((el) => ({ s, r: el.getBoundingClientRect(), el })))
      .filter(({ r, el }) => r.width > 0 && r.height > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    const hit = [];
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) hit.push(a.s + ' on ' + b.s);
    }));
    return { hit, seen: boxes.map((b) => b.s) };
  }, FLOATING);
  const check = async (when) => { const c = await clashes(); ok(`${at} ${when}, nothing overlaps (${c.seen.length} things)`, !c.hit.length, c.hit.join(', ')); return c.seen; };

  await page.goto(BASE + '/world/birmingham?people=50', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.world.is-ready');
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; dispatchEvent(new CustomEvent('opus:theme')); }, theme);
  await page.waitForTimeout(5000);
  ok(`${at} there is no Satellite switch`, (await page.locator('.wsat, .wsat__btn').count()) === 0);
  await check('city');

  const pane = await page.evaluate(() => {
    const m = document.querySelector('.world__map').getBoundingClientRect();
    return { x: m.left + m.width / 2, y: innerWidth < 861 ? m.top + 190 : m.top + m.height * 0.4 };
  });
  if (!mob) {
    await page.mouse.move(pane.x - 120, pane.y + 90);
    await page.mouse.down(); await page.mouse.move(pane.x - 30, pane.y + 150, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(1500);
    ok(`${at} a drag offers Search this area`, (await check('dragged')).includes('.wsa'));
  }
  await page.mouse.move(pane.x, pane.y);
  for (let i = 0; i < 9; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(250); }
  await page.waitForTimeout(2500);
  const seen = await check('streets');
  ok(`${at} near the streets people are one line`, seen.includes('.wm-dock'), seen.join());

  const tilt = page.locator('.wtilt');
  const box = await tilt.boundingBox();
  ok(`${at} 3D is a 44px target`, box && box.width >= 44 && box.height >= 44, JSON.stringify(box));
  await tilt.click(); await page.waitForTimeout(2000);
  ok(`${at} 3D stands up, and offers 2D`, (await tilt.textContent()).trim() === '2D');
  await check('3D');
  await tilt.click(); await page.waitForTimeout(1500);
  ok(`${at} and 2D lies flat again`, (await tilt.textContent()).trim() === '3D');

  ok(`${at} no picture provider was asked for anything`, !pictures.length, pictures.slice(0, 2).join());
  ok(`${at} no errors`, !errors.length, errors.join());
  await ctx.close();
}
await browser.close();
console.log(bad ? bad + ' failed' : 'all pass');
process.exit(bad ? 1 : 0);
