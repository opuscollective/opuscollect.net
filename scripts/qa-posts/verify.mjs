// What the posts playground promises, checked in a browser. node scripts/qa-posts/verify.mjs  (BASE, default the local server)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE ?? 'http://localhost:4321', b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let ok = 0; const bad = [];
const is = (n, v, got = '') => { if (v) ok++; else bad.push(`${n} ${got}`); };
const start = async (q, o = {}) => { const c = await b.newContext({ viewport: { width: o.w ?? 1440, height: o.h ?? 900 }, hasTouch: !!o.touch, isMobile: !!o.touch, reducedMotion: o.calm ? 'reduce' : 'no-preference' }), p = await c.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); await p.goto(base + '/lab/posts?' + q); await p.waitForSelector('html.posts-ready', { state: 'attached' }); await p.waitForTimeout(500); return p; };
const opened = (p) => p.evaluate(() => !document.querySelector('[data-op]').hidden);
const settle = (p) => p.waitForTimeout(650), gone = async (p) => { await p.waitForSelector('[data-op]', { state: 'hidden', timeout: 2000 }).catch(() => 0); return !(await opened(p)); };
const box = (p, s) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }, s);

const safe = (f) => async (x) => { try { await f(x); } catch (e) { bad.push(x + ' stopped: ' + e.message.split('\n').slice(0, 4).join(' ')); } };
await Promise.all([...['a', 'b', 'c'].map(safe(async (x) => {
  // Opening, closing, and being where you were.
  const p = await start('x=' + x), at = `article[data-pid="hour"] [data-pic="0"]`;
  await p.evaluate((q) => document.querySelector(q).scrollIntoView({ block: 'center', behavior: 'instant' }), at); await p.waitForTimeout(300);
  const y = await p.evaluate(() => scrollY), was = await box(p, at);
  await p.click(at); await settle(p); is(x + ' opens', await opened(p)); is(x + ' has an address', p.url().includes('p=hour'), p.url());
  const fit = await p.evaluate(() => { const r = document.querySelector('.ov .pic').getBoundingClientRect(); return r.width / r.height; }); is(x + ' whole picture', fit < 0.85, fit);
  const sig = await p.evaluate(() => { const e = [...document.querySelectorAll('.ov [data-act="like"]')].find((q) => q.offsetParent); return e.getBoundingClientRect().bottom <= innerHeight; }); is(x + ' actions in view', sig || x === 'a');
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(600); is(x + ' second picture in the address', /i=1/.test(p.url()), p.url());
  await p.keyboard.press('Escape'); await settle(p); is(x + ' Escape closes', (await gone(p))); is(x + ' same place', Math.abs((await p.evaluate(() => scrollY)) - y) < 2); is(x + ' same size', (await box(p, at)).split(',')[1] === was.split(',')[1], (await box(p, at)) + ' / ' + was);
  const idx = await p.evaluate(() => { const c = document.querySelector('article[data-pid="hour"] [data-cr] [data-track]'); return c ? c.scrollLeft > 20 || c.scrollWidth <= c.clientWidth + 2 : true; }); is(x + ' picture kept after closing', idx);
  await p.click(`article[data-pid="ghost"] .tx`); await settle(p); await p.goBack(); await settle(p); is(x + ' Back closes', (await gone(p))); is(x + ' Back keeps the page', p.url().includes('/lab/posts'));
  await p.goForward(); await settle(p); is(x + ' Forward opens it again', await opened(p)); await p.goBack(); await settle(p);
  // One sound, kept through opening, closing and changing view.
  await p.evaluate(() => { const o = HTMLMediaElement.prototype.play; window.__p = new Set(); HTMLMediaElement.prototype.play = function () { if (this.tagName === 'AUDIO') window.__p.add(this); return o.call(this); }; });
  await p.click('article[data-pid="kitchen"] [data-play]'); await p.waitForTimeout(700); const st = () => p.evaluate(() => { const s = window.opusPlayer.state(); return { on: s.playing, t: s.time ?? s.t ?? s.at ?? 0, k: JSON.stringify(s).slice(0, 300) }; });
  const s1 = await st(); is(x + ' plays', s1.on, s1.k);
  await p.evaluate(() => document.querySelector('article[data-pid="kitchen"]').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await p.click('article[data-pid="kitchen"] h3, article[data-pid="kitchen"] .b-sd__f span'); await settle(p); is(x + ' still playing when opened', (await opened(p)) && (await st()).on);
  await p.keyboard.press(' '); await p.waitForTimeout(250); is(x + ' space pauses', !(await st()).on); await p.keyboard.press(' '); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await settle(p); is(x + ' still playing when closed', (await st()).on);
  await p.click('[data-v="profile"]:visible >> nth=0').catch(() => p.evaluate(() => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Profile').click())); await p.waitForTimeout(500); is(x + ' still playing on the profile', (await st()).on); is(x + ' one audio element', (await p.evaluate(() => window.__p.size)) <= 1);
  is(x + ' no errors', !p.errs.length, p.errs.join('|')); await p.context().close();
})), ...['a', 'b', 'c'].map(safe(async (x) => {
  // Actions, comments, arranging, keyboard focus.
  const p = await start(`x=${x}&p=eve`), like = '.ov [data-act="like"]:visible', n = async () => Number(await p.locator(like).first().innerText());
  is(x + ' deep link opens', await opened(p)); const a = await n(); await p.locator(like).first().click(); is(x + ' like at once', (await n()) === a + 1); await p.locator(like).first().click(); is(x + ' like undone', (await n()) === a);
  const c0 = await p.locator('.ov .an:visible').count(); await p.locator('.ov .co__i:visible').first().fill('Steady.'); await p.keyboard.press('Enter'); await p.waitForTimeout(250); is(x + ' comment appears', (await p.locator('.ov .an:visible').count()) === c0 + 1);
  for (let i = 0; i < 40; i++) await p.keyboard.press('Tab'); is(x + ' focus stays inside', await p.evaluate(() => !!document.activeElement.closest('[data-op]')));
  await p.keyboard.press('Escape'); await settle(p); is(x + ' deep link closes onto Home', (await gone(p)) && (await p.locator('article').count()) > 5); await p.context().close();
  const q = await start(`x=${x}&v=profile`); await q.getByRole('button', { name: 'Arrange', exact: true }).click(); await q.waitForTimeout(200); await q.evaluate(() => document.querySelector('[data-arrange]').scrollIntoView({ block: 'start', behavior: 'instant' })); await q.waitForTimeout(300); const ord = () => q.evaluate(() => [...document.querySelectorAll('.c-strip [data-pid], .a-pf [data-pid], .b-pf [data-pid]')].map((e) => e.dataset.pid).join()); const o1 = await ord(), its = q.locator('.c-strip [data-pid], .a-pf article, .b-pf article'), one = await its.nth(0).boundingBox(), two = await its.nth(x === 'a' ? 1 : 2).boundingBox();
  await q.mouse.move(one.x + 20, one.y + 20); await q.mouse.down(); await q.mouse.move(two.x + two.width / 2, two.y + two.height / 2, { steps: 8 }); await q.mouse.up(); await q.waitForTimeout(400); is(x + ' arranging moves a post', (await ord()) !== o1); is(x + ' no errors 2', !q.errs.length, q.errs.join('|')); await q.context().close();
})), ...['a', 'b', 'c'].map(safe(async (x) => {
  // Phones: nothing runs sideways, pull down closes. Calm motion works too.
  for (const w of [320, 390, 820]) for (const v of ['home', 'profile']) { const p = await start(`x=${x}&v=${v}&pr=1`, { w, h: 844, touch: w < 700 }); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); is(`${x} ${v} ${w} sideways`, o <= 0, o); await p.context().close(); }
  const p = await start('x=' + x, { w: 390, h: 844, touch: true }); await p.tap('article[data-pid="eve"] .pic'); await settle(p); is(x + ' phone opens', await opened(p));
  const d = await p.context().newCDPSession(p), t = (type, y) => d.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195, y }] });
  await t('touchStart', 260); for (let y = 270; y <= 560; y += 29) { await t('touchMove', y); await p.waitForTimeout(12); } await t('touchEnd'); await settle(p); is(x + ' pull down closes', (await gone(p)));
  is(x + ' phone errors', !p.errs.length, p.errs.join('|')); await p.context().close();
  const q = await start('x=' + x, { calm: true }); await q.click('article[data-pid="ghost"] .tx'); await q.waitForTimeout(400); is(x + ' calm opens', await opened(q)); is(x + ' calm has no flight', !(await q.locator('.fly').count())); await q.keyboard.press('Escape'); await q.waitForTimeout(400); is(x + ' calm closes', !(await opened(q))); await q.context().close();
}))]);
{ const p = await start('x=c&v=profile&mix=1'), q = '.b-pf article[data-pid="eve"] .pic'; await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), q); const w = await box(p, q); await p.click(q); await settle(p); is('C with a gallery opens', await opened(p)); await p.keyboard.press('Escape'); is('C with a gallery closes', await gone(p)); is('C with a gallery, same place', (await box(p, q)) === w); await p.context().close(); }
console.log(ok + ' right' + (bad.length ? ', ' + bad.length + ' wrong:\n  ' + bad.join('\n  ') : '')); await b.close(); process.exit(bad.length ? 1 : 0);
