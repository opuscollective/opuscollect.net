/**
 * The Motion Playground, driven (BASE = a local server, default http://localhost:8787). Chromium only: this is emulation, not a device.
 * Every demonstration in fluid, reduced and off; played twice at once and interrupted; then what each prototype promises.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE ?? 'http://localhost:8787', S = BASE + '/lab/interactions/stage?d=';
const ids = [...readFileSync(new URL('../../src/lib/motion-lab.ts', import.meta.url), 'utf8').matchAll(/^    \['(\w+)', '/gm)].map((m) => m[1]);
let pass = 0; const bad = [];
const ok = (what, v) => { if (v) pass++; else { bad.push(what); console.log('FAIL', what); } };
const b = await chromium.launch();
const page = async (w = 390, h = 844, o = {}) => { const p = await (await b.newContext({ viewport: { width: w, height: h }, ...o })).newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('request', (r) => { if (/\/api\//.test(r.url())) p.errs.push('asked ' + r.url()); }); return p; };
const wait = (p, ms) => p.waitForTimeout(ms);

/** Nothing breaks, whatever is pressed when; nothing spills sideways; the end is the same with and without motion. */
async function each(list, c, w) {
  const p = await page(w, 760);
  for (const d of list) {
    p.errs = []; await p.goto(S + d + '&c=' + c); await p.waitForSelector('html[data-ready]');
    await p.evaluate(() => { const b = document.querySelector('.il-replay'); b.click(); b.click(); }); await wait(p, 260);
    await p.evaluate(() => postMessage({ opusMotion: 'reset' }, location.origin)); await wait(p, 40);
    await p.evaluate(() => document.querySelector('.il-replay').click()); await wait(p, 420);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`${d} ${c} ${w}: no errors ${p.errs[0] ?? ''}`, !p.errs.length); ok(`${d} ${c} ${w}: fits (${over})`, over <= 0);
  }
  await p.context().close();
}
async function promises() {
  let p = await page(1280, 800); const box = (s) => p.locator(s).first().boundingBox();
  await p.goto(S + 'fan'); const t0 = await box('.il-ses:nth-child(2)'); await p.hover('.il-fan'); await wait(p, 400); const t1 = await box('.il-ses:nth-child(2)');
  ok('fan: opening moves nothing on the page', t0.y === t1.y && t0.height === t1.height);
  ok('fan: the faces came apart', (await p.locator('.il-fan').first().locator('.il-fan__f').first().evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m41)) < -90);
  await p.click('.il-fan'); ok('fan: a press opens the list and joins nothing', await p.locator('dialog[open]').count() === 1);
  await p.keyboard.press('Escape'); await wait(p, 500); ok('fan: focus comes back', await p.evaluate(() => document.activeElement?.className.includes('il-fan')));
  await p.goto(S + 'order'); const first = () => p.locator('.il-order b').allTextContents(); const o0 = await first();
  await p.focus('.il-grip'); await p.keyboard.press('ArrowDown'); await wait(p, 350); const o1 = await first();
  ok('order: the arrow keys move a row', o0[0] === o1[1]); ok('order: and say so', /2 of 5/.test(await p.textContent('[data-stage-say]')));
  ok('order: focus stays on it', await p.evaluate(() => document.activeElement?.closest('li')?.querySelector('b')?.textContent) === o0[0]);
  const g = await p.locator('.il-grip').nth(4).boundingBox(); await p.mouse.move(g.x + 20, g.y + 20); await p.mouse.down(); await p.mouse.move(g.x + 20, g.y - 100, { steps: 8 }); await p.mouse.move(g.x + 20, g.y - 400, { steps: 8 }); await p.mouse.up(); await wait(p, 400);
  ok('order: dragging moves it to the top', (await first())[0] === o1[4]); await wait(p, 50); await p.click('.il-grip'); ok('order: a press shows the buttons', await p.locator('.is-ud').count() === 1);
  await p.goto(S + 'player'); await p.evaluate(() => { const c = document.createElement.bind(document); window.made = 0; document.createElement = (t, o) => { if (t === 'audio') window.made++; return c(t, o); }; });
  await p.click('.il-pl__mini [data-play]'); await wait(p, 500); await p.click('[data-open]'); await wait(p, 60); await p.keyboard.press('Escape'); await wait(p, 40); await p.evaluate(() => document.querySelector('[data-open]').click()); await wait(p, 700);
  ok('player: turned round midway, it ends open', await p.locator('.il-pl__full').isVisible()); ok('player: no second audio', await p.evaluate(() => window.made) === 0); ok('player: it kept playing', await p.locator('.il-pl__full [data-play]').getAttribute('aria-label') === 'Pause' && (await p.textContent('[data-t]')) !== '0:00');
  await p.click('[data-shut]'); await wait(p, 600); ok('player: closed', !(await p.locator('.il-pl__full').isVisible()) && await p.locator('.il-pl__mini').isVisible());
  await p.goto(S + 'invite'); const h0 = (await box('.il-inv .ms-card')).height; await p.click('.il-inv .ms-card__b'); await wait(p, 300); ok('invite: joining keeps its size', Math.abs((await box('.il-inv .ms-card')).height - h0) < 1);
  await p.goto(S + 'invite'); await p.focus('.il-inv .ms-card'); await p.keyboard.press('Enter'); await wait(p, 1500); ok('invite: Enter joins', await p.locator('[data-i="2"]').getAttribute('aria-pressed') === 'true');
  await p.goto(S + 'person'); await p.click('[data-p="3"]'); await wait(p, 500); ok('person: opens on the name', await p.evaluate(() => document.activeElement?.tagName) === 'H2'); await p.click('[data-back]'); await wait(p, 400); ok('person: goes back to where it was', await p.evaluate(() => document.activeElement?.dataset.p) === '3');
  await p.goto(S + 'count'); await p.click('[data-one]'); await wait(p, 40); ok('count: one more turns one digit', await p.locator('.il-stats > div').first().locator('.il-dg').evaluateAll((a) => a.filter((x) => x.querySelector('i')).length) === 1); await wait(p, 900); ok('count: the number is right', (await p.locator('[data-v] .sr-only').first().textContent()) === '1,285');
  await p.goto(S + 'code'); await p.focus('.il-code input'); await p.evaluate(() => { const i = document.activeElement, d = new DataTransfer(); d.setData('text', '471 902'); if (i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }))) { i.value = '471 902'; i.dispatchEvent(new Event('input', { bubbles: true })); } }); await wait(p, 60); ok('code: a pasted code with a space fills all six', (await p.locator('.il-code__in i').allTextContents()).join('') === '471902');
  await p.context().close();
  p = await page(390, 844, { hasTouch: true, isMobile: true }); await p.goto(S + 'swipe'); const cdp = await p.context().newCDPSession(p), n0 = await p.locator('.il-swipe li').count(), r = await p.locator('.il-swipe li').nth(1).boundingBox();
  const touch = async (dx) => { const y = r.y + 30, x = r.x + 280; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 10, y }] }); await wait(p, 24); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(p, 600); };
  await touch(-70); ok('swipe: a small pull springs back', await p.locator('.il-swipe li').count() === n0); await touch(-230); ok('swipe: a long one archives', await p.locator('.il-swipe li').count() === n0 - 1);
  await p.locator('.il-more summary').first().tap(); await p.locator('[data-arch]').first().tap(); await wait(p, 500); ok('swipe: the button does the same', await p.locator('.il-swipe li').count() === n0 - 2); await p.context().close();
}
async function native() {
  const p = await page(390, 844, { hasTouch: true }), cdp = await p.context().newCDPSession(p), t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
  await p.goto(S + 'bend'); await p.waitForSelector('html[data-ready]'); await p.evaluate(() => { window.n = 0; new MutationObserver(() => window.n++).observe(document.querySelector('.il-bend__at'), { childList: true, characterData: true, subtree: true }); });
  const at = () => p.textContent('.il-bend__at'), R = await p.locator('.il-bend').boundingBox(), y = R.y + 55, X = (i) => R.x + (R.width / 5) * (i + 0.5), slide = async (a, b, dy = 0) => { await t('touchStart', X(a), y); for (let i = 1; i <= 12; i++) { await t('touchMove', X(a) + ((X(b) - X(a)) * i) / 12, y + (dy * i) / 12); await wait(p, 16); } };
  const b0 = await p.locator('.il-bend button').nth(3).boundingBox(); await slide(0, 3); await wait(p, 200); const b1 = await p.locator('.il-bend button').nth(3).boundingBox();
  ok('bend: the targets never move', b0.x === b1.x && b0.y === b1.y && b0.width === b1.width); ok('bend: it rises under the finger', await p.locator('.il-bend button').nth(3).locator('span').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m42) < -4); ok('bend: nothing is chosen while sliding', await p.evaluate(() => window.n) === 0);
  await t('touchEnd'); await wait(p, 700); ok('bend: letting go chooses once', (await at()) === 'Sounds' && await p.evaluate(() => window.n) === 1); ok('bend: and it comes to rest', await p.locator('.il-bend button span[style*="transform"]').count() === 0);
  await slide(3, 0, -160); await t('touchEnd'); await wait(p, 500); ok('bend: pulled away, nothing changes', (await at()) === 'Sounds'); await slide(3, 0); await t('touchCancel'); await wait(p, 500); ok('bend: taken by the system, nothing changes', (await at()) === 'Sounds');
  await p.locator('.il-bend button').nth(1).tap(); await wait(p, 100); ok('bend: a tap is a tap', (await at()) === 'Search'); await p.focus('.il-bend button'); await p.keyboard.press('Enter'); await wait(p, 100); ok('bend: so is Enter', (await at()) === 'Home');
  await p.goto(S + 'create'); await p.click('.il-cr__b'); await wait(p, 60); await p.keyboard.press('Escape'); await wait(p, 400); ok('create: closed on the way in', await p.locator('.il-cr__s').isHidden() && await p.evaluate(() => document.activeElement.className) === 'il-cr__b');
  await p.click('.il-cr__b'); await wait(p, 300); await p.keyboard.press('Home'); await p.keyboard.press('Enter'); await wait(p, 400); ok('create: becomes the composer, ready to type', await p.evaluate(() => document.activeElement.tagName) === 'TEXTAREA'); const q = await p.locator('.il-cr__s').boundingBox(); ok('create: inside the screen', q.x >= 0 && q.x + q.width <= 390 && q.y >= 0);
  await p.goto(S + 'states'); const w0 = await p.locator('[data-j]').evaluateAll((l) => l.map((e) => e.offsetWidth)); await p.click('[data-j="0"]'); await wait(p, 300); const w1 = await p.locator('[data-j]').evaluateAll((l) => l.map((e) => e.offsetWidth)); await wait(p, 900); ok('states: the size holds', String(w0) === String(w1) && String(w0) === String(await p.locator('[data-j]').evaluateAll((l) => l.map((e) => e.offsetWidth)))); ok('states: says Saved', (await p.textContent('[data-j="0"]')) === 'Saved');
  await p.goto(S + 'why'); await p.click('.il-why button', { force: true }); ok('why: goes to what is missing', await p.evaluate(() => document.activeElement.id) === 'il-w');
  await p.goto(S + 'ring'); await wait(p, 1800); await p.click('[data-go]'); await wait(p, 1500); ok('ring: broken off, it offers another try', await p.locator('.ring__again').count() === 1); await p.click('.ring__again'); await wait(p, 3400); ok('ring: and finishes', await p.locator('.ring').count() === 0);
  await p.goto(S + 'stretch'); const i = p.locator('.il-st').nth(1); const x0 = await i.locator('button').nth(3).boundingBox(); const l = await i.evaluate((row) => new Promise((ok) => { row.querySelectorAll('button')[3].click(); let m = 0, n = 0; const f = () => { m = Math.max(m, row.querySelector('i').offsetWidth); if (n++ < 14) requestAnimationFrame(f); else ok(m); }; f(); })); console.log('stretch widest', l, 'of', x0.width); ok('stretch: it spans both on the way', l > x0.width * 1.2); await i.locator('button').first().click(); await wait(p, 500); ok('stretch: turned round, it ends where it should', Math.abs((await i.locator('i').boundingBox()).x - (await i.locator('button').first().boundingBox()).x) < 1);
  ok('native: no errors ' + p.errs, !p.errs.length); await p.context().close();
}
async function still() {
  const p = await page(390, 844, { reducedMotion: 'reduce' }); await p.goto(S + 'person'); await p.click('[data-p="2"]'); ok('the device asks for less motion: nothing travels', await p.evaluate(() => document.documentElement.dataset.motion === 'reduced' && !document.getAnimations().some((a) => a.effect?.getKeyframes?.().some((x) => /translate|scale/.test(x.transform ?? ''))))); await p.context().close();
}
async function panel() {
  const p = await page(1440, 900); await p.goto(BASE + '/lab/interactions?d=select'); await wait(p, 700); const f = () => p.frames().filter((x) => x.url().includes('/stage'));
  await p.click('[data-p="a"]'); await wait(p, 100); ok('panel: a preset reaches the stage', await f()[0].evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--m-tap')) !== '' && new URL(p.url()).searchParams.get('c').startsWith('a'));
  await p.locator('[data-range="speed"]').fill('2'); await wait(p, 80); ok('panel: a setting is in the address', new URL(p.url()).searchParams.get('c') !== 'a'); const u = p.url();
  await p.click('[data-reset]'); ok('panel: reset', new URL(p.url()).searchParams.get('c') === 'a'); await p.goto(u); await wait(p, 300); ok('panel: the address brings it back', await p.locator('[data-range="speed"]').inputValue() === '2');
  await p.click('[data-seg="v"][data-v="before"]'); await wait(p, 900); ok('panel: before is without motion', f().length === 2 && await f()[0].evaluate(() => document.documentElement.dataset.motion) === 'off' && await f()[1].evaluate(() => document.documentElement.dataset.motion) === 'fluid');
  await p.click('[data-seg="v"][data-v="four"]'); await wait(p, 1200); ok('panel: all four', f().length === 4); await p.click('[data-seg="t"][data-v="light"]'); await wait(p, 80); ok('panel: light reaches every one', (await Promise.all(f().map((x) => x.evaluate(() => document.documentElement.dataset.theme)))).every((t) => t === 'light'));
  await p.locator('[data-flag="reduced"]').check({ force: true }); await p.click('[data-seg="v"][data-v="one"]'); await wait(p, 600); ok('panel: reduced', await f()[0].evaluate(() => document.documentElement.dataset.motion) === 'reduced'); await p.locator('[data-effect]').uncheck({ force: true }); await wait(p, 80); ok('panel: one effect off', await f()[0].evaluate(() => document.documentElement.dataset.motion) === 'off');
  await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press('h'); ok('panel: controls hide', !(await p.locator('.mp-tune').isVisible())); await p.keyboard.press('h'); ok('panel: and return', await p.locator('.mp-tune').isVisible()); ok('panel: no errors ' + p.errs, !p.errs.length); await p.context().close();
}
const half = (n) => ids.filter((_, i) => i % 2 === n);
const safe = (n, f) => f.catch((e) => ok(n + ': ' + e.stack.split('\n').filter((x) => /waiting for|lab.mjs/.test(x)).join(' '), false));
await Promise.all([safe('fluid', each(half(0), 'd', 320)), safe('fluid', each(half(1), 'd', 320)), safe('reduced', each(ids, 'd_reduced-1', 390)), safe('off', each(ids, 'd_on-0', 390)), safe('native', native()), safe('promises', promises().then(panel).then(still))]);
await b.close(); console.log(`${pass} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
