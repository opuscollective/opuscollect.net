// Opus Insights in a real browser: the chart answers the pointer and keys, metric and range switch without a
// reload, the address follows, and the page survives arriving through the continuous app. LOCAL only.
// usage: node scripts/qa-insights/interact.mjs <base> <admin token> [outdir]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [base, token, out] = process.argv.slice(2);
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const b = await chromium.launch();
for (const [w, h, touch] of [[1440, 900, false], [820, 1180, true], [390, 844, true]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch });
  await ctx.addCookies([{ name: 'opus_session', value: token, url: base }, { name: 'opus_in', value: '1', url: base }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('opus.theme', 'dark'); } catch {} });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(base + '/account/access?team=0', { waitUntil: 'networkidle' });
  const plot = page.locator('[data-plot]').first();
  await plot.scrollIntoViewIfNeeded();
  const box = await plot.boundingBox();
  ok(w + ' chart drawn', box && box.height > 150 && (await plot.locator('svg path').count()) > 0);
  if (touch) await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5); else await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.waitForTimeout(150);
  const tip = page.locator('.ins-tip').first();
  ok(w + ' tooltip shows', await tip.isVisible(), await tip.innerText().catch(() => ''));
  const tipText = await tip.innerText();
  ok(w + ' tooltip names a day and a number', /\d/.test(tipText) && /(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/.test(tipText), tipText);
  const tb = await tip.boundingBox();
  ok(w + ' tooltip inside the window', tb && tb.x >= 0 && tb.x + tb.width <= w + 1, JSON.stringify(tb));
  if (!touch) { await plot.focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80); ok(w + ' arrow keys move the point', (await tip.innerText()) !== tipText); }
  if (out && w !== 820) await page.screenshot({ path: out + '/tip-' + w + '-dark.png' });
  // metric
  const before = await page.locator('[data-chart-value]').first().innerText().catch(() => '');
  await page.locator('.ins-pills button[data-metric="signups"]').click();
  await page.waitForFunction(() => new URL(location.href).searchParams.get('metric') === 'signups', null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(900);
  ok(w + ' metric in the address', page.url().includes('metric=signups'), page.url());
  ok(w + ' metric pill pressed', (await page.locator('.ins-pills button[data-metric="signups"]').getAttribute('aria-pressed')) === 'true');
  ok(w + ' bars drawn for a period metric', (await plot.locator('svg rect').count()) >= 20, String(await plot.locator('svg rect').count()));
  // range
  await page.locator('a[data-range="7d"]').click();
  await page.waitForTimeout(1200);
  ok(w + ' range in the address', page.url().includes('range=7d'), page.url());
  ok(w + ' range marked', (await page.locator('a[data-range="7d"]').getAttribute('aria-current')) === 'true');
  const table = await page.locator('.ins-chart table tbody tr').count().catch(() => 0);
  ok(w + ' seven days for screen readers', table === 7, String(table));
  // reload keeps the same view
  await page.reload({ waitUntil: 'networkidle' });
  ok(w + ' reload keeps metric and range', (await page.locator('.ins-pills button[data-metric="signups"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('a[data-range="7d"]').getAttribute('aria-current')) === 'true');
  // custom range
  await page.locator('[data-custom-toggle]').click();
  ok(w + ' custom form opens', await page.locator('[data-custom]').isVisible());
  // every view, and no sideways scroll
  for (const v of ['growth', 'engagement', 'retention', 'audience', 'health']) {
    await page.locator('.ins-nav a', { hasText: new RegExp('^' + v[0].toUpperCase() + v.slice(1)) }).click();
    await page.waitForTimeout(900);
    ok(w + ' ' + v + ' opens', page.url().includes('v=' + v) && (await page.locator('.ins-nav a[aria-current="page"]').innerText()).toLowerCase().startsWith(v), page.url());
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(w + ' ' + v + ' no sideways scroll', over <= 0, String(over));
    const small = await page.evaluate(() => [...document.querySelectorAll('.ins *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 12 && true && !e.closest('svg')).length);
    ok(w + ' ' + v + ' nothing under 12px', small === 0, String(small));
  }
  await page.locator('a[href="/account/access/manage"]').click();
  await page.waitForTimeout(900);
  ok(w + ' Manage opens', page.url().endsWith('/account/access/manage') && (await page.locator('#members').count()) === 1);
  await page.goBack(); await page.waitForTimeout(900);
  ok(w + ' Back returns to Insights', page.url().includes('/account/access?'));
  // arriving through Settings (the continuous app)
  await page.goto(base + '/account', { waitUntil: 'networkidle' });
  await page.locator('a[href="/account/access"]').first().click();
  await page.waitForTimeout(1500);
  ok(w + ' from Settings the chart is drawn', (await page.locator('[data-plot] svg path').count()) > 0);
  ok(w + ' no script errors', errs.length === 0, errs.slice(0, 4).join(' | '));
  await ctx.close();
}
await b.close();
console.log('pass', pass, 'fail', fail);
process.exit(fail ? 1 : 0);
