// Quick Actions in a real browser, against a local server (qa-profiles/seed.sh and login.mjs, qa-feed/seed.mjs). Groups
// run side by side; under a minute. BASE=http://localhost:8787 node scripts/qa-actions/verify.mjs [group]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8787', only = process.argv[2], st = (h) => `/tmp/qa/${h}.json`;
let pass = 0; const bad = [], errs = [];
const ok = (name, v, more = '') => { if (v) pass++; else { bad.push(name); console.log('FAIL', name, more); } };
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const WAV = '/tmp/qa-actions.wav';
{ const n = 44100, h = Buffer.alloc(44 + n * 2); h.write('RIFF', 0); h.writeUInt32LE(36 + n * 2, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(22050, 24); h.writeUInt32LE(44100, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) h.writeInt16LE(Math.sin(i / 9) * 9000, 44 + i * 2); fs.writeFileSync(WAV, h); }
async function at(path, o = {}) {
  const c = await b.newContext({ storageState: st(o.as ?? 'bogo-fixture'), viewport: o.phone ? { width: o.phone, height: 844 } : { width: o.w ?? 1440, height: 900 }, hasTouch: !!o.phone, isMobile: !!o.phone, reducedMotion: o.still ? 'reduce' : 'no-preference', ...o.ctx });
  const p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/api/guide*', (r) => r.abort());
  await p.goto(BASE + path); await p.waitForTimeout(800);
  return { c, p };
}
const open = (p) => p.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.id).join());
const pinsOf = (p, sel = '.qa-home:not(.qa-home--line) [data-qa]') => p.$$eval(sel, (l) => l.map((x) => x.dataset.qa).join());
const until = (p, fn) => p.waitForFunction(fn, null, { timeout: 3000 }).then(() => true, () => false);
/** The menu has stopped moving. */
const rest = (p) => until(p, () => !document.querySelector('#create-menu').getAnimations().length);
const api = (c, data) => c.request.post(BASE + '/api/quick-actions', { data, headers: { origin: BASE } });
const T = {
  async home() {
    const { c, p } = await at('/account/world', { as: 'writer-test' });
    ok('Home shows four, above Creatives to follow', (await pinsOf(p)).split(',').length === 4 && await p.evaluate(() => { const h = [...document.querySelectorAll('.fd__side h2')].map((x) => x.textContent); return h.indexOf('Quick actions') === 0 && h.length > 1; }));
    ok('a songwriter starts with Record idea', (await pinsOf(p)).startsWith('idea,session'), await pinsOf(p));
    ok('every one is a link with a name and an icon', await p.$$eval('.fd__side .qa-home [data-qa]', (l) => l.every((x) => x.href && x.textContent.trim() && x.title && x.querySelector('svg path, svg rect'))));
    ok('nothing in it is cut', await p.$$eval('.qa-home__l b', (l) => l.length === 4 && l.every((x) => x.scrollWidth <= x.parentElement.clientWidth + 1)));
    await c.close();
    const other = await at('/account/world', { as: 'producer-test' });
    ok('a producer starts elsewhere', (await pinsOf(other.p)).startsWith('sound,session'), await pinsOf(other.p)); await other.c.close();
  },
  // Create: the same five for everyone, by hand, by key and by touch.
  async create() {
    const FIVE = 'Start session,Record idea,Upload sound,Create post,Add work', MK = '#create-menu', shown = (p) => p.$eval(MK, (m) => !m.hidden && !m.inert), say = (p, b = '[data-rail-create]') => p.getAttribute(b, 'aria-expanded');
    const names = (p) => p.$$eval(MK + ' [role=menuitem]', (l) => l.filter((x) => !x.hidden).map((x) => x.textContent.trim()).join()), on = (p) => p.evaluate(() => document.activeElement.textContent.trim());
    for (const [w, h] of [[1440, 900], [1440, 640], [1100, 800], [820, 1100], [1920, 1080]]) {
      const { c, p } = await at('/search', { w }); await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150);
      const B = w > 960 ? '[data-rail-create]' : '.qplus', tag = w + 'x' + h, cls = () => p.evaluate(() => { const r = document.querySelector('main').getBoundingClientRect(); return [r.x, r.y, r.width, document.documentElement.scrollWidth].join(); }), was = await cls();
      await p.click(B); await rest(p);
      const box = await p.locator(MK).boundingBox(), btn = await p.locator(B).boundingBox();
      ok(tag + ': five, in order', (await names(p)) === FIVE, await names(p));
      ok(tag + ': inside the window, one column, compact, clear of the button', box.y >= 8 && box.x >= 8 && box.x + box.width <= w - 8 && box.y + box.height <= h - 8 && box.width < 240 && box.height < 270 && (box.x >= btn.x + btn.width || box.y >= btn.y + btn.height || box.y + box.height <= btn.y), JSON.stringify({ box, btn }));
      ok(tag + ': the page does not move', (await cls()) === was);
      await p.click(B); await p.waitForTimeout(260); ok(tag + ': the same button closes it', !(await shown(p)) && (await say(p, B)) === 'false'); await c.close();
    }
    const { c, p } = await at('/account/world'), B = '[data-rail-create]', r = await p.locator(B).boundingBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    // keys
    await p.locator(B).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(60);
    ok('Enter opens on the first', (await on(p)) === 'Start session'); await p.keyboard.press('ArrowUp'); ok('up from the first is the last', (await on(p)) === 'Add work'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); ok('and round again', (await on(p)) === 'Record idea');
    await p.keyboard.press('End'); await p.keyboard.press('Home'); await p.keyboard.press('u'); ok('a letter finds its row', (await on(p)) === 'Upload sound');
    await p.keyboard.press('Escape'); await p.waitForTimeout(260); ok('Escape puts it away and returns to the button', !(await shown(p)) && await p.evaluate(() => document.activeElement.matches('[data-rail-create]')));
    await p.keyboard.press('ArrowDown'); ok('down on the button opens it too', (await on(p)) === 'Start session'); await p.keyboard.press('Tab'); await p.waitForTimeout(220); ok('Tab leaves it', !(await shown(p)));
    // hand
    await p.mouse.move(cx, cy); await p.mouse.down(); ok('it answers the press, not the release', (await say(p)) === 'true'); await p.mouse.up(); await p.waitForTimeout(80); ok('and a press leaves it open', await shown(p));
    ok('one row is lit under the mouse', await (async () => { await p.hover(MK + ' [data-qa=idea]'); return (await on(p)) === 'Record idea'; })());
    await p.mouse.click(900, 860); await p.waitForTimeout(260); ok('a press outside closes it, and does nothing else', !(await shown(p)) && !(await open(p)) && new URL(p.url()).pathname === '/account/world');
    for (let i = 0; i < 7; i++) { await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(45); }
    await rest(p); ok('fast presses end where they should', (await shown(p)) && (await say(p)) === 'true' && (await p.$eval(MK, (m) => getComputedStyle(m).transform === 'none' && getComputedStyle(m).opacity === '1' && !m.getAnimations().length)));
    await p.keyboard.press('Escape'); await p.waitForTimeout(260);
    await p.mouse.move(cx, cy); await p.mouse.down(); await p.waitForTimeout(380); const w = await p.locator(MK + ' [data-qa=work]').boundingBox(); await p.mouse.move(w.x + 60, w.y + 20, { steps: 6 }); await p.mouse.up(); await p.waitForURL('**/works/add**'); ok('press, slide, let go', true);
    ok('nothing is left open behind it', !(await p.$(MK + ':not([hidden])')) || !(await shown(p))); await p.goBack(); await p.waitForTimeout(900);
    // with the rest of the bar
    await p.keyboard.press('Control+k'); await p.waitForTimeout(300); await p.click(B); await p.waitForTimeout(300); ok('Search gives way to it', !(await p.$('#rail-search.is-open')) && await shown(p)); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    await p.click(B); await p.click('#app-rail a[href="/search"]'); await p.waitForTimeout(900); ok('a place in the bar still works, and closes it', new URL(p.url()).pathname === '/search' && !(await shown(p)));
    await p.click(B); await p.click(MK + ' [data-qa=post]'); await p.waitForSelector('#fd-new[open]'); ok('Create post from Search opens the composer on Home', new URL(p.url()).pathname === '/account/world' && !p.url().includes('do='));
    await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.evaluate(() => scrollTo(0, 0)); await p.click(B); await p.click(MK + ' [data-qa=session]'); await p.waitForURL('**/sessions/new**'); ok('Start session', /invite/.test(p.url()) || await p.evaluate(() => document.querySelector('[name=visibility]:checked')?.value === 'invite')); await c.close();
    // calm
    for (const how of ['reduced', 'off']) { const x = await at('/search'); await x.p.evaluate((h) => { document.documentElement.dataset.motion = h; }, how); await x.p.click(B); const a = await x.p.$eval(MK, (m) => m.getAnimations().flatMap((q) => q.effect.getKeyframes().map((k) => k.transform)).filter(Boolean).length); ok(how + ': nothing travels', !a && await shown(x.p)); await x.p.keyboard.press('Escape'); await x.p.waitForTimeout(180); ok(how + ': and it closes', !(await shown(x.p))); await x.c.close(); }
  },
  // Everything that left Create has a door where it belongs.
  async doors() {
    const { c, p } = await at('/account/world');
    await p.click('.fd-new'); await p.waitForSelector('#fd-new[open]'); await p.click('[data-new-ask]'); await p.waitForTimeout(700);
    ok('the composer asks for feedback, with something to hear', /feedback/.test(await p.inputValue('[data-new-text]')) && await p.$eval('[data-new-attach]', (x) => !x.hidden) && (await p.getAttribute('[data-new-ask]', 'aria-pressed')) === 'true');
    await p.click('[data-new-ask]'); ok('and takes it back', (await p.inputValue('[data-new-text]')) === '' && (await p.getAttribute('[data-new-ask]', 'aria-pressed')) === 'false'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.goto(BASE + '/services'); ok('Create opportunity is on Opportunities', !!(await p.$('main a[href^="/opportunities/new"]')));
    await p.goto(BASE + '/account'); await p.waitForTimeout(500); await p.click('main [data-qa-edit]'); await p.waitForSelector('#qa-sheet[open] [data-pins]'); ok('Customize is in Settings', true); ok('Edit profile too', !!(await p.$('main a[href="/account/profile"], main a[href="/bogo-fixture"], main a[href="/me"]'))); await c.close();
    const d = await at('/sounds?tab=yours', { as: 'producer-test' }), q = d.p; let s = await q.$('.dmr__share'); if (!s) { await q.goto(BASE + '/sounds'); s = await q.$('.dmr__share'); }
    ok('a public Sound can be shared from the Library', !!s, q.url());
    if (s) { const id = await s.getAttribute('data-ref'), href = await q.$eval('.dmr--share .dmr__go', (a) => a.href); await s.click(); await q.waitForSelector('#fd-new[open]'); await q.waitForTimeout(900); ok('and is already in the post', await q.$eval('#fd-new', (x) => { const n = x.querySelector('[data-new-chip]'); return !!n && !n.hidden && x.querySelector('[data-new-attach]').hidden; }), id);
      await q.goto(href); await q.waitForTimeout(600); const ask = await q.$('[data-ask-ears]'); if (ask) { await ask.evaluate((e) => e.click()); await q.waitForTimeout(400); ok('Request feedback on the Sound', await q.evaluate(() => document.querySelector('#sheet-settings[open] [value=feedback]')?.checked === true)); } ok('Share as a post on the Sound', !!(await q.$('.menu [data-qa=share]'))); }
    await d.c.close();
  },
  async file() {
    const { c, p } = await at('/account/world');
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.fd__side .qa-home [data-qa=sound]')]);
    await fc.setFiles(WAV); await p.waitForURL('**/sounds/new**'); await p.waitForSelector('[data-drop][data-state=ready]');
    ok('the file is on the upload page', (await p.inputValue('[name=title]')) === 'qa actions' || !!(await p.inputValue('[name=title]')));
    ok('still Only me, rights unticked, nothing uploaded', await p.evaluate(() => document.querySelector('[name=audience]:checked').value === 'private' && !document.querySelector('[name=rights]').checked));
    await p.click('.snd-kindbar a'); await p.waitForURL('**/sounds/new?file=1**'); await p.click('.snd-pick >> nth=1'); await p.waitForSelector('[data-drop][data-state=ready]');
    ok('changing the type keeps the file', true);
    await p.click('[data-save]'); ok('preview asks for the rights first', /yours to share/.test(await p.textContent('[data-status]')));
    await p.check('[name=rights]'); await p.click('[data-save]'); await p.waitForSelector('[data-preview]:not([hidden])');
    ok('then shows the preview before saving', true);
    await p.click('[data-publish]'); await p.waitForURL('**/bogo-fixture/sounds/**');
    await p.goto(BASE + '/sounds/new?kind=demo&file=1'); await p.waitForTimeout(500);
    ok('once saved, the file is not waiting any more', (await p.getAttribute('[data-drop]', 'data-state')) === 'empty');
    const [bad1] = await Promise.all([p.waitForEvent('filechooser'), (async () => { await p.click('[data-rail-create]'); await p.click('#create-menu [role=menuitem]:has-text("Upload sound")'); })()]);
    await bad1.setFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }); await p.waitForTimeout(400);
    ok('a file that isn’t audio is refused where you are', await p.evaluate(() => !!document.querySelector('.toast, .opus-toast, [class*="toast"]')?.textContent));
    await c.close();
  },
  async session() {
    const { c, p } = await at('/account/world');
    await p.click('.fd__side .qa-home [data-qa=session]'); await p.waitForURL('**/sessions/new**'); await p.waitForTimeout(400);
    ok('Start session begins invite only', await p.evaluate(() => document.querySelector('[name=visibility]:checked').value === 'invite'));
    await p.goto(BASE + '/sessions/new'); await p.waitForTimeout(400);
    ok('the ordinary door is unchanged', await p.evaluate(() => document.querySelector('[name=visibility]:checked').value === 'public'));
    await c.close();
  },
  async phone() {
    const { c, p } = await at('/search', { phone: 390 }), MK = '#create-menu', shown = () => p.$eval(MK, (m) => !m.hidden && !m.inert);
    await p.tap('.qplus'); await rest(p);
    const rows = await p.$$eval(MK + ' [role=menuitem]', (l) => l.map((x) => x.getBoundingClientRect()).map((r) => ({ x: r.x, h: r.height, r: r.right, b: r.bottom }))), plus = await p.locator('.qplus').boundingBox();
    ok('five full targets over the plus, on its edge', rows.length === 5 && rows.every((r) => r.h >= 44 && r.r <= 390 - 8 && r.b < plus.y), JSON.stringify(rows[0]));
    await p.touchscreen.tap(120, 300); await p.waitForTimeout(350); ok('a tap away only puts it away', !(await shown()) && new URL(p.url()).pathname === '/search' && !(await open(p)));
    await p.tap('.qplus'); await p.waitForTimeout(100); await p.tap('.qplus'); await p.waitForTimeout(300); ok('the plus closes it', !(await shown()));
    await p.tap('.qplus'); await p.tap(MK + ' [data-qa=work]'); await p.waitForURL('**/works/add**'); await p.goBack(); await p.waitForURL('**/search**'); ok('after a page that loads, one Back returns', !(await shown())); await p.waitForTimeout(700);
    await p.tap('.qplus'); await p.tap(MK + ' [data-qa=post]'); await p.waitForSelector('#fd-new[open]'); ok('Create post from another tab', (await open(p)) === 'fd-new');
    await p.waitForTimeout(300); await p.tap('#fd-new [data-sheet-close]'); await p.waitForTimeout(500);
    await p.tap('.qplus'); await p.waitForTimeout(300); await p.tap(MK + ' [data-qa=post]'); await p.waitForTimeout(400);
    ok('on Home it opens at once with the cursor in it', (await open(p)) === 'fd-new' && await p.evaluate(() => document.activeElement.matches('[data-new-text]')));
    await p.tap('#fd-new [data-sheet-close]'); await p.waitForTimeout(600);
    ok('closing it leaves Home, unlocked', new URL(p.url()).pathname === '/account/world' && !(await p.evaluate(() => document.documentElement.classList.contains('scroll-locked'))));
    const line = await p.$$eval('.qa-line .qa-chip', (l) => l.filter((x) => x.offsetWidth).map((x) => x.offsetHeight)); ok('Quick Actions stand in one line on Home', line.length === 5 && line.every((h) => h >= 44), line.join());
    await p.$eval('.qa-chip--edit', (x) => x.scrollIntoView({ inline: 'end', block: 'nearest' })); await p.tap('.qa-chip--edit'); await p.waitForSelector('#qa-sheet[open] [data-pins]'); ok('and can be changed there', true); await p.goBack(); await p.waitForTimeout(500);
    await p.goBack(); await p.waitForTimeout(700); ok('and Back is not spent on a closed sheet', new URL(p.url()).pathname === '/search', p.url());
    await c.close();
    for (const w of [320, 390]) { const x = await at('/account/world', { phone: w }); const r = await x.p.evaluate(() => { const q = document.querySelector('.qplus').getBoundingClientRect(), n = document.querySelector('#app-rail').getBoundingClientRect(), t = [...document.querySelectorAll('#app-rail .rail__i')].filter((e) => e.offsetWidth).map((e) => e.offsetWidth); return { gap: q.x - n.right, end: q.right, min: Math.min(...t), n: t.length, over: document.documentElement.scrollWidth }; }); ok(w + ': plus beside five full-size tabs', r.gap >= 6 && r.end <= w - 8 && r.min >= 43 && r.over <= w, JSON.stringify(r)); await x.c.close(); }
  },
  async edit() {
    const { c, p } = await at('/account/world', { as: 'demos-test' });
    await api(c, { reset: true }); await p.reload(); await p.waitForTimeout(700);
    const was = await pinsOf(p); await p.click('.fd__side .qa-home [data-qa-edit]'); await p.waitForTimeout(450);
    ok('a fifth can’t be pinned', await p.$$eval('[data-more] [data-on]', (l) => l.length > 0 && l.every((x) => x.disabled)));
    await p.click('[data-pins] li:nth-child(4) [data-off]'); await p.waitForTimeout(300);
    ok('Home follows at once', (await pinsOf(p)).split(',').length === 3);
    await p.click('[data-more] li[data-k=profile] [data-on]'); await p.waitForTimeout(300);
    ok('pinning puts it last, and focus follows it', (await pinsOf(p)).endsWith(',profile') && await p.evaluate(() => document.activeElement.closest('li')?.dataset.k === 'profile'));
    await p.waitForTimeout(600); // rows and the sheet have settled
    const grip = await p.locator('[data-pins] li:nth-child(4) [data-grip]').boundingBox(), top = await p.locator('[data-pins] li:nth-child(1) [data-grip]').boundingBox();
    await p.mouse.move(grip.x + 20, grip.y + 20); await p.mouse.down(); await p.mouse.move(grip.x + 20, grip.y - 40, { steps: 5 }); await p.mouse.move(grip.x + 20, top.y + 16, { steps: 8 });
    ok('the row is lifted while dragged', await p.$eval('[data-pins]', (l) => !!l.querySelector('.is-lift'))); await p.mouse.up(); await p.waitForTimeout(350);
    ok('dragging to the top reorders', (await pinsOf(p)).startsWith('profile,'), await pinsOf(p));
    await p.locator('[data-pins] li:nth-child(1) [data-grip]').focus(); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(300);
    ok('arrow keys reorder and say so', (await pinsOf(p)).split(',')[1] === 'profile' && /2 of 4|Saved/.test(await p.textContent('[data-qa-say]')));
    await p.click('[data-pins] li:nth-child(2) [data-grip]'); await p.click('[data-pins] li:nth-child(2) [data-move="1"]'); await p.waitForTimeout(300);
    ok('a press shows Move up and down', (await pinsOf(p)).split(',')[2] === 'profile');
    const now = await pinsOf(p); await p.waitForTimeout(1100);
    const c2 = await b.newContext({ storageState: st('demos-test') }); ok('saved without a button', (await (await c2.request.get(BASE + '/api/quick-actions')).json()).pins.join() === now); await c2.close();
    await p.reload(); await p.waitForTimeout(700); ok('and still there after a reload', (await pinsOf(p)) === now);
    await p.click('[data-rail-create]'); await p.waitForTimeout(350); ok('Create does not follow the pins', (await p.$$eval('#create-menu [role=menuitem]', (l) => l.map((x) => x.dataset.qa).join())) === 'session,idea,sound,post,work'); await p.keyboard.press('Escape'); await p.waitForTimeout(350);
    await p.click('.fd__side .qa-home [data-qa-edit]'); await p.waitForTimeout(400); for (let i = 0; i < 4; i++) { await p.click('[data-pins] [data-off]'); await p.waitForTimeout(260); }
    ok('none pinned: Home leaves the space to the rest', await p.$eval('.fd__side [data-qa-home]', (x) => x.hidden));
    await p.click('[data-qa-reset]'); const off = await until(p, () => document.querySelector('[data-qa-reset]').disabled); ok('Restore defaults', off && (await pinsOf(p)) === was, off + ' ' + was + ' / ' + await pinsOf(p));
    await p.route('**/api/quick-actions', (r) => r.abort()); await p.click('[data-pins] [data-off]'); await p.waitForTimeout(1200);
    ok('a save that fails is said, with Try again', /aren’t saved/.test(await p.evaluate(() => document.body.innerText)));
    await p.unroute('**/api/quick-actions'); await api(c, { reset: true }); await c.close();
  },
  async feedback() {
    const { c, p } = await at('/account/world');
    await p.keyboard.press('Control+k'); await p.keyboard.type('feedback'); await p.click('#rail-search [data-qa=feedback]'); await p.waitForSelector('.qa-row');
    await p.click('.qa-row'); await p.waitForSelector('#sheet-settings[open]');
    ok('the Sound opens with Feedback chosen and nothing saved', await p.evaluate(() => document.querySelector('#sheet-settings [value=feedback]').checked && !location.search.includes('ask')));
    await c.close();
  },
  async record() {
    const { c, p } = await at('/account/world');
    await p.click('[data-rail-create]'); await p.click('#create-menu [role=menuitem]:has-text("Record idea")'); await p.waitForSelector('.qa-rec[data-s=on]'); await p.waitForTimeout(1600);
    await p.click('.qa-rec__go'); await p.waitForSelector('.qa-rec[data-s=done]'); ok('a take of the right length', /0:0[1-3]/.test(await p.textContent('.qa-rec__t')));
    await p.click('.qa-rec__go'); await p.waitForTimeout(300); ok('plays back', await p.$eval('.qa-rec', (x) => x.classList.contains('is-playing')));
    await p.click('.qa-rec [data-use]'); await p.waitForURL('**/sounds/new**'); await p.waitForSelector('[data-drop][data-state=ready]');
    ok('arrives on the upload page, private', /Idea/.test(await p.inputValue('[name=title]')) && await p.evaluate(() => document.querySelector('[name=audience]:checked').value === 'private'), await p.inputValue('[name=title]')); await c.close();
    const d = await at('/account/world'); await d.p.click('[data-rail-create]'); await d.p.click('#create-menu [role=menuitem]:has-text("Record idea")'); await d.p.waitForSelector('.qa-rec[data-s=on]'); await d.p.waitForTimeout(900); await d.p.keyboard.press('Escape'); await d.p.waitForTimeout(400);
    ok('closing mid-take keeps it and says so', await until(d.p, () => /kept here/.test(document.body.innerText))); await d.c.close();
    const e = await at('/account/world'); await e.p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); }); await e.p.click('[data-rail-create]'); await e.p.click('#create-menu [role=menuitem]:has-text("Record idea")'); await e.p.waitForTimeout(500);
    ok('a refused microphone says how to turn it on', /microphone is off/.test(await e.p.textContent('.qa-rec'))); await e.c.close();
  },
  async palette() {
    const { c, p } = await at('/account/world');
    await p.keyboard.press('Control+k'); await p.waitForTimeout(400); ok('Ctrl+K offers their actions', (await p.$$('#rail-search [data-qa]')).length === 4);
    await p.keyboard.type('book'); await p.waitForTimeout(500); ok('typing finds one', (await p.$eval('#rail-search a.rsp__row', (x) => x.dataset.qa)) === 'studio');
    await p.keyboard.press('ArrowDown'); ok('arrows reach it', await p.evaluate(() => document.activeElement.dataset.qa === 'studio')); await p.keyboard.press('ArrowUp');
    await p.keyboard.press('Enter'); await p.waitForURL('**/studios**'); ok('Enter runs it', true); await p.waitForTimeout(500);
    await p.keyboard.press('Control+k'); await p.keyboard.type('zzqx'); await p.waitForTimeout(700); ok('no match says so', /Nothing found/.test(await p.textContent('#rail-search'))); await p.keyboard.press('Escape');
    await p.goto(BASE + '/search?q=upload'); await p.waitForTimeout(1200); ok('Search shows the action too', !!(await p.$('.qa-found [data-qa=sound]'))); await c.close();
    const m = await at('/account/world', { ctx: { userAgent: 'Mac' } }); await m.p.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' })); await m.p.reload(); await m.p.waitForTimeout(700);
    await m.p.keyboard.press('Control+k'); await m.p.waitForTimeout(200); ok('on a Mac Ctrl+K is left to the text', !(await m.p.$('#rail-search.is-open'))); await m.p.keyboard.press('Meta+k'); await m.p.waitForTimeout(300); ok('and Cmd+K opens it', !!(await m.p.$('#rail-search.is-open'))); await m.c.close();
  },
  async rules() {
    const c = await b.newContext({ storageState: st('bogo-fixture') }), r = await api(c, { pins: ['nope', 'post', 'post', 'work', 'people', 'sound', 'idea'] }), j = await r.json();
    ok('the server keeps known ones, once, four at most', j.pins?.join() === 'post,work,people,sound', JSON.stringify(j.pins)); ok('private and never cached', /no-store/.test(r.headers()['cache-control'] ?? ''));
    ok('a foreign site can’t change them', (await c.request.post(BASE + '/api/quick-actions', { data: { pins: [] }, headers: { origin: 'https://evil.example' } })).status() === 403);
    await api(c, { reset: true }); await c.close();
    const v = await b.newContext(); ok('nothing for a visitor', (await v.request.get(BASE + '/api/quick-actions', { maxRedirects: 0 })).status() === 401); await v.close();
  },
};
// Three at a time: more, and the browser draws too few frames for the timing to mean anything.
const jobs = Object.entries(T).filter(([k]) => k !== 'rules' && (!only || k === only));
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) try { await j[1](); } catch (e) { ok(j[0] + ' ran to the end', false, e.message.split('\n').slice(0, 3).join(' ')); } }));
if (!only || only === 'rules') await T.rules(); // alone: it changes the pins the other groups press
ok('no script errors', !errs.length, [...new Set(errs)].join(' | '));
console.log(pass + ' passed, ' + bad.length + ' failed'); await b.close(); process.exit(bad.length ? 1 : 0);
