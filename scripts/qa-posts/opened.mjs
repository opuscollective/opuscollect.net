// The opened post, timed comments and the refined feed, in a real browser against a LOCAL server.
// Usage: BASE=http://localhost:4321 [SHOTS=/tmp/s] node scripts/qa-posts/opened.mjs   (after qa-profiles/seed.sh, login.mjs, qa-feed/seed.mjs)
// Needs one post with a sound of 30 s or more; its id is read from /tmp/qa/long.id.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium, request } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:4321', shots = process.env.SHOTS, sound = fs.readFileSync('/tmp/qa/long.id', 'utf8').trim();
let bad = 0, good = 0; const ok = (c, m, x = '') => { c ? good++ : (bad++, console.log('WRONG', m, x)); };
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = async (o = {}) => { const c = await b.newContext({ storageState: `/tmp/qa/${o.who ?? 'bogo-fixture'}.json`, viewport: { width: o.w ?? 1440, height: o.h ?? 900 }, colorScheme: o.theme ?? 'dark', hasTouch: !!o.touch, isMobile: !!o.touch, reducedMotion: o.still ? 'reduce' : 'no-preference' }); await c.addInitScript((t) => { try { localStorage.setItem('opus-theme', t); localStorage.setItem('theme', t); localStorage.setItem('opus.theme', t); } catch {} }, o.theme ?? 'dark'); await c.route('**/api/guide', (r) => r.abort()); const p = await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); return p; };
const shot = (p, n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
const art = (id) => `[data-feed-list] article[data-post="${id}"]`;
const open = (p) => p.locator('dialog.pov[open]').count();
const settle = (p) => p.waitForTimeout(520);

await Promise.all([
  (async () => { // ---------- Home, wide
    const p = await page(); await p.goto(base + '/account/world', { waitUntil: 'networkidle' });
    await shot(p, 'home-dark');
    const order = await p.locator('[data-feed-list] article').first().locator('.fp__acts > *').evaluateAll((n) => n.map((x) => /fp__act--(\w+)/.exec(x.className)[1]).join());
    ok(order === 'like,comment,repost,share,save', 'order of answers', order);
    const a = p.locator(art(sound)); await a.scrollIntoViewIfNeeded();
    const y0 = await p.evaluate(() => scrollY), top0 = (await a.boundingBox()).y, html0 = await a.evaluate((n) => n.innerHTML);
    // inline: play, scrub, like without opening
    await a.locator('.fa__ctl').click(); await p.waitForFunction(() => opusPlayer.state().playing && opusPlayer.state().d > 0);
    const w = await a.locator('.fa__wave').boundingBox();
    await p.mouse.move(w.x + w.width * .3, w.y + 20); await p.mouse.down(); await p.mouse.move(w.x + w.width * .5, w.y + 20, { steps: 5 }); await p.mouse.up();
    const half = await p.evaluate(() => opusPlayer.state().t / opusPlayer.state().d); ok(Math.abs(half - .5) < .04, 'drag scrubs', half);
    ok(!(await open(p)), 'inline use never opens');
    // open by the words; it plays on
    await a.locator('.fp__body').click(); await settle(p);
    ok(await open(p) === 1, 'words open it'); ok(p.url().endsWith('/p/' + sound), 'address is the post’s', p.url());
    ok(await p.evaluate(() => opusPlayer.state().playing), 'still playing'); ok(await p.locator('article[data-post="' + sound + '"]').count() === 1, 'one article only');
    await p.waitForSelector('dialog.pov .fc__at'); ok(await p.locator('dialog.pov .fa__mark').count() === 3, 'three marks'); ok(await p.locator('dialog.pov .fa__bars--x').first().isVisible(), 'the whole waveform is drawn'); ok((await p.locator('dialog.pov textarea').boundingBox()).width > 200, 'room to write'); await shot(p, 'sound-dark');
    await p.locator('dialog.pov .fc__at').nth(1).click(); await p.waitForTimeout(150);
    const t = await p.evaluate(() => opusPlayer.state().t); ok(Math.abs(t - 21.5) < 1, 'a moment plays from there', t);
    // pin a comment
    await p.locator('dialog.pov textarea').fill('Right here.'); const label = await p.locator('dialog.pov [data-c-pin]').textContent();
    await p.waitForTimeout(1300); ok(label === await p.locator('dialog.pov [data-c-pin]').textContent(), 'moment holds while typing', label);
    await p.locator('dialog.pov [data-c-pin]').click(); await p.locator('dialog.pov .fcs__form button[type=submit]').click(); await p.waitForFunction(() => document.querySelectorAll('dialog.pov .fa__mark').length === 4);
    ok((await p.locator('dialog.pov .fc__at').last().textContent()) === label.replace('At ', ''), 'pinned where it said');
    const n0 = await p.locator('dialog.pov .fc').count(); await p.locator('dialog.pov .fc').last().locator('[data-c-remove]').click(); await p.locator('dialog[open]:not(.pov) button', { hasText: 'Delete' }).click(); await settle(p);
    ok(await p.locator('dialog.pov .fc').count() === n0 - 1 && await p.locator('dialog.pov .fa__mark').count() === 3, 'taken away again, with its mark');
    // like inside, close by Back: the feed has it
    const was = await p.locator('dialog.pov .fp__act--like').getAttribute('aria-pressed'); await p.locator('dialog.pov .fp__act--like').click(); await p.waitForTimeout(300);
    await p.goBack(); await settle(p);
    ok(!(await open(p)) && p.url().endsWith('/account/world'), 'Back closes it', p.url());
    ok(await a.locator('.fp__act--like').getAttribute('aria-pressed') !== was, 'the like came back with it'); await a.locator('.fp__act--like').click();
    ok(await p.evaluate(() => scrollY) === y0 && Math.abs((await a.boundingBox()).y - top0) < 1, 'same place in the feed', [y0, await p.evaluate(() => scrollY), top0, (await a.boundingBox()).y]);
    const order1 = await a.evaluate((n) => [...n.children].map((c) => c.className).join('|')); ok(order1 === await p.evaluate((h) => { const d = document.createElement('div'); d.innerHTML = h; return [...d.children].map((c) => c.className).join('|'); }, html0), 'put back in order', order1);
    ok(!(await a.locator('.fa__marks, .fa__bars--x').count()), 'nothing of the viewer left behind'); ok(await p.evaluate(() => opusPlayer.state().playing), 'plays on after closing');
    // carousel: place is kept both ways
    const car = p.locator('[data-feed-list] .fp__car').first(); await car.scrollIntoViewIfNeeded(); await car.hover(); await car.locator('[data-car-go="1"]').click(); await p.waitForTimeout(600);
    await car.locator('.fp__pic').nth(1).click(); await settle(p); ok(await p.locator('dialog.pov [data-car-n]').textContent() === '2/2', 'opens at the same picture'); await shot(p, 'pictures-dark');
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(500); ok(await p.locator('dialog.pov [data-car-n]').textContent() === '1/2', 'arrow turns it');
    await p.keyboard.press('Escape'); await settle(p); ok(!(await open(p)) && await car.locator('[data-car-n]').textContent() === '1/2', 'returns at the picture it was on');
    ok(p.url().endsWith('/account/world'), 'address restored after Escape', p.url());
    // comment button opens with the field ready; a link inside leads on without stopping the sound
    const words = p.locator('[data-feed-list] article:not(:has(.fp__media))').first(); await words.scrollIntoViewIfNeeded(); await words.locator('.fp__act--comment').click(); await settle(p);
    ok(await p.evaluate(() => document.activeElement?.matches('dialog.pov textarea')), 'field is ready'); await shot(p, 'words-dark'); ok(await p.locator('dialog.pov [data-c-pin]').isHidden(), 'no moment without a sound');
    const src = await p.evaluate(() => { window.__same = 1; return opusPlayer.state().src; }); await p.locator('dialog.pov .fp__name').click(); await p.waitForURL((u) => !/\/(p|account)\//.test(u.pathname)); await p.waitForTimeout(500);
    ok(await p.evaluate(() => window.__same === 1 && opusPlayer.state().playing) && src.includes(sound), 'sound carries on to the profile, no reload');
    await p.goBack(); await p.waitForTimeout(900); ok(p.url().endsWith('/account/world') && !(await open(p)), 'Back from there is the feed', p.url());
    ok(!p.errs.length, 'no errors', p.errs); await p.context().close();
  })(),
  (async () => { // ---------- a profile's grid
    const p = await page({ who: 'bogo-fixture', theme: 'light' }); await p.goto(base + '/producer-test', { waitUntil: 'networkidle' }); await p.locator('[data-grid]').scrollIntoViewIfNeeded(); await shot(p, 'grid-light');
    const y = await p.evaluate(() => scrollY), tiles = p.locator('[data-tiles="posts"] .pt--post'), n = await tiles.count();
    await tiles.nth(0).click(); await p.waitForSelector('dialog.pov[open] article'); await settle(p); ok(/\/p\//.test(p.url()), 'tile opens in place'); await shot(p, 'tile-light');
    ok(await p.locator('[data-pov-go="-1"]').isHidden(), 'nothing before the first'); if (n > 1) { const u = p.url(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(700); ok(p.url() !== u && await p.locator('dialog.pov article').count() === 1, 'the next one'); }
    await p.goBack(); await settle(p); ok(p.url().includes('/producer-test') && !(await open(p)) && await p.evaluate(() => scrollY) === y, 'Back is the grid, where it was', p.url()); ok(!p.errs.length, 'no errors', p.errs);
    await p.context().close();
  })(),
  (async () => { // ---------- the post's own address, light and narrow
    const p = await page({ theme: 'light' }); await p.goto(base + '/p/' + sound, { waitUntil: 'networkidle' }); await p.waitForSelector('.fa__mark'); await shot(p, 'page-light'); ok(await p.locator('.fa__mark').count() === 3, 'marks on its own page');
    await p.goto(base + '/account/world', { waitUntil: 'networkidle' }); await shot(p, 'home-light'); await p.locator(art(sound) + ' .fp__body').click(); await p.waitForSelector('dialog.pov .fc__at'); await settle(p); await shot(p, 'sound-light'); await p.context().close();
    for (const w of [320, 820, 1100]) { const q = await page({ w, h: 800 }); for (const u of ['/account/world', '/p/' + sound]) { await q.goto(base + u, { waitUntil: 'networkidle' }); ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll ${w} ${u}`); } await shot(q, 'page-' + w); await q.context().close(); }
  })(),
  (async () => { // ---------- a phone
    const p = await page({ w: 390, h: 844, touch: true }); await p.goto(base + '/account/world', { waitUntil: 'networkidle' }); await shot(p, 'phone-home');
    const a = p.locator(art(sound)); await a.scrollIntoViewIfNeeded(); ok(await a.locator('.fa__bars--n').first().isVisible(), 'a phone has its waveform'); await a.locator('.fp__act--comment').tap(); await p.waitForSelector('#fd-comments .fc__at'); await p.locator('#fd-comments .fc__at').nth(1).tap(); await settle(p); ok(!(await open(p)) && await p.locator('#fd-comments [data-c-pin]').isVisible(), 'phone keeps the sheet, with moments'); await shot(p, 'phone-sheet');
    await p.goBack(); await settle(p); await a.locator('.fp__body').tap(); await p.waitForURL('**/p/' + sound); await p.waitForSelector('.fa__mark'); await settle(p); ok((await p.locator('.fpg .fa__ctl').boundingBox()).y < 660, 'play is above the bars'); await shot(p, 'phone-page'); await p.goBack(); await p.waitForURL('**/account/world');
    const pic = p.locator('[data-feed-list] .fp__pic').first(); await pic.scrollIntoViewIfNeeded(); await pic.tap(); await settle(p); ok(await p.locator('dialog.fpv[open]').count() === 1, 'a picture opens alone on a phone'); await p.goBack(); await settle(p); await p.goto(base + '/producer-test', { waitUntil: 'networkidle' }); await p.locator('[data-tiles="posts"] .pt--post').first().tap(); await p.waitForURL('**/p/**'); await settle(p); ok(!(await open(p)) && await p.locator('[data-run] [data-post]').count() > 1, 'a phone tile is the run of posts'); ok(!p.errs.length, 'no errors', p.errs); await p.context().close();
  })(),
  (async () => { // ---------- what the server takes as a moment, and from whom
    const as = (h) => request.newContext({ baseURL: base, storageState: h ? `/tmp/qa/${h}.json` : undefined, extraHTTPHeaders: { origin: base } }), A = await as('bogo-fixture'), B = await as('producer-test'), V = await as('');
    const say = async (c, id, data) => { const r = await c.post(`/api/posts/${id}/comments`, { data }); return { s: r.status(), ...(await r.json().catch(() => ({}))) }; }, own = [];
    const quiet = (await (await A.post('/api/posts', { data: { body: 'qa: words only', pics: 0 } })).json()).id;
    for (const [id, moment, want, m] of [[sound, 1000.6, 1001, 'whole ms'], [sound, 48001, null, 'past the end'], [sound, -5, null, 'before the start'], [sound, '900', null, 'not a number'], [quiet, 900, null, 'no sound']]) { const r = await say(B, id, { body: 'qa', moment }); own.push([id, r.id]); ok(r.s === 200 && (r.moment ?? null) === want, 'moment: ' + m, JSON.stringify(r)); }
    const rep = await say(B, sound, { body: 'qa', parent: own[0][1], moment: 900 }); ok((rep.moment ?? null) === null, 'a reply has none'); own.unshift([sound, rep.id]);
    ok((await say(V, sound, { body: 'x', moment: 1 })).s === 401 && (await V.get(`/api/posts/${sound}/comments`)).status() === 401, 'visitors get nothing');
    for (const [id, c] of own) await B.delete(`/api/posts/${id}/comments?c=${c}`).catch(() => {});
    await A.delete('/api/posts/' + quiet); ok((await B.get(`/api/posts/${quiet}/comments`)).status() === 404 && (await say(B, quiet, { body: 'x' })).s === 404, 'a deleted post takes none');
  })(),
  (async () => { // ---------- reduced motion, and mid-flight
    const p = await page({ still: true }); await p.goto(base + '/account/world', { waitUntil: 'networkidle' }); await p.locator(art(sound) + ' .fp__body').click(); await p.waitForTimeout(60); ok(await open(p) === 1, 'opens at once'); await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(!(await open(p)), 'closes at once'); await p.context().close();
    const q = await page(); await q.goto(base + '/account/world', { waitUntil: 'networkidle' }); await q.locator(art(sound) + ' .fp__body').click(); await q.waitForTimeout(90); await shot(q, 'mid'); await q.keyboard.press('Escape'); await settle(q); ok(!(await open(q)) && await q.locator(art(sound)).count() === 1, 'closed while it was still opening'); ok(q.url().endsWith('/account/world'), 'address after that'); ok(!q.errs.length, 'no errors', q.errs); await q.context().close();
  })(),
].map((x) => x.catch((e) => { bad++; console.log('STOPPED', e.message.split('\n').slice(0, 12).join(' ')); })));
await b.close(); console.log(`${good} right, ${bad} wrong`); process.exit(bad ? 1 : 0);
