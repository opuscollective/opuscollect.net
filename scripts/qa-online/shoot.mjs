// Run it right after verify.mjs: its people count as online for five minutes only.
// Drives Online in a real browser (LOCAL): the row, the card, the status sheet, Connections, Messages, the arrows.
// Usage: BASE=http://localhost:4321 OUT=/tmp/shots node scripts/qa-online/shoot.mjs   (20 seconds after verify.mjs, whose facts it uses)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:4321', out = process.env.OUT || '/tmp/shots';
const b = await chromium.launch(); let ok = 0, bad = 0;
const is = (n, v) => { if (v) ok++; else { bad++; console.log('FAIL', n); } };
const open = async (w, h, theme, mobile = false, keep = {}) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme, isMobile: mobile, hasTouch: mobile, storageState: '/tmp/qa/bogo-fixture.json' });
  await c.addInitScript(([t, k]) => { if (!sessionStorage.qa) { sessionStorage.qa = 1; localStorage.setItem('opus.theme', t); for (const [a, v] of Object.entries(k)) localStorage.setItem(a, v); } }, [theme, keep]);
  const p = await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); return p;
};
const go = async (p, u) => { await p.goto(base + u, { waitUntil: 'load' }); await p.waitForTimeout(700); };
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 85 });
const wide = async (p, n) => is(n + ': nothing sideways', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

async function desktop() {
  const p = await open(1440, 900, 'light'); await go(p, '/account/world?online=many'); await shot(p, 'd-many-light'); await wide(p, 'desktop');
  is('above the tabs', await p.evaluate(() => document.querySelector('[data-online]').getBoundingClientRect().bottom <= document.querySelector('.fd-tabs').getBoundingClientRect().top + 1));
  is('no preview label', !/preview|example/i.test(await p.locator('[data-online]').innerText()));
  const cut = () => p.evaluate(() => [...document.querySelectorAll('[data-online] .on-p__n, [data-online] .on-p__l')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent)); const c = await cut(); is('nothing cut short: ' + c, !c.length);
  is('starts with only a right arrow', !(await p.locator('[data-online-go=l]').isVisible()) && await p.locator('[data-online-go=r]').isVisible());
  await p.locator('[data-online-go=r]').click(); await p.waitForTimeout(900); await shot(p, 'd-many-light-moved'); is('the arrow moves the row', await p.locator('[data-online-list]').evaluate((e) => e.scrollLeft > 200) && await p.locator('[data-online-go=l]').isVisible());
  for (let i = 0; i < 6 && await p.locator('[data-online-go=r]').isVisible(); i++) { await p.locator('[data-online-go=r]').click(); await p.waitForTimeout(700); } is('no arrow at the end', !(await p.locator('[data-online-go=r]').isVisible()));
  await p.locator('[data-online-list]').evaluate((e) => { e.scrollLeft = 0; }); await p.waitForTimeout(400);
  await p.locator('[data-on-person]').first().click(); await p.waitForTimeout(350); await shot(p, 'd-card-light');
  is('card opens in place', await p.locator('#on-pop').isVisible() && p.url().includes('/account/world'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(350); is('Escape closes and focus returns', !(await p.locator('#on-pop').isVisible()) && await p.evaluate(() => document.activeElement?.hasAttribute('data-on-person')));
  await go(p, '/account/world'); // real rows from the fixtures
  const n = await p.locator('[data-on-person]').count(); is('real row: seven here, two away', n === 9 && await p.locator('.on-p[data-state=away]').count() === 2);
  await p.locator('[data-on-person]', { hasText: 'Mara' }).click(); is('Join leads to the Session', (await p.locator('#on-pop a', { hasText: 'Join session' }).getAttribute('href')) === '/sessions/qaon-pub'); await p.keyboard.press('Escape');
  await p.evaluate(() => scrollTo(0, 120)); const y = await p.evaluate(() => scrollY);
  await p.locator('[data-on-person]', { hasText: 'Tomas' }).click(); await p.waitForTimeout(250); await shot(p, 'd-card-listen');
  await p.locator('#on-pop [data-on-listen]').click(); await p.waitForTimeout(500);
  is('Listen plays here, page where it was', await p.evaluate((y) => scrollY === y && !!document.querySelector('.dock:not([hidden]), [data-dock]:not([hidden]), .pdock:not([hidden])') || !!window.opusPlayer, y));
  await p.locator('[data-on-person]', { hasText: 'Pico' }).click(); await p.locator('#on-pop [data-message-handle]').click(); await p.waitForTimeout(900); await shot(p, 'd-message');
  is('Message opens the conversation', p.url().includes('/messages'));
  await go(p, '/account/world');
  await p.locator('.on-me, [data-sheet-open="on-status"]').first().click(); await p.waitForTimeout(400); await shot(p, 'd-status-light');
  await p.locator('#on-status label', { hasText: 'Mixing' }).click(); await p.locator('#on-status label', { hasText: '1 hour' }).click(); await p.locator('[data-online-save]').click(); await p.waitForTimeout(900);
  is('status saved and on their picture', (await p.locator('[data-online-list] > li').first().innerText()).includes('Mixing')); await shot(p, 'd-real-status');
  await p.locator('[data-sheet-open="on-status"]').first().click(); await p.waitForTimeout(350); is('sheet says when it ends', /Mixing clears in/.test(await p.locator('[data-online-current]').innerText()));
  await p.locator('[data-online-clear]').click(); await p.waitForTimeout(900); is('cleared', !(await p.locator('[data-online-list] > li').first().innerText()).includes('Mixing'));
  is('permanent: nothing collapses it', !(await p.locator('[data-online-toggle], .on__chev').count()));
  await p.locator('[data-online-all]').click(); await p.waitForTimeout(900); is('See all opens Online', p.url().includes('/network?tab=online') && await p.locator('[data-pane="online"]').isVisible()); await shot(p, 'd-connections-online'); await wide(p, 'connections');
  await p.goBack(); await p.waitForTimeout(800); await p.locator('[data-on-person]').first().click(); is('works again after moving between pages', await p.locator('#on-pop').isVisible());
  is('no script errors (desktop)', !p.errs.length); if (p.errs.length) console.log(p.errs);
}
async function states() {
  const p = await open(1440, 900, 'dark', false, { 'opus.rail.state': 'collapsed' }); await go(p, '/account/world?online=many'); await shot(p, 'd-many-dark-rail-collapsed');
  await go(p, '/account/world?online=one'); await shot(p, 'd-one-dark'); await go(p, '/account/world?online=none'); await shot(p, 'd-none-dark');
  is('nobody: no count, no See all, no words about it', !(await p.locator('[data-online-n]').isVisible()) && !(await p.locator('[data-online-all]').isVisible()));
  await go(p, '/network?tab=received'); is('old address lands on Requests', await p.locator('[data-pane="requests"]').isVisible()); await shot(p, 'd-requests-dark');
  await go(p, '/network?tab=all'); await shot(p, 'd-all-dark'); await go(p, '/network?tab=online&online=none'); await shot(p, 'd-online-none-dark');
}
async function phone(theme) {
  const p = await open(390, 844, theme, true); await go(p, '/account/world?online=many'); await shot(p, `p-many-${theme}`); await wide(p, 'phone ' + theme);
  await p.locator('[data-on-person]').nth(1).tap(); await p.waitForTimeout(500); await shot(p, `p-card-${theme}`); is('phone card is a sheet', await p.locator('#on-card').isVisible());
  const small = await p.evaluate(() => [...document.querySelectorAll('#on-card .btn-app, [data-on-person], [data-online-all]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height - 2 * (parseFloat(getComputedStyle(e, '::after').top) || 0) < 43.5; }).map((e) => e.className + ' ' + e.getBoundingClientRect().height)); is('44px targets ' + small, !small.length);
  await p.goBack(); await p.waitForTimeout(500); is('Back closes the sheet', !(await p.locator('#on-card').isVisible()) && p.url().includes('/account/world'));
  await p.locator('[data-sheet-open="on-status"]').first().tap(); await p.waitForTimeout(500); await shot(p, `p-status-${theme}`);
  await go(p, '/account/world?online=one'); await shot(p, `p-one-${theme}`); await go(p, '/account/world?online=none'); await shot(p, `p-none-${theme}`);
  await go(p, '/network?tab=online&online=many'); await shot(p, `p-connections-${theme}`); await wide(p, 'phone connections');
  await go(p, '/messages'); await p.waitForTimeout(900); await shot(p, `p-messages-${theme}`); is('row above conversations', await p.locator('main .on--compact').isVisible());
  is('no script errors (phone)', !p.errs.length); if (p.errs.length) console.log(p.errs);
}
async function tablet() { const p = await open(820, 1180, 'light', true); await go(p, '/account/world?online=many'); await shot(p, 't-many-light'); await wide(p, 'tablet'); await go(p, '/network?tab=online&online=many'); await shot(p, 't-connections'); await wide(p, 'tablet connections'); }
const r = await Promise.allSettled([desktop(), states(), phone('light'), phone('dark'), tablet()]);
for (const x of r) if (x.status === 'rejected') { bad++; console.log(String(x.reason).slice(0, 600)); }
await b.close(); console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
