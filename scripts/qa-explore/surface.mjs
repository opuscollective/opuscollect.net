/**
 * Explore's directions D, E and F in a browser (local only, example data): play in place, open a piece and come Back,
 * the categories, the More menu, search and return, and no sideways overflow at five widths and three states.
 * Needs a build and a local `wrangler dev`:  node scripts/qa-explore/surface.mjs
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:4321';
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Local only.');
const browser = await chromium.launch();
let ok = 0, bad = 0;
const is = (name, pass, extra = '') => { if (pass) ok++; else { bad++; console.log('FAIL', name, extra); } };
const url = (x, more = '') => `${BASE}/lab/explore?x=${x}${more}`;
const open = async (width, height) => {
  const phone = width < 500, context = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone }), page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { context, page, errors };
};

await Promise.all([320, 390, 820, 1440, 1920].map(async (width) => {
  const { context, page, errors } = await open(width, 900);
  for (const x of ['d', 'e', 'f']) for (const more of ['', '&s=still', '&s=early', '&t=light']) {
    await page.goto(url(x, more)); await page.waitForTimeout(350);
    for (let i = 0; i < 6; i++) { await page.evaluate(() => scrollBy(0, 900)); await page.waitForTimeout(60); }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    is(`${x}${more} at ${width} stays inside the screen`, over <= 0, over);
    const soft = await page.evaluate(() => [...document.querySelectorAll('.xp .xs-p img')].filter((i) => i.naturalWidth && i.offsetWidth > i.naturalWidth).length);
    is(`${x}${more} at ${width} draws no picture past its own pixels`, soft === 0, soft);
    if (more === '&s=still') is(`${x} at ${width} has no Session or release when there is none`, await page.evaluate(() => !/Ask to join|Out now/.test(document.querySelector('.xp').innerText)));
  }
  is(`no errors at ${width}`, !errors.length, errors.join(' | ')); await context.close();
}));

await Promise.all([[1440, 900], [390, 844]].flatMap((v) => ['d', 'e', 'f'].map((x) => [...v, x])).map(async ([width, height, x]) => {
  const { context, page, errors } = await open(width, height), at = `${x} at ${width}:`, y = () => page.evaluate(() => scrollY);
  await page.goto(url(x)); await page.waitForTimeout(700);
  const play = page.locator('.xp button[aria-label^="Play"]').first();
  await play.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
  const before = await y(); await play.click(); await page.waitForTimeout(1300);
  is(at + ' plays in place', await page.evaluate(() => window.opusPlayer.state().playing) && Math.abs(await y() - before) < 3);

  await page.evaluate(() => [...document.querySelectorAll('.xs-open')].find((a) => { const r = a.getBoundingClientRect(); return r.top > 150 && r.bottom < innerHeight - 90; })?.setAttribute('data-check', ''));
  const from = await y(); await page.locator('[data-check]').click({ position: { x: 12, y: 12 } }); await page.waitForTimeout(600);
  is(at + ' a piece opens over the page', await page.locator('dialog[data-xpiece][open]').count() === 1);
  await page.goBack(); await page.waitForTimeout(500);
  is(at + ' Back closes it at the same place', await page.locator('dialog[data-xpiece][open]').count() === 0 && Math.abs(await y() - from) < 3);

  for (const name of x === 'e' ? ['Photography'] : ['People', 'Visual', 'Sound', 'Words']) {
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(250);
    await page.locator('.xs-bar button', { hasText: name }).first().click(); await page.waitForTimeout(400);
    is(`${at} ${name} has people in it`, await page.evaluate(() => [...document.querySelectorAll('.xs-by, .xn-who')].some((e) => e.offsetParent)));
  }
  if (x !== 'e') {
    const more = page.locator('[data-more]'); await more.click(); await page.waitForTimeout(250);
    const menu = await page.locator('[data-moremenu]').boundingBox(), button = await more.boundingBox();
    is(at + ' More opens beside its button, on the screen', menu && menu.x >= 0 && menu.x + menu.width <= width && Math.abs(menu.x + menu.width / 2 - button.x - button.width / 2) < 140);
  }

  await page.goto(url(x)); await page.waitForTimeout(600);
  await page.evaluate(() => scrollTo(0, 700)); await page.waitForTimeout(300); await page.evaluate(() => scrollBy(0, -120)); await page.waitForTimeout(400);
  const place = await y(); await page.locator('.xp__field input').click(); await page.keyboard.type('photographer atlanta'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  is(at + ' search finds a photographer in Atlanta', (await page.locator('.xp').innerText()).includes('June Okafor'));
  await page.goBack(); await page.waitForTimeout(600);
  is(at + ' Back from search is the same place', Math.abs(await y() - place) < 10, `${place} ${await y()}`);
  is(at + ' no errors', !errors.length, errors.join(' | ')); await context.close();
}));
console.log(ok, 'ok', bad, 'failed'); await browser.close(); process.exit(bad ? 1 : 0);
