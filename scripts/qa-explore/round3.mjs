/**
 * Explore's directions G, H and I in a browser (local only, example data). Needs a build and a local `wrangler dev`:
 *   node scripts/qa-explore/round3.mjs
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:4321';
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Local only.');
const browser = await chromium.launch(); let ok = 0, bad = 0;
const is = (name, pass, extra = '') => { if (pass) ok++; else { bad++; console.log('FAIL', name, extra); } };
const open = async (width, height = 900) => { const phone = width < 500, context = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone }), page = await context.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message)); return { context, page, errors }; };
const go = async (page, q) => { await page.goto(`${BASE}/lab/explore?x=${q}`); await page.waitForTimeout(450); };

await Promise.all([320, 390, 820, 1100, 1440, 1920].map(async (width) => {
  const { context, page, errors } = await open(width);
  for (const x of ['g', 'h', 'i']) for (const more of ['', '&s=plain', '&s=early', '&t=light']) {
    const at = `${x}${more} at ${width}`; await go(page, x + more);
    for (let i = 0; i < 16; i++) { await page.evaluate(() => scrollBy(0, 900)); await page.waitForTimeout(40); } await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const vis = (e) => e.offsetParent !== null, out = { over: document.documentElement.scrollWidth - innerWidth, soft: [], hole: 0, spill: [], small: [], twice: 0 };
      for (const i of document.querySelectorAll('.xp img')) if (vis(i) && i.naturalWidth && i.offsetWidth > i.naturalWidth * 1.02 && i.closest('.ir, .o3')) out.soft.push(i.alt + ' ' + i.offsetWidth + '>' + i.naturalWidth);
      const lat = document.querySelector('[data-lattice]');
      if (lat) { const n = +lat.dataset.n, cells = {}; let rows = 0; for (const e of lat.children) { if (e.hidden || e.dataset.shape === 'line') continue; const s = getComputedStyle(e), c = +s.gridColumnStart, r = +s.gridRowStart, cs = s.gridColumnEnd === '-1' ? n + 1 - c : +s.gridColumnEnd.replace('span ', ''), rs = +s.gridRowEnd.replace('span ', ''); for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) { const k = r + a + ':' + (c + b); if (cells[k]) out.twice++; cells[k] = 1; } rows = Math.max(rows, r + rs - 1); } out.hole = rows * n - Object.keys(cells).length; }
      for (const q of document.querySelectorAll('.x3-said')) if (vis(q) && (q.scrollHeight > q.clientHeight + 2 || q.scrollWidth > q.clientWidth + 2)) out.spill.push(q.textContent.slice(0, 40) + ' ' + q.scrollHeight + '/' + q.clientHeight);
      if (innerWidth < 500) for (const b of document.querySelectorAll('.xp :is(.btn-app:not(.btn-app--sm), .x3-bar button, .x-play, .x-ic, .hx__b, .hl button)')) if (vis(b) && b.offsetHeight && b.offsetHeight < 30) out.small.push(b.textContent + b.offsetHeight);
      return out;
    });
    is(at + ' stays inside the screen', r.over <= 0, r.over); is(at + ' has no hole and no overlap', !r.hole && !r.twice, `${r.hole} ${r.twice}`); is(at + ' shows words whole', !r.spill.length, r.spill.join(' | ')); is(at + ' draws no picture past its own pixels', !r.soft.length, r.soft.slice(0, 4).join(' | ')); is(at + ' has targets a finger can hit', !r.small.length, r.small.join('|'));
    if (more === '&s=plain') is(at + ' has no photograph, release or Session', await page.evaluate(() => !document.querySelector('.x3-t--photo, .x3-t--film, .x3-live, .x3-room, .x3-t--release')));
  }
  is('no errors at ' + width, !errors.length, errors.join(' | ')); await context.close();
}));

await Promise.all([[1440, 900], [390, 844]].flatMap((v) => ['g', 'h', 'i'].map((x) => [...v, x])).map(async ([width, height, x]) => {
  const { context, page, errors } = await open(width, height), at = `${x} at ${width}:`, y = () => page.evaluate(() => scrollY), phone = width < 500;
  await go(page, x); const play = page.locator('.xp [data-xp]').first(); await play.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  const before = await y(); await play.click(); await page.waitForTimeout(1400);
  is(at + ' plays in place', await page.evaluate(() => window.opusPlayer.state().playing) && Math.abs(await y() - before) < 3); is(at + ' shows where it is', await page.evaluate(() => [...document.querySelectorAll('[data-play="playing"]')].some((e) => parseFloat(e.style.getPropertyValue('--f')) > 0)));
  await page.evaluate(() => window.opusPlayer.pause());
  await page.evaluate(() => { const l = [...document.querySelectorAll('[data-xopening] [data-open]')].filter((a) => a.offsetParent && !a.matches('.x3-cap *, .x3-name')); l[Math.min(6, l.length - 1)].setAttribute('data-check', ''); });
  const c = page.locator('[data-check]'); await c.evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 300)); await page.waitForTimeout(400); const from = await y(); await c.click(); await page.waitForTimeout(800);
  const opened = x === 'g' ? 'dialog.gv-box[open] .gv' : x === 'i' ? '.io' : phone ? 'dialog[data-xpiece][open] .o3' : '[data-xaside] .o3';
  is(at + ' a piece opens', await page.locator(opened).count() > 0); is(at + ' with something to do', await page.locator(opened + ' .btn-app').count() > 0);
  if (x === 'g' && !phone) { const a = await page.evaluate(() => document.querySelector('.gv-run').scrollTop); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(900); is(at + ' the arrow goes to the next one', await page.evaluate(() => document.querySelector('.gv-run').scrollTop) > a + 500); }
  if (x === 'h' && !phone) await page.locator('[data-asidex]').click(); else await page.goBack(); await page.waitForTimeout(700);
  is(at + ' and closes at the same place', await page.locator(opened).count() === 0 && Math.abs(await y() - from) < 4, `${from} ${await y()}`);
  if (x === 'i') { await c.click(); await page.waitForTimeout(700); await page.keyboard.press('Escape'); await page.waitForTimeout(500); is(at + ' Escape closes it too', await page.locator('.io').count() === 0); }
  if (x !== 'i') for (const k of x === 'g' ? ['visual', 'sound', 'words', 'people', 'all'] : ['today', 'sounds', 'wanted', 'people', 'you']) { const b = page.locator(`[data-x3bar] [data-k="${k}"]`); if (x === 'g' && phone) { await page.locator('[data-x3bar] [aria-pressed="true"]').click(); } await b.click(); await page.waitForTimeout(250); is(`${at} ${k} has something in it`, await page.locator('[data-xbody] [data-piece], [data-xbody] .hp').count() > 0); }
  await page.evaluate(() => scrollTo(0, 700)); await page.waitForTimeout(250); const was = await y(); await page.locator('[data-xfield]').fill('drums'); await page.waitForTimeout(700); is(at + ' search answers', await page.locator('[data-xresults]:not([hidden]) a').count() > 0);
  if (phone) await page.locator('[data-xcancel]').click(); else { await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.keyboard.press('Escape'); } await page.waitForTimeout(500); is(at + ' and gives the page back where it was', await page.locator('[data-xopening]:not([hidden])').count() === 1 && Math.abs(await y() - was) < 60, `${was} ${await y()}`);
  is(at + ' no errors', !errors.length, errors.join(' | ')); await context.close();
}));
await browser.close(); console.log(`${ok} ok, ${bad} failed`); process.exit(bad ? 1 : 0);
