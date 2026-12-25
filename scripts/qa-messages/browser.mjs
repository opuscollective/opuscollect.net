// Behaviour and layout of Messages and the side bar in a real browser, against a LOCAL build with example conversations.
// BASE=http://localhost:8788 node scripts/qa-messages/browser.mjs        (fixtures: qa-profiles/seed.sh, login.mjs; SHOTS=<folder> to keep pictures)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8788', shots = process.env.SHOTS;
let ok = 0, bad = 0;
const is = (n, v, more) => { if (v) ok++; else { bad++; console.log('FAIL', n, more === undefined ? '' : JSON.stringify(more).slice(0, 260)); } };
const browser = await chromium.launch();
const open = async (w, h, theme = 'light', motion) => {
  const phone = w <= 640, c = await browser.newContext({ storageState: '/tmp/qa/bogo-fixture.json', viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone, reducedMotion: motion ? 'reduce' : 'no-preference' });
  await c.addInitScript((t) => localStorage.setItem('opus.theme', t), theme);
  const p = await c.newPage(); p.on('pageerror', (e) => is(`no page error at ${w}`, false, e.message));
  return p;
};
const railW = (p) => p.evaluate(() => Math.round(document.querySelector('#app-rail').getBoundingClientRect().width));
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const row = (n) => `[data-ms-list] > li:nth-child(${n}) .ms-row`;
const path = (p) => new URL(p.url()).pathname;

const desk = async () => {
  const p = await open(1440, 900);
  await p.goto(base + '/account/world'); await p.waitForTimeout(700); const full = await railW(p);
  is('side bar opens wide', full >= 212 && full <= 264, full);
  await p.evaluate(() => { window.__same = 1; });
  await p.click('#app-rail a[href="/messages"]'); await p.waitForURL('**/messages'); await p.waitForTimeout(700);
  is('Messages opens without a reload', await p.evaluate(() => window.__same === 1));
  const slim = await railW(p); is('the bar steps aside in Messages', slim >= 68 && slim <= 80, slim);
  is('and says where it is', await p.evaluate(() => document.querySelector('#app-rail a[href="/messages"]').getAttribute('aria-current')) === 'page');
  is('nothing of the member’s choice was changed', await p.evaluate(() => localStorage.getItem('opus.rail.state')) !== 'collapsed');
  await p.evaluate(() => window.opusGo('/world')); await p.waitForTimeout(900); is('the mark follows a move made from code', await p.evaluate(() => document.querySelector('#app-rail a[href="/world"]').hasAttribute('aria-current')));
  await p.goBack(); await p.waitForTimeout(700); await p.goBack(); await p.waitForTimeout(700); is('Back returns to Home', path(p) === '/account/world', p.url()); await p.waitForTimeout(600); is('with the bar as it was', await railW(p) === full, await railW(p));
  // the member opens it inside Messages: that is respected there, and after a reload
  await p.goto(base + '/messages'); await p.waitForTimeout(600);
  await p.locator('[data-rail-toggle]').first().click(); await p.waitForTimeout(500); is('opened by hand in Messages', await railW(p) === full, await railW(p));
  await p.reload(); await p.waitForTimeout(500); is('and still open after a refresh', await railW(p) === full, await railW(p));
  await p.locator('[data-rail-toggle]').first().click(); await p.waitForTimeout(500);
  // conversations
  await p.goto(base + '/messages?sample=25'); await p.waitForSelector(row(3));
  await p.click(row(3)); await p.waitForSelector('.ms-m'); const at = path(p); is('a conversation has its own address', /^\/messages\/.+/.test(at), at);
  is('and opens at the end', await p.evaluate(() => { const l = document.querySelector('[data-ms-log]'); return l.scrollHeight - l.scrollTop - l.clientHeight < 60; }));
  await p.fill('[data-ms-input]', 'half a thought'); await p.click(row(4)); await p.waitForTimeout(400);
  is('the next one starts empty', await p.inputValue('[data-ms-input]') === '');
  await p.goBack(); await p.waitForTimeout(500); is('Back returns to the first', path(p) === at, path(p)); is('with its draft', await p.inputValue('[data-ms-input]') === 'half a thought', await p.inputValue('[data-ms-input]'));
  const n = await p.locator('.ms-m').count(); await p.fill('[data-ms-input]', 'Line one'); await p.press('[data-ms-input]', 'Shift+Enter'); await p.keyboard.type('Line two');
  is('Shift+Enter is a new line', (await p.inputValue('[data-ms-input]')).includes('\n')); await p.press('[data-ms-input]', 'Enter'); await p.waitForTimeout(700);
  is('Enter sends once', await p.locator('.ms-m').count() === n + 1, [n, await p.locator('.ms-m').count()]); is('and empties the field', await p.inputValue('[data-ms-input]') === '');
  await p.locator('.ms-m.is-mine .ms-b').last().click({ button: 'right' }); is('a message has a menu', await p.locator('[data-ms-menu]').isVisible());
  await p.keyboard.press('ArrowDown'); is('the menu takes the keyboard', await p.evaluate(() => !!document.activeElement.closest('[data-ms-menu]'))); await p.keyboard.press('Escape'); is('Escape closes it', !(await p.locator('[data-ms-menu]').isVisible()));
  await p.click('[data-ms-tab="unread"]'); await p.waitForTimeout(400); const unread = await p.locator('[data-ms-list] .ms-row').count(); is('Unread narrows', unread > 0 && unread < 12, unread);
  await p.click('[data-ms-tab="requests"]'); await p.waitForTimeout(400); is('Requests holds the requests', await p.locator('[data-ms-list] .ms-row').count() === 2, await p.locator('[data-ms-list] .ms-row').count());
  await p.locator('[data-ms-list] .ms-row').first().click(); await p.waitForTimeout(400); is('a request offers an answer', await p.locator('[data-ms-accept]').isVisible() && await p.locator('[data-ms-decline]').isVisible());
  if (shots) await p.screenshot({ path: shots + '/request.png' });
  await p.click('[data-ms-tab="all"]'); await p.fill('[data-ms-find] input, input[data-ms-find]', 'maya'); await p.waitForTimeout(700); is('search finds a person', /Maya/.test(await p.locator('[data-ms-found]').innerText()));
  await p.fill('[data-ms-find] input, input[data-ms-find]', 'zzzz'); await p.waitForTimeout(700); is('and says so when nobody fits', (await p.locator('[data-ms-found]').innerText()).length > 5);
  if (shots) await p.screenshot({ path: shots + '/nofind.png' });
  // no way in to someone else's
  const r = await p.goto(base + '/messages/not-mine'); is('an unknown conversation is a 404', r.status() === 404, r.status());
  await p.context().close();
};
const world = async () => {
  const p = await open(1440, 900); await p.goto(base + '/world'); await p.waitForTimeout(900); is('the bar steps aside in World', await railW(p) <= 80, await railW(p));
  await p.goto(base + '/account'); await p.waitForTimeout(500); is('and is back in Settings', await railW(p) >= 212); await p.context().close();
  const q = await open(1440, 900, 'dark', true); await q.goto(base + '/account/world'); await q.waitForTimeout(400);
  await q.locator('[data-rail-toggle]').first().click(); await q.waitForTimeout(400); await q.goto(base + '/account'); is('a closed bar stays closed', await railW(q) <= 80);
  await q.locator('[data-rail-more]').first().click(); await q.waitForTimeout(400); if (shots) await q.screenshot({ path: shots + '/more.png' }); await q.context().close();
};
const phone = async () => {
  const p = await open(390, 844); await p.goto(base + '/account/world'); await p.waitForTimeout(700); await p.locator('.mtop a[href="/messages"], [data-mtop] a[href="/messages"]').first().click(); await p.waitForURL('**/messages'); await p.waitForTimeout(600);
  is('phone: Messages opens from the top bar', path(p) === '/messages'); await p.click('[data-ms-out]'); await p.waitForTimeout(800); is('phone: Back leaves to where I was', path(p) === '/account/world', p.url());
  await p.goto(base + '/messages?sample=25'); await p.waitForSelector(row(3)); await p.evaluate(() => { document.querySelector('[data-ms-scroll]').scrollTop = 200; }); await p.waitForTimeout(100);
  await p.locator(row(5)).click(); await p.waitForSelector('.ms-m'); await p.waitForTimeout(400); is('phone: the conversation is the whole screen', !(await p.locator('#app-rail').isVisible()));
  is('phone: fields are 16px', await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-ms-input]')).fontSize) >= 16));
  await p.locator('.ms button[aria-label^="Back"]:visible').first().click(); await p.waitForTimeout(600); is('phone: Back returns to the list', path(p) === '/messages' && await p.locator('#app-rail').isVisible(), p.url());
  is('phone: at the same place', await p.evaluate(() => Math.abs(document.querySelector('[data-ms-scroll]').scrollTop - 200) < 40), await p.evaluate(() => document.querySelector('[data-ms-scroll]').scrollTop));
  await p.context().close();
};
const size = async ([w, h]) => {
  for (const theme of ['light', 'dark']) {
    const p = await open(w, h, theme); await p.goto(base + '/messages?sample=200'); await p.waitForSelector(row(3)); is(`${w}: no sideways overflow in the list`, await wide(p) <= 0, await wide(p));
    if (shots) await p.screenshot({ path: `${shots}/${w}-${theme}-list.png` });
    await p.click(row(3)); await p.waitForSelector('.ms-m'); await p.waitForTimeout(450); is(`${w}: nor in a conversation`, await wide(p) <= 0, await wide(p));
    is(`${w}: the composer is in view`, await p.evaluate(() => { const r = document.querySelector('[data-ms-input]').getBoundingClientRect(); return r.bottom <= innerHeight && r.width > 120; }));
    const small = await p.evaluate(() => innerWidth > 640 ? [] : [...document.querySelectorAll('.ms button, .ms a')].filter((e) => { const r = e.getBoundingClientRect(); return e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && r.width && r.right > 0 && r.left < innerWidth && !e.closest('.ms-b, .ms-m, [data-ms-top]') && (r.height < 40 || r.width < 40); }).map((e) => e.getAttribute('aria-label') || e.className));
    is(`${w}: targets are big enough`, !small.length, small);
    if (shots) await p.screenshot({ path: `${shots}/${w}-${theme}-thread.png` }); await p.context().close();
  }
};
const guard = (f) => (...a) => f(...a).catch((e) => is('ran to the end: ' + (f.name || '') + ' ' + a, false, e.message.split('\n').slice(0, 3).join(' ')));
const sizes = [[1280, 800], [1440, 900], [1512, 982], [1728, 1117], [1920, 1080], [320, 640], [375, 812], [390, 844], [430, 932], [768, 1024], [1024, 768]];
await Promise.all([guard(desk)(), guard(world)(), guard(phone)()]);
for (let i = 0; i < sizes.length; i += 4) await Promise.all(sizes.slice(i, i + 4).map(guard(size)));
await browser.close();
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
