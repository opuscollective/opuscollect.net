/**
 * The universal profile, end to end, in a real browser against a LOCAL build (never a live site). Run after seed.sh,
 * identity.py, seed-posts.mjs and seed-works.mjs, with sign-ins saved in /tmp/qa/<handle>.json:
 *   BASE=http://localhost:8787 node scripts/qa-profiles/blueprint.mjs      (PART=1 to 4 runs one part)
 * Every kind of visitor sees the same four tabs; owners alone see owner controls; pins, credits, swiping and Back work.
 */
import { createRequire } from 'node:module';
import { work } from './seed-works.mjs';
const { chromium, request } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:4321';
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Local only.');
let ok = 0, bad = 0; const t = (n, p, x = '') => { p ? ok++ : bad++; if (!p) console.log('FAIL', n, x); };
const b = await chromium.launch(), errs = [];
const open = async (who, w = 1440) => {
  const phone = w < 700, c = await b.newContext({ storageState: `/tmp/qa/${who}.json`, viewport: { width: w, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: w < 961 });
  await c.route('**/api/guide', (r) => r.abort()); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(`${who} ${w} ${e.message}`)); return p;
};
const api = (who) => request.newContext({ baseURL: BASE, storageState: `/tmp/qa/${who}.json`, extraHTTPHeaders: { origin: BASE } });
const only = (process.env.PART || '1234').split('');
const TABS = 'Posts|Works|Library|Credits';
const tabs = (p) => p.locator('[data-tab][role="tab"]').evaluateAll((e) => e.map((x) => x.textContent.trim()).join('|'));

// 1. One shape for every profile, viewer and width.
if (only.includes('1')) await Promise.all([[1440, ['bogo-fixture', 'new-test', 'lens-test']], [820, ['bogo-fixture', 'multi-test']], [390, ['bogo-fixture', 'long-test', 'new-test', 'lens-test', 'photo-test']], [320, ['long-test', 'bogo-fixture']]].map(async ([w, who]) => {
  for (const viewer of ['producer-test', 'bogo-fixture', 'new-test']) {
    const p = await open(viewer, w);
    for (const h of who) {
      const n = `${w} ${viewer} on ${h}: `; await p.goto(`${BASE}/${h}`); await p.waitForTimeout(150);
      t(n + 'four tabs in order', (await tabs(p)) === TABS, await tabs(p));
      t(n + 'opens on Posts', (await p.getAttribute('button[data-tab="posts"]', 'aria-selected')) === 'true' && (await p.locator('[data-pan]:visible').count()) === 1);
      t(n + 'no sideways overflow', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const own = viewer === h, acts = (await p.locator('.pf-hd__act').innerText()).replace(/\s+/g, ' ');
      t(n + 'actions', own ? /Edit profile Share profile/.test(acts) : /Follow/.test(acts) && /Message|Accept/.test(acts), acts);
      t(n + 'owner controls', own || (await p.locator('[data-tile-act], [data-arrange], [data-credit], .op a[href="/account/profile"]').count()) === 0);
      t(n + 'small targets', !(await p.evaluate(() => innerWidth < 961 && [...document.querySelectorAll('.pf-hd__act > *, [data-tab]')].some((e) => e.getBoundingClientRect().height < 40))));
      for (const k of ['works', 'library', 'credits']) { await p.click(`button[data-tab="${k}"]`); t(n + k, (await p.locator(`[data-pan="${k}"]`).isVisible()) && new URL(p.url()).hash === '#' + k && !(!own && /Add |Upload|New post/.test(await p.locator(`[data-pan="${k}"]`).innerText()))); }
      t(n + 'still no overflow', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await p.context().close();
  }
}));

// 2. Keyboard, old addresses, and Back to the exact place.
if (only.includes('2')) {
  const p = await open('producer-test'); await p.setViewportSize({ width: 1440, height: 700 });
  await p.goto(BASE + '/bogo-fixture'); await p.focus('button[data-tab="posts"]'); await p.keyboard.press('ArrowRight'); t('arrow key moves', (await p.getAttribute('button[data-tab="works"]', 'aria-selected')) === 'true');
  await p.keyboard.press('End'); t('End goes to Credits', (await p.getAttribute('button[data-tab="credits"]', 'aria-selected')) === 'true');
  await p.goto(BASE + '/bogo-fixture#sounds'); await p.waitForTimeout(200); t('an old link still opens its tab', (await p.getAttribute('button[data-tab="library"]', 'aria-selected')) === 'true', p.url());
  await p.goto(BASE + '/bogo-fixture'); await p.waitForTimeout(700); await p.evaluate(() => scrollTo(0, 900)); await p.waitForTimeout(300);
  t('the tabs hold the top', await p.evaluate(() => document.querySelector('.pft').classList.contains('is-stuck') && Math.abs(document.querySelector('.pft').getBoundingClientRect().top) < 70));
  const y = await p.evaluate(() => scrollY), tile = p.locator('[data-tiles="posts"] .pt__a').nth(5); await tile.click(); await p.waitForURL('**/p/**'); await p.waitForTimeout(600);
  t('a post opens in its person’s order', (await p.locator('dialog.pov[open] article').count()) === 1 && await p.locator('[data-pov-go="-1"]').isVisible(), p.url()); // wide screens open it in place (docs/post-viewer.md)
  await p.goBack(); await p.waitForTimeout(900); const y2 = await p.evaluate(() => scrollY); t('Back returns to the same place', Math.abs(y - y2) < 4, `${y} ${y2}`);
  await p.click('button[data-tab="works"]'); await p.waitForTimeout(300); await p.click('button[data-tab="posts"]'); await p.waitForTimeout(300); t('each tab keeps its place', Math.abs((await p.evaluate(() => scrollY)) - y) < 4);
  await p.context().close();
}

// 3. A finger carries the next tab in; a short pull puts it back; an up and down scroll is left alone.
if (only.includes('2')) {
  const p = await open('producer-test', 390); await p.goto(BASE + '/bogo-fixture'); await p.waitForTimeout(400); await p.evaluate(() => document.querySelector('.pft').scrollIntoView()); await p.waitForTimeout(200);
  const cdp = await p.context().newCDPSession(p), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const swipe = async (x0, x1, ms = 12, hold = 0) => { await touch('touchStart', x0, 400); for (let i = 1; i <= 8; i++) { await touch('touchMove', x0 + ((x1 - x0) * i) / 8, 400); await p.waitForTimeout(ms); } if (hold) await p.waitForTimeout(hold); await touch('touchEnd'); await p.waitForTimeout(550); };
  const at = () => p.getAttribute('.op', 'data-on');
  await swipe(330, 90); t('swipe to Works', (await at()) === 'works', await at()); await swipe(330, 90); t('swipe to Library', (await at()) === 'library', await at());
  await swipe(200, 160, 25, 150); t('a short pull goes back', (await at()) === 'library', await at()); await swipe(90, 330); t('swipe back', (await at()) === 'works', await at());
  t('nothing left behind', await p.evaluate(() => document.querySelectorAll('.is-peek').length === 0 && document.querySelectorAll('[data-pan]:not([hidden])').length === 1 && document.documentElement.scrollWidth <= innerWidth));
  await p.context().close();
}

// 4. Pins: three posts at most, saved, and refused past the limit on the server too.
const O = await api('bogo-fixture'), page = async () => (await (await O.get('/api/profile/identity')).json()).identity.page, was = await page();
if (only.includes('3')) {
  const p = await open('bogo-fixture'); await O.post('/api/page', { data: { pinPosts: [] } });
  await p.goto(BASE + '/bogo-fixture'); await p.waitForTimeout(400); await p.click('[data-pan="posts"] [data-arrange]');
  const ids = await p.locator('[data-tiles="posts"] [data-tile-act="pin-post"]').evaluateAll((e) => e.map((x) => x.dataset.id));
  const press = async (id) => { await p.locator(`[data-tile-act="pin-post"][data-id="${id}"]`).evaluate((e) => e.click()); await p.waitForTimeout(450); };
  for (const id of ids.slice(3, 7)) await press(id);
  t('three posts pinned, the fourth refused', JSON.stringify((await page()).pinPosts) === JSON.stringify(ids.slice(3, 6)), JSON.stringify([(await page()).pinPosts, ids]));
  await p.reload(); await p.waitForTimeout(300); t('pinned posts lead', JSON.stringify(await p.locator('[data-tiles="posts"] > li').evaluateAll((e) => e.slice(0, 3).map((x) => x.dataset.key))) === JSON.stringify(ids.slice(3, 6)));
  await O.post('/api/page', { data: { pinPosts: ids.slice(0, 5) } }); t('the server keeps three', (await page()).pinPosts.length <= 3);
  await p.context().close();
}

// 5. A credit: asked, seen only by the person asked, accepted, shown in Works, taken off again.
if (only.includes('4')) {
  const L = await api('lens-test'), W = await api('writer-test'), title = 'Blueprint check ' + Date.now().toString(36);
  const id = await work(L, { medium: 'music-video', title, role: 'video-director' });
  const c = await L.post(`/api/releases/${id}/credits`, { data: { role: 'cinematographer', handle: 'bogo-fixture' } }); t('credited', c.ok(), await c.text());
  const html = async (x, h = 'bogo-fixture') => (await (await x.get('/' + h)).text());
  t('a stranger never sees a waiting credit', !(await html(W)).includes(title));
  const p = await open('bogo-fixture'); await p.goto(BASE + '/bogo-fixture#credits'); await p.waitForTimeout(400);
  const ask = p.locator('[data-credit]', { hasText: title }); t('the owner is asked', (await ask.count()) === 1); const cid = await ask.getAttribute('data-credit');
  t('nobody else can answer', (await W.post('/api/credits/' + cid, { data: { action: 'confirm' } })).status() >= 400);
  await ask.locator('[data-credit-act="confirm"]').click(); await p.waitForTimeout(1500);
  const seen = await html(W); t('accepted, it is in Credits', seen.includes(title)); t('one work, not a copy', (await html(W, 'lens-test')).includes(`/r/${id}`) && seen.includes(`/r/${id}`));
  await p.click('[data-pan="credits"] [data-arrange]'); const tile = p.locator('[data-tiles="credits"] > li', { hasText: title });
  await tile.locator('[data-tile-act="credit-work"]').evaluate((e) => e.click()); await p.waitForTimeout(700); t('shown in Works', (await page()).creditWorks.includes(id), JSON.stringify((await page()).creditWorks));
  await tile.locator('[data-tile-act="drop-credit"]').evaluate((e) => e.click()); await p.getByRole('button', { name: 'Remove', exact: true }).last().click(); await p.waitForTimeout(900);
  t('removed from the profile', !(await html(W)).includes(title)); t('the work itself stays', (await html(W, 'lens-test')).includes(title));
  // Hidden Credits are not sent; a deleted work leaves both profiles.
  await O.post('/api/profile/identity', { data: { vis: { credits: 'me' } } }); const h = await html(W); t('hidden Credits: tab stays, nothing in it', /data-tab="credits"/.test(h) && !/data-tiles="credits"/.test(h)); await O.post('/api/profile/identity', { data: { vis: { credits: 'all' } } });
  await L.post(`/api/releases/${id}`, { data: { action: 'delete' } }); t('cleaned up', !(await html(W, 'lens-test')).includes(title)); await p.context().close();
}

// 6. Pictures of a work are served to members only; a draft's address is not public.
if (only.includes('4')) {
  const L = await api('lens-test'), h = await (await L.get('/lens-test')).text(), id = /href="(\/r\/[\w-]+)"/.exec(h)?.[1], src = /src="(\/media\/r\/[^"]*shot-[^"]+)"/.exec(await (await L.get(id ?? '/')).text())?.[1];
  if (src) { t('a member sees the picture', (await L.get(src)).ok(), src); t('a visitor does not', (await (await request.newContext({ baseURL: BASE })).get(src)).status() === 404); }
}
if (/[34]/.test(only.join(''))) await O.post('/api/page', { data: { pinPosts: was.pinPosts, creditWorks: was.creditWorks } });
t('no page errors', !errs.length, errs.join(' | ')); await b.close(); console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
