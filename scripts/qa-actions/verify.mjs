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
const pinsOf = (p, sel = '.qa-home [data-qa]') => p.$$eval(sel, (l) => l.map((x) => x.dataset.qa).join());
const until = (p, fn) => p.waitForFunction(fn, null, { timeout: 3000 }).then(() => true, () => false);
const api = (c, data) => c.request.post(BASE + '/api/quick-actions', { data, headers: { origin: BASE } });
const T = {
  async home() {
    const { c, p } = await at('/account/world', { as: 'writer-test' });
    ok('Home shows four, above Creatives to follow', (await pinsOf(p)).split(',').length === 4 && await p.evaluate(() => { const h = [...document.querySelectorAll('.fd__side h2')].map((x) => x.textContent); return h.indexOf('Quick actions') === 0 && h.length > 1; }));
    ok('a songwriter starts with Record idea', (await pinsOf(p)).startsWith('idea,session'), await pinsOf(p));
    ok('every one is a link with a name and an icon', await p.$$eval('.qa-home [data-qa]', (l) => l.every((x) => x.href && x.textContent.trim() && x.title && x.querySelector('svg path, svg rect'))));
    for (const k of ['b', 'c']) { await p.goto(BASE + '/account/world?actions=' + k); await p.waitForTimeout(300); ok('option ' + k + ' draws, nothing cut or overlapping', await p.$$eval('.qa-home__l--' + k + ' b', (l) => l.length === 4 && l.every((x) => x.scrollWidth <= x.parentElement.clientWidth + 1))); }
    await c.close();
    const other = await at('/account/world', { as: 'producer-test' });
    ok('a producer starts elsewhere', (await pinsOf(other.p)).startsWith('sound,session'), await pinsOf(other.p)); await other.c.close();
  },
  async create() {
    for (const w of [1440, 1100]) {
      const { c, p } = await at('/search', { w });
      await p.locator('[data-rail-create]').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
      const box = await p.locator('.nvm').boundingBox();
      ok(w + ': Create fits the window', box.y >= 0 && box.x >= 0 && box.x + box.width <= w && box.y + box.height <= 900, JSON.stringify(box));
      ok(w + ': every action shows without scrolling', await until(p, () => { const l = document.querySelector('.nvg__list'); return l && l.scrollHeight <= l.clientHeight + 1; }));
      const first = await p.evaluate(() => document.activeElement.textContent); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp');
      ok(w + ': the keyboard lands on the first and comes back to it', first && first === await p.evaluate(() => document.activeElement.textContent));
      await p.keyboard.press('Escape');
      ok(w + ': Escape folds it and returns to Create', await until(p, () => document.activeElement.matches('[data-rail-create]') && !document.querySelector('.nvm')));
      await c.close();
    }
    const { c, p } = await at('/search');
    await p.click('[data-rail-create]'); await p.click('.nvm [role=menuitem]:has-text("Create post")');
    await p.waitForSelector('#fd-new[open]'); ok('Create post from Search opens the composer on Home', new URL(p.url()).pathname === '/account/world' && !p.url().includes('do='));
    await c.close();
  },
  async file() {
    const { c, p } = await at('/account/world');
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.qa-home [data-qa=sound]')]);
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
    const [bad1] = await Promise.all([p.waitForEvent('filechooser'), (async () => { await p.click('[data-rail-create]'); await p.click('.nvm [role=menuitem]:has-text("Upload sound")'); })()]);
    await bad1.setFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }); await p.waitForTimeout(400);
    ok('a file that isn’t audio is refused where you are', await p.evaluate(() => !!document.querySelector('.toast, .opus-toast, [class*="toast"]')?.textContent));
    await c.close();
  },
  async session() {
    const { c, p } = await at('/account/world');
    await p.click('.qa-home [data-qa=session]'); await p.waitForURL('**/sessions/new**'); await p.waitForTimeout(400);
    ok('Start session begins invite only', await p.evaluate(() => document.querySelector('[name=visibility]:checked').value === 'invite'));
    await p.goto(BASE + '/sessions/new'); await p.waitForTimeout(400);
    ok('the ordinary door is unchanged', await p.evaluate(() => document.querySelector('[name=visibility]:checked').value === 'public'));
    await c.close();
  },
  async phone() {
    const { c, p } = await at('/search', { phone: 390 });
    const n0 = await p.evaluate(() => history.length);
    await p.tap('.qplus'); await p.waitForTimeout(450);
    const tiles = await p.$$eval('#qa-sheet .qa-tile', (l) => l.map((x) => x.getBoundingClientRect()).map((r) => ({ x: r.x, h: r.height, b: r.bottom })));
    ok('the sheet is two columns of large targets inside the screen', new Set(tiles.map((t) => Math.round(t.x))).size === 2 && tiles.every((t) => t.h >= 64) && tiles.slice(0, 10).every((t) => t.b <= 844));
    await p.goBack(); await p.waitForTimeout(400); ok('Back closes the sheet and stays on the page', !(await open(p)) && new URL(p.url()).pathname === '/search');
    await p.tap('.qplus'); await p.tap('#qa-sheet [data-qa=work]'); await p.waitForURL('**/works/add**'); await p.goBack(); await p.waitForURL('**/search**');
    ok('after a page that loads, one Back returns', true);
    await p.waitForTimeout(600); await p.tap('.qplus'); await p.tap('#qa-sheet [data-qa=studio]'); await p.waitForURL('**/studios**'); await p.waitForTimeout(400);
    ok('a page that changes in place opens with the sheet gone', !(await open(p))); await p.goBack(); await p.waitForTimeout(700); ok('and one Back returns', new URL(p.url()).pathname === '/search', p.url());
    void n0;
    await p.tap('.qplus'); await p.tap('#qa-sheet [data-qa=post]'); await p.waitForSelector('#fd-new[open]'); ok('Create post from another tab', (await open(p)) === 'fd-new');
    await p.waitForTimeout(300); await p.tap('#fd-new [data-sheet-close]'); await p.waitForTimeout(500);
    await p.tap('.qplus'); await p.waitForTimeout(300); await p.tap('#qa-sheet [data-qa=post]'); await p.waitForTimeout(400);
    ok('on Home it opens at once with the cursor in it', (await open(p)) === 'fd-new' && await p.evaluate(() => document.activeElement.matches('[data-new-text]')));
    await p.tap('#fd-new [data-sheet-close]'); await p.waitForTimeout(600);
    ok('closing it leaves Home, unlocked', new URL(p.url()).pathname === '/account/world' && !(await p.evaluate(() => document.documentElement.classList.contains('scroll-locked'))));
    await p.goBack(); await p.waitForTimeout(700); ok('and Back is not spent on a closed sheet', new URL(p.url()).pathname === '/search', p.url());
    await c.close();
    for (const w of [320, 390]) { const x = await at('/account/world', { phone: w }); const r = await x.p.evaluate(() => { const q = document.querySelector('.qplus').getBoundingClientRect(), n = document.querySelector('#app-rail').getBoundingClientRect(), t = [...document.querySelectorAll('#app-rail .rail__i')].filter((e) => e.offsetWidth).map((e) => e.offsetWidth); return { gap: q.x - n.right, end: q.right, min: Math.min(...t), n: t.length, over: document.documentElement.scrollWidth }; }); ok(w + ': plus beside five full-size tabs', r.gap >= 6 && r.end <= w - 8 && r.min >= 43 && r.over <= w, JSON.stringify(r)); await x.c.close(); }
  },
  async edit() {
    const { c, p } = await at('/account/world', { as: 'demos-test' });
    await api(c, { reset: true }); await p.reload(); await p.waitForTimeout(700);
    const was = await pinsOf(p); await p.click('.qa-home [data-qa-edit]'); await p.waitForTimeout(450);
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
    await p.click('[data-rail-create]'); await p.waitForTimeout(350); ok('Create has the same order', (await p.$eval('.nvm [role=menuitem]', (x) => x.textContent)) === await p.$eval('.qa-home [data-qa] b', (x) => x.textContent)); await p.keyboard.press('Escape'); await p.waitForTimeout(350);
    await p.click('.qa-home [data-qa-edit]'); await p.waitForTimeout(400); for (let i = 0; i < 4; i++) { await p.click('[data-pins] [data-off]'); await p.waitForTimeout(260); }
    ok('none pinned: Home leaves the space to the rest', await p.$eval('[data-qa-home]', (x) => x.hidden));
    await p.click('[data-qa-reset]'); const off = await until(p, () => document.querySelector('[data-qa-reset]').disabled); ok('Restore defaults', off && (await pinsOf(p)) === was, off + ' ' + was + ' / ' + await pinsOf(p));
    await p.route('**/api/quick-actions', (r) => r.abort()); await p.click('[data-pins] [data-off]'); await p.waitForTimeout(1200);
    ok('a save that fails is said, with Try again', /aren’t saved/.test(await p.evaluate(() => document.body.innerText)));
    await p.unroute('**/api/quick-actions'); await api(c, { reset: true }); await c.close();
  },
  async feedback() {
    const { c, p } = await at('/account/world');
    await p.click('[data-rail-create]'); await p.click('.nvm [role=menuitem]:has-text("Request feedback")'); await p.waitForSelector('.qa-row');
    await p.click('.qa-row'); await p.waitForSelector('#sheet-settings[open]');
    ok('the Sound opens with Feedback chosen and nothing saved', await p.evaluate(() => document.querySelector('#sheet-settings [value=feedback]').checked && !location.search.includes('ask')));
    await c.close();
  },
  async record() {
    const { c, p } = await at('/account/world');
    await p.click('[data-rail-create]'); await p.click('.nvm [role=menuitem]:has-text("Record idea")'); await p.waitForSelector('.qa-rec[data-s=on]'); await p.waitForTimeout(1600);
    await p.click('.qa-rec__go'); await p.waitForSelector('.qa-rec[data-s=done]'); ok('a take of the right length', /0:0[1-3]/.test(await p.textContent('.qa-rec__t')));
    await p.click('.qa-rec__go'); await p.waitForTimeout(300); ok('plays back', await p.$eval('.qa-rec', (x) => x.classList.contains('is-playing')));
    await p.click('.qa-rec [data-use]'); await p.waitForURL('**/sounds/new**'); await p.waitForSelector('[data-drop][data-state=ready]');
    ok('arrives on the upload page, private', /Idea/.test(await p.inputValue('[name=title]')) && await p.evaluate(() => document.querySelector('[name=audience]:checked').value === 'private'), await p.inputValue('[name=title]')); await c.close();
    const d = await at('/account/world'); await d.p.click('[data-rail-create]'); await d.p.click('.nvm [role=menuitem]:has-text("Record idea")'); await d.p.waitForSelector('.qa-rec[data-s=on]'); await d.p.waitForTimeout(900); await d.p.keyboard.press('Escape'); await d.p.waitForTimeout(400);
    ok('closing mid-take keeps it and says so', await until(d.p, () => /kept here/.test(document.body.innerText))); await d.c.close();
    const e = await at('/account/world'); await e.p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); }); await e.p.click('[data-rail-create]'); await e.p.click('.nvm [role=menuitem]:has-text("Record idea")'); await e.p.waitForTimeout(500);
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
await Promise.all(Object.entries(T).filter(([k]) => k !== 'rules' && (!only || k === only)).map(async ([k, f]) => { try { await f(); } catch (e) { ok(k + ' ran to the end', false, e.message.split('\n').slice(0, 3).join(' ')); } }));
if (!only || only === 'rules') await T.rules(); // alone: it changes the pins the other groups press
ok('no script errors', !errs.length, [...new Set(errs)].join(' | '));
console.log(pass + ' passed, ' + bad.length + ' failed'); await b.close(); process.exit(bad.length ? 1 : 0);
